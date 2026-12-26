/**
 * Turns an official delivery (already scored and stored by the backend) into choreography.
 *
 * Nothing here computes a score. The backend records runs, extras and wickets but not where the
 * ball went or how a batter was out, so direction and dismissal style are visual choices derived
 * from the delivery's sequence number: every viewer sees the same thing and a replay matches.
 *
 * Ground frame, in metres: the pitch runs along z, bowler at -z, striker at +z, off side at +x.
 */
export const STUMPS_Z = 10.06
export const CREASE_Z = 8.84
export const BOUNDARY = { x: 68, z: 64 }

export const FIELDERS = [
  { name: 'slip', x: 2.6, z: 16.2 },
  { name: 'point', x: 25, z: 6 },
  { name: 'cover', x: 23, z: -12 },
  { name: 'mid-off', x: 10, z: -26 },
  { name: 'mid-on', x: -11, z: -25 },
  { name: 'mid-wicket', x: -25, z: -5 },
  { name: 'deep square leg', x: -57, z: 12 },
  { name: 'third man', x: 36, z: 46 },
  { name: 'long-off', x: 27, z: -54 },
]
export const KEEPER = { x: 0.5, z: 15.6 }

const RUN_UP = 0.75
const BOUNCE = 1.06
export const CONTACT = 1.25
const STRIKE = { x: 0.25, y: 0.55, z: 8.3 }

// Direction in degrees: 0 is back past the bowler (-z), + is off side, - is leg side.
const SHOTS = {
  straight: { angle: 6, pose: 'drive' },
  cover: { angle: 52, pose: 'drive' },
  cut: { angle: 96, pose: 'cut' },
  pull: { angle: -82, pose: 'pull' },
  onDrive: { angle: -28, pose: 'drive' },
  slog: { angle: -48, pose: 'pull' },
}
const FOUR_SHOTS = ['cover', 'pull', 'straight', 'cut', 'onDrive']
const SIX_SHOTS = ['slog', 'straight', 'pull', 'cover']
const RUN_SHOTS = ['cover', 'onDrive', 'cut', 'pull', 'straight']

const hash = (n) => {
  const v = Math.sin((n + 1) * 127.1) * 43758.5453
  return v - Math.floor(v)
}
const lerp = (a, b, t) => a + (b - a) * t
const clamp01 = (t) => Math.min(1, Math.max(0, t))
const easeOut = (t) => 1 - (1 - t) ** 2

function outward(angleDeg, distance) {
  const a = (angleDeg * Math.PI) / 180
  return { x: STRIKE.x + Math.sin(a) * distance, z: STRIKE.z - Math.cos(a) * distance }
}

/** Distance from the striker to the rope along a direction. */
export function ropeDistance(angleDeg) {
  let lo = 0
  let hi = 160
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    const p = outward(angleDeg, mid)
    if ((p.x / BOUNDARY.x) ** 2 + (p.z / BOUNDARY.z) ** 2 < 1) lo = mid
    else hi = mid
  }
  return lo
}

export function eventKind(ball) {
  if (ball.wicket) return 'WICKET'
  if (ball.extra_type === 'wide') return 'WIDE'
  if (ball.extra_type === 'noball') return 'NO_BALL'
  if (ball.bat_runs === 6) return 'SIX'
  if (ball.bat_runs === 4) return 'FOUR'
  return ball.bat_runs > 0 ? 'RUNS' : 'DOT'
}

function nearestFielder(p) {
  let best = 0
  let bestD = Infinity
  FIELDERS.forEach((f, i) => {
    const d = Math.hypot(f.x - p.x, f.z - p.z)
    if (d < bestD) [best, bestD] = [i, d]
  })
  return best
}

