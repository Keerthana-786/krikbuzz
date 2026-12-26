import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { kitFor } from '../../lib/teams'
import { CONTACT, FIELDERS, KEEPER, TIMING, playback } from '../../world/matchPlay'
import { JOINTS, REST, buildGeometries, solveRig } from '../../world/rig'
import { useWorld } from '../../world/worldStore'

const SKIN = ['#8d5f3f', '#a87350', '#6b452c', '#c4926b', '#7d5236', '#b98460']
const MARK_Z = -21 // start of the bowler's run-up
const STRIKER = { x: -0.42, z: 8.75 }
const NON_STRIKER = { x: 1.75, z: -9.3 }

// instanced mesh -> joints it is attached to
const PARTS = {
  torso: ['torso'], trim: ['torso'], head: ['head'], cap: ['head'], hat: ['head'], helmet: ['head'], grille: ['head'],
  upper: ['upperL', 'upperR'], fore: ['foreL', 'foreR'], glove: ['foreL', 'foreR'], mitt: ['foreL', 'foreR'],
  thigh: ['thighL', 'thighR'], shin: ['shinL', 'shinR'], boot: ['bootL', 'bootR'], pad: ['shinL', 'shinR'],
  bat: ['bat'], handle: ['bat'],
}
const BASE = ['torso', 'trim', 'head', 'upper', 'fore', 'thigh', 'shin', 'boot']
const WEAR = {
  batter: [...BASE, 'helmet', 'grille', 'glove', 'pad', 'bat', 'handle'],
  keeper: [...BASE, 'helmet', 'mitt', 'pad'],
  fielder: [...BASE, 'cap'],
  bowler: BASE,
  umpire: [...BASE, 'hat'],
}

/* --------------------------------- poses ---------------------------------- */

const clamp01 = (t) => Math.min(1, Math.max(0, t))
const smooth = (t) => {
  const u = clamp01(t)
  return u * u * (3 - 2 * u)
}
const P = {
  stand: {},
  handsBehind: { sLx: 0.45, sLz: 0.1, eL: -0.5, sRx: 0.45, sRz: -0.1, eR: -0.5 },
  ready: { lean: 0.55, head: -0.35, hLx: -0.75, hRx: -0.75, kL: 1.05, kR: 1.05, hLz: 0.2, hRz: -0.2, sLx: -0.75, sRx: -0.75, eL: -0.5, eR: -0.5 },
  keep: { lean: 0.5, head: -0.45, hLx: -1.75, hRx: -1.75, kL: 2.2, kR: 2.2, hLz: 0.4, hRz: -0.4, sLx: -0.95, sRx: -0.95, sLz: -0.1, sRz: 0.1, eL: -0.55, eR: -0.55 },
  gather: { lean: 0.95, head: -0.5, hLx: -1.1, hRx: -0.6, kL: 1.4, kR: 1.3, sLx: -1.0, sRx: -1.0, eL: -0.2, eR: -0.2 },
  windUp: { lean: -0.12, twist: -0.6, hLx: -0.45, kL: 0.3, sLx: -1.4, sLz: 0.2, sRx: 0.9, sRz: -1.1, eR: -1.7 },
  release: { lean: 0.35, twist: 0.5, hLx: -0.3, hRx: 0.35, kR: 0.4, sLx: 0.5, sRx: -1.5, sRz: -0.2, eR: -0.1 },
  catchHigh: { lean: -0.12, head: -0.4, sLx: -2.55, sRx: -2.55, sLz: 0.22, sRz: -0.22, eL: -0.35, eR: -0.35 },
  armsUp: { lean: -0.1, head: -0.2, sLx: -2.8, sRx: -2.8, sLz: -0.35, sRz: 0.35, eL: -0.25, eR: -0.25 },
  dejected: { lean: 0.18, head: 0.5, sLx: 0.05, sRx: -0.1 },
  signalOut: { sRx: -2.75, sRz: -0.05, eR: -0.05 },
  signalSix: { sLx: -3.0, sRx: -3.0, sLz: -0.12, sRz: 0.12, eL: 0, eR: 0 },
  signalWide: { sLz: 1.5, sRz: -1.5, eL: 0, eR: 0 },
  signalNoBall: { sRz: -1.5, eR: 0 },
}

