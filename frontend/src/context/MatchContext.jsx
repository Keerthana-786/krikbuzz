import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useMatchSocket } from '../hooks/useMatchSocket'
import { enqueueDelivery, resetPlayback } from '../world/matchPlay'
import { world } from '../world/worldStore'

const MatchContext = createContext(null)

/**
 * The match the whole app is watching. One REST snapshot plus one WebSocket feed both the pages
 * and the 3D world, so the scoreboard, the stadium screens and the players always agree.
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

  const refreshMatches = useCallback(() => api.matches().then(setMatches).catch(() => {}), [])

  const load = useCallback(async () => {
    const token = ++loadToken.current
    setError('')
    try {
      const d = await api.match(matchRef)
      const b = await api.balls(d.id, 0)
      if (token !== loadToken.current) return
      resetPlayback()
      setDetail(d)
      setBalls(b)
      setOverNotes(d.over_commentaries || [])
      setSnapshot({ id: d.id, seq: b.at(-1)?.seq || 0 })
    } catch (e) {
      if (token === loadToken.current) setError(e.message)
    } finally {
      if (token === loadToken.current) setLoading(false)
    }
  }, [matchRef])

  useEffect(() => {
    setLoading(true)
    setNotice('')
    load()
    refreshMatches()
  }, [load, refreshMatches])

  // Server not up yet (or restarting): keep trying quietly until it answers
  useEffect(() => {
    if (!error || detail) return
    const t = setTimeout(() => {
      load()
      refreshMatches()
    }, 5000)
    return () => clearTimeout(t)
  }, [error, detail, load, refreshMatches])

  const refreshDetail = useCallback(async () => {
    if (!snapshot.id || refreshing.current) return
    refreshing.current = true
    try {
      const d = await api.match(snapshot.id)
      setDetail((prev) => (prev && prev.id === d.id && prev.total_balls > d.total_balls ? prev : d))
      setOverNotes(d.over_commentaries || [])
    } catch {
      /* the next event retries */
    } finally {
      refreshing.current = false
    }
  }, [snapshot.id])

  const { status, lastSeq, send, reconnect } = useMatchSocket(snapshot.id, snapshot.seq, (event) => {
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

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 9000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    if (!detail) return
    const bowling = detail.batting_team === detail.team_a ? detail.team_b_short : detail.team_a_short
    const batting = detail.batting_team === detail.team_a ? detail.team_a_short : detail.team_b_short
    world.set({ match: { ...detail, batting_team_short: batting, bowling_team_short: bowling } })
  }, [detail])

  const subscribe = useCallback((l) => {
    listeners.current.add(l)
    return () => listeners.current.delete(l)
  }, [])

  const value = useMemo(
    () => ({
      matchRef, setMatchRef, matches, detail, balls, overNotes, loading, error, notice, setNotice,
      reload: load, refreshDetail, refreshMatches, status, lastSeq, send, reconnect, subscribe, detailUsers,
    }),
    [matchRef, matches, detail, balls, overNotes, loading, error, notice, load, refreshDetail, refreshMatches, status, lastSeq, send, reconnect, subscribe]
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
