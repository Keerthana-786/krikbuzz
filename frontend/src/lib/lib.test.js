import test from 'node:test'
import assert from 'node:assert/strict'
import { isSaved, readMatch, saveMatch, savedIndex, syncTime } from './offlineStore.js'
import { dictationError, joinSpoken, sentences, speakable } from './speech.js'

const memory = (limit = Infinity) => {
  const m = new Map()
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > limit) throw new Error('QuotaExceededError')
      m.set(k, v)
    },
    removeItem: (k) => m.delete(k),
    size: () => m.size,
  }
}
const match = (id, total, slug = String(id)) => ({ id, slug, total_balls: total, innings: [{ number: 1 }] })
const balls = (n) => Array.from({ length: n }, (_, i) => ({ seq: i + 1 }))

test('a saved match reads back with its time, by id and by demo', () => {
  const s = memory()
  saveMatch(s, { detail: match(7, 3, 'demo'), balls: balls(3), matches: [{ id: 7 }], syncedAt: 123 })
  assert.deepEqual(readMatch(s, 'demo'), readMatch(s, '7'))
  assert.equal(readMatch(s, 'demo').syncedAt, 123)
  assert.equal(readMatch(s, '8'), null)
  assert.ok(isSaved(s, 7) && isSaved(s, 'demo') && !isSaved(s, 8))
})

test('balls newer than the scorecard are not saved, so the two always agree', () => {
  const s = memory()
  saveMatch(s, { detail: match(1, 10), balls: balls(12), matches: [], syncedAt: 1 })
  assert.equal(readMatch(s, 1).balls.at(-1).seq, 10)
})

test('only the three latest matches stay on the device', () => {
  const s = memory()
  for (const id of [1, 2, 3, 4]) saveMatch(s, { detail: match(id, 0), balls: [], matches: [], syncedAt: 1 })
  assert.deepEqual(savedIndex(s).ids, [4, 3, 2])
  assert.equal(readMatch(s, 1), null)
  assert.equal(s.size(), 4)
})

test('full or damaged storage never throws', () => {
  assert.equal(saveMatch(memory(5), { detail: match(1, 0), balls: [], matches: [], syncedAt: 1 }), false)
  const s = memory()
  s.setItem('boundaryverse_saved_index', '{oops')
  assert.equal(readMatch(s, 'demo'), null)
})

test('the sync time names the day once it is not today', () => {
  const now = new Date(2026, 5, 2, 12)
  assert.doesNotMatch(syncTime(new Date(2026, 5, 2, 9).getTime(), now), /,/)
  assert.match(syncTime(new Date(2026, 5, 1, 9).getTime(), now), /,/)
})

test('spoken words join typed ones and respect the limit', () => {
  assert.equal(joinSpoken('', ' who is the top scorer '), 'who is the top scorer')
  assert.equal(joinSpoken('In over 5,', 'who bowled'), 'In over 5, who bowled')
  assert.equal(joinSpoken('', 'x'.repeat(400)).length, 300)
})

test('answers are spoken as cricket, without markup', () => {
  assert.equal(speakable('**Chennai Comets** are 148/3.\n- Run rate 7.40\n- Target 201'), 'Chennai Comets are 148 for 3. Run rate 7.40. Target 201')
  assert.deepEqual(sentences('They need 12 at 7.40 an over. Can they?'), ['They need 12 at 7.40 an over.', 'Can they?'])
})

test('every recognition error offers typing or a retry', () => {
  for (const c of ['not-allowed', 'service-not-allowed', 'audio-capture', 'no-speech', 'network', 'language-not-supported', undefined])
    assert.match(dictationError(c), /type|again/)
})