// Bat positions in torso space: g = grip, d = direction the blade points
const B = (gx, gy, gz, dx, dy, dz) => ({ g: new THREE.Vector3(gx, gy, gz), d: new THREE.Vector3(dx, dy, dz).normalize() })
const STANCE = B(-0.02, 0.0, 0.33, -0.2, -1, 0.08)
const BACKLIFT = B(-0.24, 0.22, 0.24, -0.6, 0.75, 0.05)
const SWINGS = {
  drive: [B(0.14, 0.02, 0.4, -0.05, -1, 0.16), B(0.34, 0.5, 0.3, 0.45, 0.85, 0.1)],
  defend: [B(0.22, 0.0, 0.36, -0.26, -1, 0.05), B(0.22, 0.0, 0.36, -0.24, -1, 0.05)],
  cut: [B(0.02, 0.16, 0.44, -0.12, -0.25, 0.95), B(0.3, 0.42, 0.34, 0.75, 0.5, 0.4)],
  pull: [B(0.16, 0.2, 0.43, 0.3, -0.12, 0.95), B(0.24, 0.42, 0.2, 0.35, 0.4, -0.85)],
  leave: [B(-0.1, 0.42, 0.28, -0.3, 0.9, 0.2), B(-0.1, 0.42, 0.28, -0.3, 0.9, 0.2)],
}
const grip = { g: new THREE.Vector3(), d: new THREE.Vector3() }
const mixGrip = (a, b, t) => {
  grip.g.lerpVectors(a.g, b.g, t)
  grip.d.lerpVectors(a.d, b.d, t).normalize()
  return grip
}
function batting(play, t, idle) {
  if (!play || t < 0.5) {
    // Tapping the crease while waiting
    grip.g.copy(STANCE.g)
    grip.g.y += Math.max(0, Math.sin(idle * 3.4)) ** 6 * 0.05
    grip.d.copy(STANCE.d)
    return grip
  }
  const [hit, follow] = SWINGS[play.pose]
  if (t < 0.95) return mixGrip(STANCE, BACKLIFT, smooth((t - 0.5) / 0.4))
  if (t < CONTACT) return mixGrip(BACKLIFT, hit, clamp01((t - 0.95) / (CONTACT - 0.95)) ** 1.6)
  if (t < CONTACT + 0.75) return mixGrip(hit, follow, smooth((t - CONTACT) / 0.26))
  return mixGrip(follow, STANCE, smooth((t - CONTACT - 0.75) / 0.4))
}

/* ---------------------------------- cast ---------------------------------- */

function makeRig(role, x, z, yaw, i) {
  return { role, home: { x, z, yaw }, p: { ...REST, x, z, yaw }, phase: i * 1.7, scale: 0.97 + ((i * 7) % 5) * 0.018, skin: SKIN[i % SKIN.length], grip: null }
}
const facing = (x, z, tx, tz) => Math.atan2(tx - x, tz - z)

function makeCast() {
  const cast = [
    makeRig('batter', STRIKER.x, STRIKER.z, Math.PI / 2, 0),
    makeRig('batter', NON_STRIKER.x, NON_STRIKER.z, 0, 1),
    makeRig('bowler', -0.7, MARK_Z, 0, 2),
    makeRig('keeper', KEEPER.x, KEEPER.z, Math.PI, 3),
    makeRig('umpire', -1.7, -14.2, 0, 4),
    makeRig('umpire', -24, 9.4, Math.PI / 2, 5),
  ]
  FIELDERS.forEach((f, i) => cast.push(makeRig('fielder', f.x, f.z, facing(f.x, f.z, 0, 8), i + 6)))
  return cast
}

function blend(rig, pose, dt, speed = 13) {
  const k = 1 - Math.exp(-speed * dt)
  for (const j of JOINTS) rig.p[j] += ((pose[j] ?? REST[j]) - rig.p[j]) * k
}
function turn(rig, yaw, dt, speed = 9) {
  const d = Math.atan2(Math.sin(yaw - rig.p.yaw), Math.cos(yaw - rig.p.yaw))
  rig.p.yaw += d * (1 - Math.exp(-speed * dt))
}
const stride = {}
function running(rig, metres) {
  rig.phase += metres * 2.1
  const s = Math.sin(rig.phase)
  const c = Math.cos(rig.phase)
  return Object.assign(stride, {
    lean: 0.24, head: -0.1,
    hLx: -s * 0.95 - 0.1, hRx: s * 0.95 - 0.1, kL: 0.35 + Math.max(0, -c) * 1.25, kR: 0.35 + Math.max(0, c) * 1.25,
    sLx: s * 0.9, sRx: -s * 0.9, eL: -1.4, eR: -1.4, lift: Math.abs(c) * 0.05,
  })
}
/** Run towards a point. Returns true while still on the way. */
function moveTo(rig, x, z, speed, dt) {
  const dx = x - rig.p.x
  const dz = z - rig.p.z
  const d = Math.hypot(dx, dz)
  if (d < 0.06) return false
  const step = Math.min(d, speed * dt)
  rig.p.x += (dx / d) * step
  rig.p.z += (dz / d) * step
  if (d > 0.5) {
    turn(rig, Math.atan2(dx, dz), dt, 14)
    blend(rig, running(rig, step), dt, 24)
    return true
  }
  return false
}

