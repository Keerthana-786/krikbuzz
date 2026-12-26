import test from 'node:test'
import assert from 'node:assert/strict'
import { BOUNDARY, CONTACT, FIELDERS, advancePlayback, ballAt, buildPlay, enqueueDelivery, eventKind, onMoment, playback } from './matchPlay.js'

const ball = (o) => ({ seq: 1, bat_runs: 0, extra_type: null, wicket: false, ...o })
const radius = (p) => Math.hypot(p.x / BOUNDARY.x, p.z / BOUNDARY.z)
const seqs = Array.from({ length: 200 }, (_, i) => i + 1)
const at = (play, t) => {
  const p = { x: 0, y: 0, z: 0 }
  ballAt(play, t, p)
  return p
}

test('every backend outcome maps to its own event', () => {
  assert.equal(eventKind(ball()), 'DOT')
  assert.equal(eventKind(ball({ bat_runs: 3 })), 'RUNS')
  assert.equal(eventKind(ball({ bat_runs: 4 })), 'FOUR')
  assert.equal(eventKind(ball({ bat_runs: 6 })), 'SIX')
  assert.equal(eventKind(ball({ wicket: true })), 'WICKET')
  assert.equal(eventKind(ball({ extra_type: 'wide' })), 'WIDE')
  assert.equal(eventKind(ball({ extra_type: 'noball', bat_runs: 4 })), 'NO_BALL')
})

test('fours cross the rope along the ground, sixes clear it in the air', () => {
  for (const seq of seqs) {
    const four = buildPlay(ball({ seq, bat_runs: 4 }))
    const end = at(four, four.duration)
    assert.ok(radius(end) > 1 && end.y < 0.5)
    const six = buildPlay(ball({ seq, bat_runs: 6 }))
    let clearedAt = null
    for (let t = CONTACT; t < six.duration; t += 0.01) {
      const p = at(six, t)
      if (radius(p) >= 1) { clearedAt = p; break }
    }
    assert.ok(clearedAt && clearedAt.y > 3, `six ${seq} crossed at ${clearedAt?.y}`)
  }
})

test('dots, runs, extras and wickets stay inside the rope', () => {
  for (const seq of seqs)
    for (const o of [{}, { bat_runs: 1 }, { bat_runs: 2 }, { bat_runs: 3 }, { wicket: true }, { extra_type: 'wide' }, { extra_type: 'noball' }]) {
      const play = buildPlay(ball({ seq, ...o }))
      for (let t = 0; t < play.duration; t += 0.05) assert.ok(radius(at(play, t)) < 1, JSON.stringify({ seq, o, t }))
      assert.equal(play.runs, o.bat_runs || 0)
    }
})

test('the ball never jumps or goes underground', () => {
  for (const seq of seqs.slice(0, 60))
    for (const o of [{}, { bat_runs: 1 }, { bat_runs: 2 }, { bat_runs: 4 }, { bat_runs: 6 }, { wicket: true }, { extra_type: 'wide' }, { extra_type: 'noball', bat_runs: 2 }]) {
      const play = buildPlay(ball({ seq, ...o }))
      let prev = null
      for (let t = 0.76; t < play.duration; t += 0.004) {
        const p = at(play, t)
        assert.ok(p.y >= 0.04)
        if (prev) assert.ok(Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) < 2, `${JSON.stringify(o)} ${seq} t=${t}`)
        prev = p
      }
    }
})

test('choreography is identical for every viewer', () => {
  assert.deepEqual(buildPlay(ball({ seq: 9, bat_runs: 4 })), buildPlay(ball({ seq: 9, bat_runs: 4 })))
  assert.equal(FIELDERS.length, 9)
})

test('a burst after reconnecting plays only the newest deliveries, once each', () => {
  const seen = []
  const off = onMoment((p) => seen.push(p.ball.seq))
  for (let seq = 1; seq <= 40; seq++) enqueueDelivery(ball({ seq }))
  for (let i = 0; i < 600; i++) advancePlayback(1 / 60, false)
  off()
  assert.deepEqual(seen, [39, 40])
  assert.equal(playback.play, null)
})
