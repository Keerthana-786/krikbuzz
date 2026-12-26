import { useCallback, useEffect, useRef, useState } from 'react'
import { buildWsUrl } from '../lib/api'

/**
 * One WebSocket per match with exponential-backoff reconnection. It always reconnects with the
 * last sequence number it processed, so the server replays exactly what was missed, and it drops
 * anything at or below that number, so no delivery is handled twice.
 *
 * `matchId` stays null until the REST snapshot has loaded; `startSeq` is that snapshot's last ball.
 */
export function useMatchSocket(matchId, startSeq, onEvent) {
  const [status, setStatus] = useState('connecting') // connecting | live | reconnecting | offline
  const [lastSeq, setLastSeq] = useState(0)
  const socketRef = useRef(null)
  const reconnectRef = useRef(() => {})
  const handler = useRef(onEvent)
  handler.current = onEvent

  useEffect(() => {
    if (!matchId) return
    let seq = startSeq
    let attempts = 0
    let timer
    let closed = false
    setLastSeq(seq)

    const connect = () => {
      clearTimeout(timer)
      if (!navigator.onLine) return setStatus('offline') // the `online` event starts it again
      setStatus(attempts ? 'reconnecting' : 'connecting')
      const ws = new WebSocket(buildWsUrl(matchId, seq))
      socketRef.current = ws
      ws.onopen = () => {
        if (ws !== socketRef.current) return
        attempts = 0
        setStatus('live')
      }
      ws.onmessage = ({ data }) => {
        if (ws !== socketRef.current) return
        let event
        try {
          event = JSON.parse(data)
        } catch {
          return
        }
        if (event.type === 'ball') {
          if (event.ball.seq <= seq) return
          seq = event.ball.seq
          setLastSeq(seq)
        }
        handler.current(event)
      }
      ws.onclose = () => {
        if (closed || ws !== socketRef.current) return
        attempts += 1
        setStatus('reconnecting')
        timer = setTimeout(connect, Math.min(1000 * 1.6 ** (attempts - 1), 8000))
      }
    }
    const reconnect = () => {
      const old = socketRef.current
      attempts = 1
      connect()
      old?.close()
    }
    // A dead connection can look open for minutes; stop it so nothing on screen still claims to be live
    const goOffline = () => {
      clearTimeout(timer)
      const old = socketRef.current
      socketRef.current = null
      setStatus('offline')
      old?.close()
    }
    // Phones suspend sockets in the background: catch up as soon as the page is visible again
    const onVisible = () => {
      if (document.visibilityState === 'visible' && socketRef.current?.readyState !== WebSocket.OPEN) reconnect()
    }
    reconnectRef.current = reconnect
    connect()
    window.addEventListener('online', reconnect)
    window.addEventListener('offline', goOffline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      closed = true
      clearTimeout(timer)
      window.removeEventListener('online', reconnect)
      window.removeEventListener('offline', goOffline)
      document.removeEventListener('visibilitychange', onVisible)
      const ws = socketRef.current
      socketRef.current = null
      // Closing a socket mid-handshake logs a browser error; let it open first
      if (ws?.readyState === WebSocket.CONNECTING) ws.onopen = () => ws.close()
      else ws?.close()
    }
  }, [matchId, startSeq])

  const send = useCallback((payload) => {
    if (socketRef.current?.readyState !== WebSocket.OPEN) return false
    socketRef.current.send(JSON.stringify(payload))
    return true
  }, [])
  const reconnect = useCallback(() => reconnectRef.current(), [])

  return { status, lastSeq, send, reconnect }
}