const cheering = (rig, time) => ({ ...P.armsUp, lift: Math.abs(Math.sin(time * 7 + rig.home.x)) * 0.22 })

function directBatters(cast, state, time, dt) {
  const { play, t } = playback
  if (state.play !== play) {
    // After odd runs the batters finish at opposite ends
    if (state.play?.runs % 2) state.striker = 1 - state.striker
    state.play = play
    state.bowlerFrom = cast[2].p.z
  }
  const runStart = CONTACT + 0.28
  const isRunning = play?.runs > 0 && t > runStart
  for (let i = 0; i < 2; i++) {
    const rig = cast[i]
    const onStrike = i === state.striker
    rig.grip = null
    if (isRunning) {
      const total = play.duration - 0.05 - runStart
      const u = clamp01((t - runStart) / total) * play.runs
      const leg = Math.min(play.runs - 1, Math.floor(u))
      const f = u - leg
      const down = (leg % 2 === 0) === onStrike // striker's first run is towards the bowler
      const z = (down ? 1 : -1) * (8.7 - 17.4 * f)
      const x = onStrike ? -1.5 : 1.75
      const metres = Math.abs(z - rig.p.z)
      rig.p.x += (x - rig.p.x) * (1 - Math.exp(-10 * dt))
      rig.p.z = z
      turn(rig, down ? Math.PI : 0, dt, 16)
      blend(rig, running(rig, Math.min(metres, 1)), dt, 24)
      continue
    }
    const home = onStrike ? STRIKER : NON_STRIKER
    if (!(play && onStrike && t < 1.9) && moveTo(rig, home.x, home.z, 9, dt)) continue
    if (onStrike) {
      turn(rig, Math.PI / 2, dt)
      const out = play?.kind === 'WICKET' && t > CONTACT + play.travel + 0.2
      if (out) {
        blend(rig, P.dejected, dt, 6)
        continue
      }
      const attack = play && t > 0.95 && t < CONTACT + 0.8 && play.pose !== 'leave'
      const front = attack && play.pose !== 'pull' && play.pose !== 'cut'
      blend(rig, {
        lean: 0.34, tilt: front ? -0.26 : -0.05, head: -0.1,
        hLx: -0.32, hRx: -0.32, kL: front ? 0.75 : 0.55, kR: front ? 0.2 : 0.55,
        hLz: front ? 0.52 : 0.24, hRz: front ? -0.42 : -0.24,
        twist: !attack ? 0 : t < CONTACT ? 0.1 : play.pose === 'pull' ? 0.95 : play.pose === 'defend' ? 0.1 : 0.5,
      }, dt)
      rig.grip = batting(play, t, time + rig.phase)
    } else {
      const backingUp = play && t > 0.45 && t < 1.7
      turn(rig, backingUp ? 0.1 : -0.25, dt, 5)
      blend(rig, backingUp ? P.ready : { ...P.stand, sRx: -0.25 }, dt, 7)
    }
  }
}

