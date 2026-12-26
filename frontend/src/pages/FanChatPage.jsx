import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { AlertTriangle, MessageSquare, Send, ShieldAlert, ShieldCheck } from 'lucide-react'
import { api, formatTime } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useMatchSocket } from '../hooks/useMatchSocket'
import { AmbientCricketBg } from '../components/3d/AmbientCricketBg'
import { ConnectionPill, EmptyState, ErrorBanner, LoadingState, MatchSelector } from '../components/UI'

export function FanChatPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const [matches, setMatches] = useState([])
  const [matchId, setMatchId] = useState(Number(params.get('matchId')) || 1)
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState('')
  const endRef = useRef(null)

  const load = useCallback(async () => {
    setError('')
    try {
      const list = await api.matches()
      setMatches(list)
      const activeId = list.some((m) => m.id === matchId) ? matchId : list[0]?.id || 1
      const hist = await api.chatHistory(activeId)
      setMessages(hist)
    } catch (e) {
      setError(e.message || 'Failed to load chat history')
    } finally {
      setLoading(false)
    }
  }, [matchId])

  useEffect(() => {
    load()
  }, [load])

  const { status: wsStatus, lastSeq, sendChatMessage, reconnectNow } = useMatchSocket(matchId, {
    onChat: (msg) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
      if (msg.username === user?.username) {
        setNotice({ kind: 'ok', text: 'Message approved by moderation and published live.' })
      }
    },
    onChatError: (ev) => {
      const isRate = ev.status === 429
      setNotice({
        kind: isRate ? 'warn' : 'error',
        text: ev.detail || 'Message could not be sent.',
      })
    },
  })

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  const handleMatchChange = (id) => {
    setMatchId(id)
    setParams({ matchId: String(id) })
    setNotice(null)
  }

  const handleSend = async (e) => {
    e.preventDefault()
    if (!user || !text.trim()) return
    const payload = text.trim()
    setSending(true)
    setNotice(null)
    try {
      const res = await sendChatMessage(payload)
      setText('')
      if (res.via === 'rest' && res.message) {
        setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]))
        setNotice({ kind: 'ok', text: 'Message approved by moderation and published live.' })
      }
    } catch (err) {
      const isRate = err.status === 429
      setNotice({
        kind: isRate ? 'warn' : 'error',
        text: err.message,
      })
    } finally {
      setSending(false)
    }
  }

  if (loading) return <LoadingState label="Entering 3D Fan Lounge..." />

  return (
    <div className="relative space-y-5 pb-10">
      <AmbientCricketBg accent="#38bdf8" />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl flex items-center gap-2.5">
            <MessageSquare className="h-7 w-7 text-emerald-400" />
            3D Fan Lounge
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time moderated chat · Max 5 messages per 10 seconds · Persistent history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <MatchSelector matches={matches} selectedId={matchId} onChange={handleMatchChange} />
          <ConnectionPill status={wsStatus} lastSeq={lastSeq} onReconnect={reconnectNow} />
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="flex h-[65vh] min-h-[430px] flex-col overflow-hidden rounded-3xl border border-slate-700/80 bg-[#0b1324]/85 backdrop-blur-xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-5 py-3 text-xs text-slate-400">
          <span className="flex items-center gap-1.5 text-emerald-300 font-medium">
            <ShieldCheck className="h-4 w-4" />
            AI Moderation Active
          </span>
          <span>{messages.length} messages</span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {messages.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="Quiet in the stands"
              description="Start the conversation — cheer your team or debate the tactics!"
            />
          ) : (
            messages.map((m) => {
              const isMine = user?.username === m.username
              return (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.22 }}
                  className={`flex items-end gap-2.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  {/* 3D-styled avatar badge */}
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-xs font-bold shadow-md ${
                      isMine
                        ? 'from-emerald-400 to-teal-600 text-slate-950'
                        : 'from-sky-500 to-indigo-700 text-white'
                    }`}
                  >
                    {m.username?.[0]?.toUpperCase() || 'F'}
                  </div>

                  <div className={`flex max-w-[78%] flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-400">
                      <span className={`font-semibold ${isMine ? 'text-emerald-300' : 'text-slate-300'}`}>
                        {m.username}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">{formatTime(m.created_at)}</span>
                    </div>
                    <div
                      className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-lg ${
                        isMine
                          ? 'rounded-br-sm bg-emerald-500/20 text-emerald-50 border border-emerald-500/35'
                          : 'rounded-bl-sm bg-slate-800/85 text-slate-100 border border-slate-700/70'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                </motion.div>
              )
            })
          )}
          <div ref={endRef} />
        </div>

        {notice && (
          <div
            className={`mx-4 mb-2 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
              notice.kind === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : notice.kind === 'warn'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {notice.kind === 'ok' ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : notice.kind === 'warn' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        <div className="border-t border-slate-800 bg-slate-900/60 p-4">
          {!user ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-slate-300">Sign in to post messages in the live fan chat.</span>
              <Link
                to="/auth"
                state={{ from: `/chat?matchId=${matchId}` }}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSend} className="flex items-center gap-2.5">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={300}
                placeholder="Share your reaction to the match... (max 300 chars)"
                className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-[#070d19] px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500/60"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
