/**
 * The last synchronised scorecards, kept on the device for reading without a connection.
 *
 * Only public match data is stored: no token, no profile, no predictions, no chat. Every record
 * carries the time it was fetched. `storage` is passed in so this runs under Node tests.
 */
const INDEX = 'boundaryverse_saved_index'
const RECORD = (id) => `boundaryverse_saved_match_${id}`
const KEEP = 3

const read = (storage, key) => {
  try {
    return JSON.parse(storage.getItem(key))
  } catch {
    return null
  }
}

export function savedIndex(storage) {
  const i = read(storage, INDEX)
  return i && Array.isArray(i.ids) ? i : { ids: [], demoId: null, matches: [] }
}

/**
 * `detail` must be a whole /api/matches/{id} response. Balls newer than it are left out, so the
 * saved score, scorecard and ball-by-ball feed always describe the same moment.
 */
export function saveMatch(storage, { detail, balls, matches, syncedAt }) {
  const index = savedIndex(storage)
  const ids = [detail.id, ...index.ids.filter((id) => id !== detail.id)]
  const record = { detail, balls: balls.slice(0, detail.total_balls), syncedAt }
  try {
    ids.splice(KEEP).forEach((id) => storage.removeItem(RECORD(id)))
    storage.setItem(RECORD(detail.id), JSON.stringify(record))
    storage.setItem(INDEX, JSON.stringify({ ids, demoId: detail.slug === 'demo' ? detail.id : index.demoId, matches: matches?.length ? matches : index.matches }))
    return true
  } catch {
    return false // storage is full or blocked: the app still works, just not offline
  }
}

/** `ref` is "demo" or a match id. Returns { detail, balls, syncedAt } or null. */
export function readMatch(storage, ref) {
  const id = ref === 'demo' ? savedIndex(storage).demoId : Number(ref)
  const r = id ? read(storage, RECORD(id)) : null
  return r?.detail?.innings && Array.isArray(r.balls) && r.syncedAt ? r : null
}

export function isSaved(storage, ref) {
  const i = savedIndex(storage)
  return i.ids.includes(ref === 'demo' ? i.demoId : Number(ref))
}

/** "14:32:10", with the date once it is not from today. */
export function syncTime(at, now = new Date()) {
  const d = new Date(at)
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`
}