export function buildPlay(ball) {
  const kind = eventKind(ball)
  const r = hash(ball.seq)
  const r2 = hash(ball.seq + 500)
  const pick = (list) => SHOTS[list[Math.floor(r * list.length)]]
  const play = {
    kind,
    ball,
    line: kind === 'WIDE' ? 1.35 : 0.1 + r2 * 0.2,
    pose: 'defend',
    fielder: -1,
    end: null, // where the ball finishes after contact
    peak: 0,
    travel: 0.5, // seconds from contact to `end`
    runs: ball.bat_runs % 6 && ball.bat_runs !== 4 ? ball.bat_runs : 0, // runs physically run
    dismissal: null,
    duration: 2.1,
  }

  if (kind === 'SIX' || (kind === 'NO_BALL' && ball.bat_runs === 6)) {
    const shot = pick(SIX_SHOTS)
    play.pose = shot.pose
    play.end = { ...outward(shot.angle + (r2 - 0.5) * 20, ropeDistance(shot.angle) + 24), y: 9 }
    Object.assign(play, { peak: 26, travel: 1.5, duration: 2.95 })
  } else if (kind === 'FOUR' || (kind === 'NO_BALL' && ball.bat_runs === 4)) {
    const shot = pick(FOUR_SHOTS)
    const angle = shot.angle + (r2 - 0.5) * 16
    play.pose = shot.pose
    play.end = { ...outward(angle, ropeDistance(angle) + 3), y: 0.05 }
    play.fielder = nearestFielder(play.end)
    Object.assign(play, { travel: 1.2, duration: 2.6 })
  } else if (kind === 'WICKET') {
    play.dismissal = r < 0.55 ? 'bowled' : 'caught'
    if (play.dismissal === 'caught') {
      play.fielder = [2, 3, 4, 5][Math.floor(r2 * 4)]
      const f = FIELDERS[play.fielder]
      play.pose = f.x > 0 ? 'drive' : 'pull'
      play.end = { x: f.x, z: f.z, y: 1.75 }
      Object.assign(play, { peak: 9, travel: 0.95 })
    } else {
      play.pose = 'drive'
      play.end = { x: 0.9, z: STUMPS_Z + 3.4, y: 0.05 }
      play.travel = 0.55
    }
    play.duration = 3.2
  } else if (kind === 'WIDE' || (kind === 'NO_BALL' && !ball.bat_runs)) {
    play.pose = 'leave'
    play.end = { x: kind === 'WIDE' ? 1.5 : KEEPER.x, z: KEEPER.z - 0.4, y: 0.8 }
    Object.assign(play, { travel: 0.28, duration: 2.2 })
  } else if (play.runs > 0) {
    const shot = pick(RUN_SHOTS)
    const angle = shot.angle + (r2 - 0.5) * 24
    const p = outward(angle, 20 + play.runs * 11)
    play.pose = shot.pose
    play.fielder = nearestFielder(p)
    const f = FIELDERS[play.fielder]
    // Finish between the shot and the fielder so the pick-up is a short, believable run.
    play.end = { x: lerp(p.x, f.x, 0.55), z: lerp(p.z, f.z, 0.55), y: 0.05 }
    Object.assign(play, { travel: 0.75, duration: CONTACT + 0.35 + play.runs * 0.72 })
  } else {
    // DOT: defended into the pitch, or struck straight to a fielder.
    if (r < 0.55) {
      play.end = { ...outward((r2 - 0.5) * 60, 4.5), y: 0.05 }
      play.travel = 0.7
    } else {
      play.fielder = [1, 2, 3, 4, 5][Math.floor(r2 * 5)]
      const f = FIELDERS[play.fielder]
      play.pose = f.x > 0 ? 'drive' : 'pull'
      play.end = { x: f.x * 0.95, z: f.z * 0.95, y: 0.05 }
      play.travel = 0.6
    }
  }
  return play
}

