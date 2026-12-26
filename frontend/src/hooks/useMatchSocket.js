import { useCallback, useEffect, useRef, useState } from 'react'
import { api, buildWsUrl, getToken } from '../lib/api'

/**
 * Connects to /ws?matchId={id}&since={lastSeq} with automatic exponential-backoff
 * reconnection and strict seq deduplication so zero deliveries are lost or duplicated.
 */
export function useMatchSocket(matchId, { onBall, onScore, onChat, onChatError, onAiCommentary, onBallAiCommentary, onInningsTransition } = {}) {
  const [status, setStatus] = useState('disconnected') // connecting | live | reconnecting | disconnected
  const [lastSeq, setLastSeq] = useState(0)
  const [reconnectCount, setReconnectCount] = useState(0)

  const wsRef = useRef(null)
  const lastSeqRef = useRef(0)
  const retryRef = useRef(null)
  const attemptRef = useRef(0)
  const closedManuallyRef = useRef(false)

  const handlersRef = useRef({})
  handlersRef.current = {
    onBall,
    onScore,
    onChat,
    onChatError,
    onAiCommentary,
    onBallAiCommentary,
    onInningsTransition,
  }

  useEffect(() => {
    lastSeqRef.current = 0
    setLastSeq(0)
  }, [matchId])

  const syncSeq = useCallback((seq) => {
    if (typeof seq === 'number' && seq > lastSeqRef.current) {
      lastSeqRef.current = seq
      setLastSeq(seq)
    }
  }, [])

  const connect = useCallback(() => {
    if (!matchId || closedManuallyRef.current) return
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return
    }
    setStatus(attemptRef.current > 0 ? 'reconnecting' : 'connecting')
    const url = buildWsUrl(matchId, lastSeqRef.current)
    const socket = new WebSocket(url)
    wsRef.current = socket

    socket.onopen = () => {
      attemptRef.current = 0
      setStatus('live')
    }

    socket.onmessage = (ev) => {
      let data
      try {
        data = JSON.parse(ev.data)
      } catch {
        return
      }
      if (data.type === 'ball' && data.ball) {
        if (data.ball.seq > lastSeqRef.current) {
          lastSeqRef.current = data.ball.seq
          setLastSeq(data.ball.seq)
          handlersRef.current.onBall?.(data.ball)
        }
      } else if (data.type === 'score') {
        handlersRef.current.onScore?.(data.score, data.match)
      } else if (data.type === 'chat' && data.message) {
        handlersRef.current.onChat?.(data.message)
      } else if (data.type === 'chat_error') {
        handlersRef.current.onChatError?.(data)
      } else if (data.type === 'ai_commentary') {
        handlersRef.current.onAiCommentary?.(data)
      } else if (data.type === 'ball_ai_commentary') {
        handlersRef.current.onBallAiCommentary?.(data)
      } else if (data.type === 'innings_transition') {
        handlersRef.current.onInningsTransition?.(data.transition)
      }
    }

    socket.onclose = () => {
      if (closedManuallyRef.current) {
        setStatus('disconnected')
        return
      }
      attemptRef.current += 1
      setReconnectCount((c) => c + 1)
      setStatus('reconnecting')
      const delay = Math.min(1000 * Math.pow(1.6, attemptRef.current - 1), 8000)
      retryRef.current = window.setTimeout(connect, delay)
    }

    socket.onerror = () => {
      socket.close()
    }
  }, [matchId])

  useEffect(() => {
    closedManuallyRef.current = false
    attemptRef.current = 0
    connect()
    return () => {
      closedManuallyRef.current = true
      if (retryRef.current) clearTimeout(retryRef.current)
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
  }, [connect])

  const sendChatMessage = useCallback(
    async (text) => {
      const tok = getToken()
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && tok) {
        wsRef.current.send(JSON.stringify({ type: 'chat', token: tok, text }))
        return { via: 'ws' }
      }
      const msg = await api.sendChat(matchId, text)
      return { via: 'rest', message: msg }
    },
    [matchId]
  )

  const reconnectNow = useCallback(() => {
    if (retryRef.current) clearTimeout(retryRef.current)
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    closedManuallyRef.current = false
    attemptRef.current = 1
    connect()
  }, [connect])

  return { status, lastSeq, reconnectCount, syncSeq, sendChatMessage, reconnectNow }
}
