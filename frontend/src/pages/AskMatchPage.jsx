import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { api, formatTime } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { ErrorBanner, LoadingState, MatchSelector } from '../components/UI'
import { AskOrb3D } from '../components/3d/Interactive3DWidgets'

function FormattedAiAnswer({ text }) {
  const lines = (text || '').split('\n')
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-100">
      {lines.map((line, idx) => {
        const trimmed = line.trim()
        const isBullet = /^[-*•]\s+/.test(trimmed)
        const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : line
        // Highlight bold segments **...** and numbers with cricket units
        const parts = content.split(/(\*\*[^*]+\*\*)/g)
        const rendered = parts.map((p, i) =>
          p.startsWith('**') && p.endsWith('**') ? (
            <strong key={i} className="font-semibold text-emerald-300">
              {p.slice(2, -2)}
            </strong>
          ) : (
            <span key={i}>{p}</span>
          )
        )
        if (isBullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              <span>{rendered}</span>
            </div>
          )
        }
        return trimmed ? <p key={idx}>{rendered}</p> : <div key={idx} className="h-1" />
      })}
    </div>
  )
}

export function AskMatchPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const [matches, setMatches] = useState([])
  const [matchId, setMatchId] = useState(Number(params.get('matchId')) || 4)
  const [detail, setDetail] = useState(null)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [asking, setAsking] = useState(false)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)

  const load = useCallback(async () => {
    setError('')
    try {
      const list = await api.matches()
      setMatches(list)
      const activeId = list.some((m) => m.id === matchId) ? matchId : list[0]?.id || 1
      const d = await api.match(activeId)
      setDetail(d)
    } catch (e) {
      setError(e.message || 'Failed to load match')
    } finally {
      setLoading(false)
    }
  }, [matchId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, asking])

  const suggestions = useMemo(() => {
    if (!detail) return []
    if (detail.status === 'upcoming') {
      return [
        'When does this match start?',
        'Which teams are playing and where is the venue?',
        'What is the match format and overs limit?',
        'What is the current score?',
      ]
    }
    if (detail.status === 'completed') {
      return [
        'Who won the match?',
        'Who is the top scorer?',
        'Who took the most wickets?',
        'How many boundaries were hit?',
        'Summarize the match.',
      ]
    }
    return [
      'What is the current score?',
      'Who is the top scorer?',
      'Who took the most wickets?',
      'How many boundaries were hit?',
      'Summarize the match.',
    ]
  }, [detail])

  const handleMatchChange = (id) => {
    setMatchId(id)
    setParams({ matchId: String(id) })
    setMessages([])
  }

  const submitQuestion = async (q) => {
    const trimmed = q.trim()
    if (!user || !trimmed || asking) return
    setQuestion('')
    const userTs = new Date().toISOString()
    setMessages((prev) => [...prev, { role: 'user', text: trimmed, timestamp: userTs }])
    setAsking(true)
    try {
      const res = await api.ask(matchId, trimmed)
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: res.answer,
          grounded: res.grounded,
          aiConfigured: res.ai_configured,
          timestamp: new Date().toISOString(),
          originalQuestion: trimmed,
        },
      ])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: err.message || 'Request failed.',
          grounded: false,
          error: true,
          timestamp: new Date().toISOString(),
          originalQuestion: trimmed,
        },
      ])
    } finally {
      setAsking(false)
    }
  }

  const handleVoiceInput = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) return
    if (listening) return
    const rec = new SpeechRec()
    rec.lang = 'en-US'
    rec.interimResults = false
    setListening(true)
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || ''
      if (transcript) setQuestion(transcript)
      setListening(false)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    rec.start()
  }

  const speechSupported = typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)

  if (loading) return <LoadingState label="Initializing 3D Gemini AI Orb..." />

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl flex items-center gap-2.5">
            <Sparkles className="h-7 w-7 text-emerald-400" />
            Ask the Match AI
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            3D Holographic Gemini Analyst · Grounded strictly in PostgreSQL match data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <MatchSelector matches={matches} selectedId={matchId} onChange={handleMatchChange} />
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Chat
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {detail && !detail.ai_configured && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <strong>Gemini API key not configured on backend.</strong> Set{' '}
            <code className="rounded bg-slate-900/70 px-1.5 py-0.5 font-mono">GEMINI_API_KEY</code> and{' '}
            <code className="rounded bg-slate-900/70 px-1.5 py-0.5 font-mono">GEMINI_MODEL</code> in{' '}
            <code className="rounded bg-slate-900/70 px-1.5 py-0.5 font-mono">backend/.env</code>.
          </div>
        </div>
      )}

      {/* 3D Holographic AI Orb + Dynamic Suggested Questions */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-4">
          <AskOrb3D thinking={asking} />
        </div>
        <div className="lg:col-span-8 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Suggested Questions ({detail?.status?.toUpperCase()})
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={!user || asking}
                onClick={() => submitQuestion(s)}
                className="rounded-xl border border-slate-700/80 bg-[#0d1526]/90 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-200 disabled:opacity-40"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Conversation Container */}
      <div className="flex h-[54vh] min-h-[380px] flex-col overflow-hidden rounded-3xl border border-slate-800 bg-[#0d1526]/95 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-5 py-3 text-xs">
          <span className="font-medium text-slate-300 truncate pr-2">
            {detail?.team_a} vs {detail?.team_b} · {detail?.total_balls} deliveries indexed
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Strict Grounding
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <p className="font-display text-base font-bold text-white">Ask anything about this match</p>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                Every answer is generated strictly from PostgreSQL batting scorecards, bowling figures,
                scheduled start times, and ball-by-ball records.
              </p>
            </div>
          ) : (
            messages.map((m, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 shadow-lg ${
                    m.role === 'user'
                      ? 'rounded-tr-sm bg-emerald-500/20 text-emerald-50 border border-emerald-500/35'
                      : 'rounded-tl-sm bg-slate-800/90 text-slate-100 border border-slate-700/70'
                  }`}
                >
                  {m.role === 'ai' && (
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="h-3 w-3 text-emerald-400" />
                        <span className={m.grounded ? 'text-emerald-300' : 'text-amber-300'}>
                          {m.grounded ? 'Grounded Answer · Gemini' : 'Data / AI Unavailable'}
                        </span>
                      </span>
                      {m.error && m.originalQuestion && (
                        <button
                          type="button"
                          onClick={() => submitQuestion(m.originalQuestion)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Retry
                        </button>
                      )}
                    </div>
                  )}

                  {m.role === 'ai' ? (
                    <FormattedAiAnswer text={m.text} />
                  ) : (
                    <p className="text-sm whitespace-pre-wrap">{m.text}</p>
                  )}

                  <div className="mt-1.5 text-right font-mono text-[10px] text-slate-500">
                    {formatTime(m.timestamp)}
                  </div>
                </div>
              </motion.div>
            ))
          )}

          {asking && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-slate-800/80 px-4 py-2.5 text-xs text-slate-200">
                <span className="flex gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </span>
                Gemini is analyzing PostgreSQL match data...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-slate-800 bg-slate-900/60 p-4">
          {!user ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-slate-300">Sign in to ask AI questions about this match.</span>
              <Link
                to="/auth"
                state={{ from: `/ask?matchId=${matchId}` }}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Sign In
              </Link>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                submitQuestion(question)
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={300}
                placeholder="Ask about runs, wickets, run rate, or start time..."
                className="min-w-0 flex-1 rounded-xl border border-slate-700/80 bg-[#070d19] px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500/60"
              />
              {speechSupported && (
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  title="Voice question (Web Speech API)"
                  className={`rounded-xl border p-2.5 transition ${
                    listening
                      ? 'border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              )}
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                Ask
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