/** Ball position at time `t`; writes into `out` so the frame loop allocates nothing. */
export function ballAt(play, t, out) {
  if (t < RUN_UP) return false // still in the bowler's hand
  const line = play.line
  if (t < BOUNCE) {
    const u = (t - RUN_UP) / (BOUNCE - RUN_UP)
    out.x = lerp(-0.55, line, u)
    out.y = lerp(2.15, 0.05, u * u * 0.55 + u * 0.45)
    out.z = lerp(-CREASE_Z, 3.4, u)
    return true
  }
  const strikeX = play.kind === 'WIDE' ? line : STRIKE.x
  if (t < CONTACT) {
    const u = (t - BOUNCE) / (CONTACT - BOUNCE)
    out.x = lerp(line, strikeX, u)
    out.y = lerp(0.05, STRIKE.y, Math.sin((u * Math.PI) / 2))
    out.z = lerp(3.4, STRIKE.z, u)
    return true
  }
  const u = clamp01((t - CONTACT) / play.travel)
  if (play.dismissal === 'bowled') {
    const hit = 0.16
    if (u < hit) {
      out.x = lerp(strikeX, 0.04, u / hit)
      out.y = lerp(STRIKE.y, 0.5, u / hit)
      out.z = lerp(STRIKE.z, STUMPS_Z, u / hit)
    } else {
      const v = (u - hit) / (1 - hit)
      out.x = lerp(0.04, play.end.x, v)
      out.y = lerp(0.5, 0.05, v) + Math.sin(v * Math.PI) * 0.35
      out.z = lerp(STUMPS_Z, play.end.z, v)
    }
    return true
  }
  const e = play.peak ? u : easeOut(u)
  out.x = lerp(strikeX, play.end.x, e)
  out.z = lerp(STRIKE.z, play.end.z, e)
  out.y = lerp(STRIKE.y, play.end.y, e)
  if (play.peak) out.y += Math.sin(e * Math.PI) * play.peak
  else if (play.end.y < 0.1) out.y = Math.max(0.05, out.y * (1 - e)) + Math.abs(Math.sin(e * 11)) * 0.7 * (1 - e) ** 2

  // The fielder has gathered it: return throw to the keeper's end.
  const thrown = play.fielder >= 0 && play.kind !== 'FOUR' && play.kind !== 'WICKET' && !play.peak
  const throwAt = CONTACT + play.travel + 0.22
  if (thrown && t > throwAt) {
    const v = clamp01((t - throwAt) / 0.5)
    const from = play.end
    out.x = lerp(from.x, KEEPER.x * 0.4, v)
    out.z = lerp(from.z, STUMPS_Z + 0.7, v)
    out.y = lerp(1.7, 0.9, v) + Math.sin(v * Math.PI) * 3
  }
  return true
}

/* --------------------------------- playback --------------------------------- */

export const TIMING = { RUN_UP, BOUNCE, CONTACT }

/** Live playback state, advanced once per frame by the scene and read by players, ball and camera. */
export const playback = { play: null, t: 0, excitement: 0 }
const queue = []
const momentListeners = new Set()

/** Fires when the outcome becomes visible on the field, e.g. to show the FOUR banner in time. */
export function onMoment(listener) {
  momentListeners.add(listener)
  return () => momentListeners.delete(listener)
}

export function enqueueDelivery(ball) {
  queue.push(ball)
  // After a reconnect many balls arrive at once. The feed lists them all; show only the newest.
  if (queue.length > 2) queue.splice(0, queue.length - 2)
}

export function resetPlayback() {
  queue.length = 0
  playback.play = null
  playback.t = 0
}

export function advancePlayback(delta, reducedMotion) {
  playback.excitement = Math.max(0, playback.excitement - delta * 0.35)
  if (!playback.play) {
    const next = queue.shift()
    if (!next) return
    playback.play = buildPlay(next)
    playback.t = reducedMotion ? CONTACT : 0
    playback.fired = false
  }
  const { play } = playback
  playback.t += delta * (1 + queue.length * 0.3) // catch up gently when balls are waiting
  if (!playback.fired && playback.t >= CONTACT + (play.kind === 'WICKET' ? play.travel * 0.6 : 0.15)) {
    playback.fired = true
    playback.excitement = { SIX: 1, WICKET: 1, FOUR: 0.75 }[play.kind] || playback.excitement
    momentListeners.forEach((l) => l(play))
  }
  if (playback.t >= play.duration) playback.play = null
}