function directBowler(rig, state, time, dt) {
  const { play, t } = playback
  const p = rig.p
  if (play && t < TIMING.RUN_UP + 0.3) {
    const u = clamp01(t / TIMING.RUN_UP)
    const from = Math.min(state.bowlerFrom, -15)
    const z = t < TIMING.RUN_UP ? from + (-9.35 - from) * u : -9.35 + (t - TIMING.RUN_UP) * 6
    const metres = Math.abs(z - p.z)
    p.x += (-0.75 - p.x) * (1 - Math.exp(-10 * dt))
    p.z = z
    turn(rig, 0, dt, 20)
    if (t < 0.52) blend(rig, running(rig, metres), dt, 24)
    else {
      // Gather, front arm high, bowling arm over the top at release, then follow through
      const w = clamp01((t - 0.52) / (TIMING.RUN_UP - 0.52))
      const after = clamp01((t - TIMING.RUN_UP) / 0.25)
      blend(rig, { lean: -0.1 + after * 0.75, twist: 0.35 * after - 0.2, hLx: -0.75 + after * 0.6, kL: 0.15, hRx: 0.3 - after * 0.9, kR: 0.5 + after * 0.5, sLx: -2.6 + (w + after) * 1.7, eL: -0.2, lift: Math.sin(w * Math.PI) * 0.22 }, dt, 30)
      p.sRx = 0.4 + w * 2.6 + after * 2.2
      p.sRz = -0.12
      p.eR = 0
    }
    return
  }
  if (p.sRx > Math.PI) p.sRx -= Math.PI * 2 // unwind the bowling arm without spinning it back
  if (play?.kind === 'WICKET' && t > CONTACT + play.travel * 0.6) {
    if (!moveTo(rig, -1.5, -2, 7, dt)) blend(rig, cheering(rig, time), dt)
    return
  }
  if (play && t < 1.75) {
    blend(rig, P.ready, dt, 6)
    return
  }
  if (moveTo(rig, rig.home.x, rig.home.z, 11, dt)) return
  turn(rig, 0, dt)
  blend(rig, { ...P.stand, sRx: -0.7, eR: -1.3, lean: 0.08 + Math.sin(time * 2) * 0.02 }, dt, 6)
}

function directKeeper(rig, time, dt) {
  const { play, t } = playback
  const f = play && t > CONTACT ? play : null
  if (f?.kind === 'WICKET' && t > CONTACT + f.travel * 0.6) {
    if (!moveTo(rig, 0.6, -1, 8, dt)) blend(rig, cheering(rig, time), dt)
    return
  }
  const collecting = f && f.end.z === KEEPER.z - 0.4
  const toStumps = f && f.fielder >= 0 && f.kind !== 'FOUR'
  const x = collecting ? f.end.x : toStumps ? 0.2 : rig.home.x
  const z = toStumps ? 11.4 : rig.home.z
  if (moveTo(rig, x, z, 7, dt)) return
  rig.p.x += (x - rig.p.x) * Math.min(1, dt * 12)
  turn(rig, Math.PI, dt)
  blend(rig, play && t > 0.3 && !toStumps ? (t > 1.1 ? P.ready : P.keep) : P.ready, dt, 9)
}

function directUmpire(rig, main, time, dt) {
  const { play, t } = playback
  turn(rig, rig.home.yaw, dt)
  if (main && play && t > CONTACT + 0.45) {
    const signal = { WICKET: P.signalOut, SIX: P.signalSix, WIDE: P.signalWide, NO_BALL: P.signalNoBall }[play.kind]
    if (signal) return blend(rig, signal, dt, 8)
    if (play.kind === 'FOUR') return blend(rig, { sRx: -1.35, sRz: Math.sin(time * 9) * 0.7, eR: -0.15 }, dt, 14)
  }
  blend(rig, play && t < CONTACT ? { ...P.handsBehind, lean: 0.3, head: -0.2 } : P.handsBehind, dt, 6)
}

function directFielder(rig, index, time, dt) {
  const { play, t } = playback
  const p = rig.p
  if (play && t > CONTACT) {
    if (play.kind === 'WICKET' && t > CONTACT + play.travel * 0.75) {
      const near = Math.hypot(rig.home.x, rig.home.z) < 32
      const caughtIt = play.fielder === index && t < CONTACT + play.travel + 0.35
      if (caughtIt) return blend(rig, P.catchHigh, dt, 20)
      const a = index * 0.9
      if (near && moveTo(rig, -1.5 + Math.cos(a) * 2.6, -2 + Math.sin(a) * 2.6, 9, dt)) return
      return blend(rig, cheering(rig, time), dt)
    }
    if (play.fielder === index) {
      const arrive = CONTACT + play.travel
      if (play.dismissal === 'caught') {
        turn(rig, facing(p.x, p.z, 0, 8), dt)
        return blend(rig, P.catchHigh, dt, 10)
      }
      const left = Math.hypot(play.end.x - p.x, play.end.z - p.z)
      if (t < arrive) {
        const speed = play.kind === 'FOUR' ? 8.5 : Math.min(15, left / Math.max(0.05, arrive - t))
        if (moveTo(rig, play.end.x, play.end.z, speed, dt)) return
        return blend(rig, P.gather, dt, 18)
      }
      if (play.kind !== 'FOUR') {
        turn(rig, facing(p.x, p.z, 0, 10), dt, 16)
        if (t < arrive + 0.1) return blend(rig, P.gather, dt, 22)
        if (t < arrive + 0.22) return blend(rig, P.windUp, dt, 26)
        if (t < arrive + 0.6) return blend(rig, P.release, dt, 26)
      }
    }
  }
  if (moveTo(rig, rig.home.x, rig.home.z, 6.5, dt)) return
  turn(rig, rig.home.yaw, dt, 5)
  // Walk in with the bowler, otherwise shift weight between balls
  if (play && t < 1.7) return blend(rig, P.ready, dt, 7)
  blend(rig, { ...P.stand, lean: 0.06 + Math.sin(time * 0.9 + rig.phase) * 0.03, sLx: -0.1, sRx: -0.1 }, dt, 4)
}

