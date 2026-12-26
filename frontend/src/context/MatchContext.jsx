import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { readMatch, saveMatch, savedIndex } from '../lib/offlineStore'
import { useMatchSocket } from '../hooks/useMatchSocket'
import { enqueueDelivery, resetPlayback } from '../world/matchPlay'
import { world } from '../world/worldStore'

const MatchContext = createContext(null)

/** The parts of a match that arrive with every ball, as opposed to the full scorecards. */
const pickSummary = (d) => {
  const { innings, over_commentaries, recent_balls, ai_configured, ...summary } = d // eslint-disable-line no-unused-vars
  return summary
}

/**
 * The match the whole app is watching. One REST snapshot plus one WebSocket feed both the pages
 * and the 3D world, so the scoreboard, the stadium screens and the players always agree.
 *
 * `offline` means the score on screen is a saved one, because the device has no connection or the
 * server is not answering. Nothing may be labelled live while it is true.
 * `matchRef` is "demo" (always the current demo match) or a numeric id.
 */
export function MatchProvider({ children }) {
  const [matchRef, setMatchRef] = useState('demo')
  const [matches, setMatches] = useState([])
  const [detail, setDetail] = useState(null)
  const [balls, setBalls] = useState([])
  const [overNotes, setOverNotes] = useState([])
  const [snapshot, setSnapshot] = useState({ id: null, seq: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const listeners = useRef(new Set())
  const detailUsers = useRef(0)
  const loadToken = useRef(0)
  const refreshing = useRef(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [fromSaved, setFromSaved] = useState(false)
  const [lagging, setLagging] = useState(false)
  const [syncedAt, setSyncedAt] = useState(null)
  const loadedRef = useRef(null) // which matchRef `detail` belongs to
  const lastSync = useRef(0) // last time the server confirmed what is on screen
  const full = useRef(null) // last whole match response, and when it arrived
  const latest = useRef({})
  latest.current = { detail, balls, matches }

  const gotFull = useCallback((d) => {
    lastSync.current = Date.now()
    full.current = { detail: d, at: lastSync.current }
  }, [])
  const save = useCallback(() => {
    const f = full.current
    const { detail: d, balls: b, matches: m } = latest.current
    if (!f || d?.id !== f.detail.id) return
    const current = d.total_balls === f.detail.total_balls
    saveMatch(localStorage, { detail: f.detail, balls: b, matches: m, syncedAt: current ? lastSync.current : f.at })
  }, [])
  const showSaved = useCallback((ref) => {
    const saved = readMatch(localStorage, ref)
    if (!saved) return false
    setDetail(saved.detail)
    setBalls(saved.balls)
    setOverNotes(saved.detail.over_commentaries || [])
    setMatches((m) => (m.length ? m : savedIndex(localStorage).matches))
    lastSync.current = saved.syncedAt
    setSyncedAt(saved.syncedAt)
    loadedRef.current = ref
    return true
  }, [])

  const refreshMatches = useCallback(() => api.matches().then(setMatches).catch(() => {}), [])

  const load = useCallback(async () => {
    const token = ++loadToken.current
    setError('')
    try {
      let [d, b] = await Promise.all([api.match(matchRef), api.balls(matchRef, 0)])
      // "demo" can move to the next match between the two answers
      if (b.length ? b[0].match_id !== d.id : d.total_balls) b = await api.balls(d.id, 0)
      if (token !== loadToken.current) return
      resetPlayback()
      setDetail(d)
      setBalls(b)
      setOverNotes(d.over_commentaries || [])
      setSnapshot({ id: d.id, seq: b.at(-1)?.seq || 0 })
      loadedRef.current = matchRef
      gotFull(d)
      setFromSaved((was) => {
        if (was) setNotice('Back online. The score is up to date.')
        return false
      })
      setTimeout(save) // once the new state has rendered
    } catch (e) {
      if (token !== loadToken.current) return
      const unreachable = !e.status || e.status >= 500
      if (unreachable && loadedRef.current === matchRef) setFromSaved(true)
      else if (unreachable && showSaved(matchRef)) setFromSaved(true)
      else setError(unreachable && !navigator.onLine ? 'You are offline, and this match has not been saved on this device.' : e.message)
    } finally {
      if (token === loadToken.current) setLoading(false)
    }
  }, [matchRef, gotFull, save, showSaved])

  useEffect(() => {
    setLoading(true)
    setNotice('')
    load()
    refreshMatches()
  }, [load, refreshMatches])

  // Server not up yet (or restarting): keep trying quietly until it answers
  useEffect(() => {
    if (!online || !(fromSaved || (error && !detail))) return
    const t = setInterval(() => {
      load()
      refreshMatches()
    }, 5000)
    return () => clearInterval(t)
  }, [online, fromSaved, error, detail, load, refreshMatches])

  const refreshDetail = useCallback(async () => {
    if (!snapshot.id || refreshing.current) return
    refreshing.current = true
    try {
      const d = await api.match(snapshot.id)
      setDetail((prev) => (prev && prev.id === d.id && prev.total_balls > d.total_balls ? { ...d, ...pickSummary(prev) } : d))
      gotFull(d)
      setOverNotes(d.over_commentaries || [])
    } catch {
      /* the next event retries */
    } finally {
      refreshing.current = false
    }
  }, [snapshot.id, gotFull])

  const { status, lastSeq, send, reconnect } = useMatchSocket(snapshot.id, snapshot.seq, (event) => {
    lastSync.current = Date.now()
    switch (event.type) {
      case 'ball':
        setBalls((prev) => (prev.at(-1)?.seq >= event.ball.seq ? prev : [...prev, event.ball]))
        enqueueDelivery(event.ball)
        break
      case 'score':
        if (event.match) setDetail((prev) => (prev ? { ...prev, ...event.match } : prev))
        if (detailUsers.current) refreshDetail()
        break
      case 'over_complete':
        refreshDetail()
        break
      case 'innings_transition':
        refreshDetail()
        refreshMatches()
        setNotice(
          event.transition.completed
            ? `${event.transition.result_text}. The next demo match starts shortly.`
            : `Innings break. ${event.transition.batting_team} need ${event.transition.target} to win.`
        )
        break
      case 'match_rollover':
        refreshMatches()
        if (matchRef === 'demo') {
          setNotice('A new demo match is under way.')
          load()
        }
        break
      case 'ai_commentary':
        setOverNotes((prev) =>
          prev.some((x) => x.innings === event.innings && x.over === event.over) ? prev : [event, ...prev]
        )
        break
      case 'ball_ai_commentary':
        setBalls((prev) => prev.map((b) => (b.seq === event.seq ? { ...b, ai_commentary: event.text } : b)))
        break
      default:
    }
    listeners.current.forEach((l) => l(event))
  })

  // ---- offline
  // A short reconnection is not worth a banner; a longer one means the score may be old
  useEffect(() => {
    if (status !== 'reconnecting') return setLagging(false)
    const t = setTimeout(() => setLagging(true), 6000)
    return () => clearTimeout(t)
  }, [status])

  useEffect(() => {
    const down = () => {
      setOnline(false)
      save()
      // The scorecard refreshes less often than the score. If it is behind, step back to the last
      // moment when everything agreed, instead of showing a score its own card contradicts.
      const { detail: d } = latest.current
      if (d && full.current?.detail.id === d.id && full.current.detail.total_balls !== d.total_balls) showSaved(loadedRef.current)
      setSyncedAt(lastSync.current || null)
      if (d) setFromSaved(true)
    }
    const up = () => {
      setOnline(true)
      load()
      refreshMatches()
    }
    window.addEventListener('offline', down)
    window.addEventListener('online', up)
    return () => {
      window.removeEventListener('offline', down)
      window.removeEventListener('online', up)
    }
  }, [load, refreshMatches, save, showSaved])

  const offline = !online || fromSaved || lagging
  useEffect(() => {
    if (offline) setSyncedAt(lastSync.current || null)
    document.documentElement.toggleAttribute('data-offline', offline)
  }, [offline])

  // Keep the saved copy a few seconds behind play at most
  useEffect(() => {
    if (offline) return
    const t = setInterval(() => {
      const { detail: d } = latest.current
      if (!d || document.visibilityState !== 'visible') return
      if (full.current?.detail.id === d.id && full.current.detail.total_balls !== d.total_balls) refreshDetail().then(save)
      else save()
    }, 5000)
    window.addEventListener('pagehide', save)
    return () => {
      clearInterval(t)
      window.removeEventListener('pagehide', save)
    }
  }, [offline, refreshDetail, save])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 9000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    if (!detail) return
    const bowling = detail.batting_team === detail.team_a ? detail.team_b_short : detail.team_a_short
    const batting = detail.batting_team === detail.team_a ? detail.team_a_short : detail.team_b_short
    world.set({ match: { ...detail, batting_team_short: batting, bowling_team_short: bowling, saved: offline } })
  }, [detail, offline])

  const subscribe = useCallback((l) => {
    listeners.current.add(l)
    return () => listeners.current.delete(l)
  }, [])

  const value = useMemo(
    () => ({
      matchRef, setMatchRef, matches, detail, balls, overNotes, loading, error, notice, setNotice,
      reload: load, refreshDetail, refreshMatches, status, lastSeq, send, reconnect, subscribe, detailUsers, online, offline, syncedAt,
    }),
    [matchRef, matches, detail, balls, overNotes, loading, error, notice, load, refreshDetail, refreshMatches, status, lastSeq, send, reconnect, subscribe, online, offline, syncedAt]
  )
  return <MatchContext.Provider value={value}>{children}</MatchContext.Provider>
}

export function useMatch() {
  const ctx = useContext(MatchContext)
  if (!ctx) throw new Error('useMatch must be used inside MatchProvider')
  return ctx
}

/** For pages that show full scorecards: refresh them on every ball instead of every over. */
export function useLiveDetail(active = true) {
  const { detailUsers, refreshDetail } = useMatch()
  useEffect(() => {
    if (!active) return
    detailUsers.current += 1
    refreshDetail()
    return () => void (detailUsers.current -= 1)
  }, [active, detailUsers, refreshDetail])
}

/** Subscribe to raw socket events, e.g. chat. */
export function useMatchEvent(handler) {
  const { subscribe } = useMatch()
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe])
}