/* -------------------------------- component -------------------------------- */

export function CricketPlayers() {
  const { config } = useGraphics()
  const batting = useWorld((s) => s.match?.batting_team_short)
  const bowling = useWorld((s) => s.match?.bowling_team_short)

  const { group, meshes, cast } = useMemo(() => {
    const cast = makeCast()
    const geometries = buildGeometries()
    const group = new THREE.Group()
    const meshes = {}
    for (const [part, joints] of Object.entries(PARTS)) {
      const wearers = cast.filter((r) => WEAR[r.role].includes(part))
      const material = new THREE.MeshStandardMaterial({ roughness: part === 'helmet' ? 0.35 : 0.8, side: part === 'pad' ? THREE.DoubleSide : THREE.FrontSide })
      const mesh = new THREE.InstancedMesh(geometries[part], material, wearers.length * joints.length)
      mesh.frustumCulled = false
      mesh.castShadow = !['grille', 'trim', 'handle'].includes(part)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      wearers.forEach((r, i) => {
        r.slots ??= {}
        joints.forEach((j, k) => (r.slots[j] ??= []).push([mesh, i * joints.length + k]))
      })
      meshes[part] = { mesh, wearers, per: joints.length }
      group.add(mesh)
    }
    cast.forEach((r) => (r.emit = (joint, matrix) => r.slots[joint]?.forEach(([m, i]) => m.setMatrixAt(i, matrix))))
    return { group, meshes, cast }
  }, [])

  // Dress both sides in their team colours
  useEffect(() => {
    const bat = kitFor(batting)
    const bowl = kitFor(bowling)
    const c = new THREE.Color()
    const dress = (r, part) => {
      const kit = r.role === 'batter' ? bat : bowl
      const umpire = r.role === 'umpire'
      if (part === 'head') return r.skin
      if (part === 'fore') return umpire ? '#ece7da' : r.skin
      if (part === 'boot') return umpire ? '#20201e' : '#e9e6dc'
      if (part === 'pad' || part === 'glove') return r.role === 'keeper' ? kit.trim : '#ece8dc'
      if (part === 'mitt') return '#c98f2e'
      if (part === 'bat') return '#d8b57c'
      if (part === 'handle' || part === 'grille') return '#24272a'
      if (part === 'hat') return '#e9e3d2'
      if (umpire) return part === 'thigh' || part === 'shin' ? '#23272a' : part === 'trim' ? '#23272a' : '#ece7da'
      if (part === 'trim' || part === 'cap' || part === 'helmet') return kit.trim
      return kit.shirt
    }
    for (const [part, { mesh, wearers, per }] of Object.entries(meshes)) {
      wearers.forEach((r, i) => {
        c.set(dress(r, part))
        for (let k = 0; k < per; k++) mesh.setColorAt(i * per + k, c)
      })
      mesh.instanceColor.needsUpdate = true
    }
  }, [batting, bowling, meshes])

  const state = useMemo(() => ({ striker: 0, play: null, bowlerFrom: MARK_Z }), [])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05)
    const time = config.reducedMotion ? 0 : clock.elapsedTime
    directBatters(cast, state, time, dt)
    directBowler(cast[2], state, time, dt)
    directKeeper(cast[3], time, dt)
    directUmpire(cast[4], true, time, dt)
    directUmpire(cast[5], false, time, dt)
    for (let i = 6; i < cast.length; i++) directFielder(cast[i], i - 6, time, dt)
    for (const r of cast) solveRig(r.p, r.grip, r.scale, r.emit)
    for (const k in meshes) meshes[k].mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={group} />
}
