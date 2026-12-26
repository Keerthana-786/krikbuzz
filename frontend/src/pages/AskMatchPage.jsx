import { useEffect, useMemo, useRef, useState } from 'react'
import { Mic, RotateCcw, Send, Square, Trash2, Volume2, VolumeX } from 'lucide-react'
import { api, formatTime } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useMatch } from '../context/MatchContext'
import { canDictate, canRead, useDictation, useReader } from '../hooks/useSpeech'
import { Button, MatchSelector, OfflineNote, PageFrame, SignInPrompt, cx, useMatchParam, usePage } from '../components/UI'
import { world } from '../world/worldStore'

const SUGGEST = {
  upcoming: ['When does this match start?', 'Which teams are playing, and where?', 'How many overs is this match?'],
  live: ['What is the score?', 'Who is the top scorer?', 'Who has the most wickets?', 'What does the batting side need?', 'Summarise the match so far.'],
  completed: ['Who won the match?', 'Who was the top scorer?', 'Who took the most wickets?', 'How many boundaries were hit?', 'Summarise the match.'],
}

/** Bold and bullets only. Everything is rendered as text, never as HTML. */
function Answer({ text }) {
  return text.split('\n').filter((l) => l.trim()).map((line, i) => {
    const bullet = /^\s*[-*•]\s+/.test(line)
    const parts = line.replace(/^\s*[-*•]\s+/, '').split(/(\*\*[^*]+\*\*)/g)
    return (
      <p key={i} className={cx('mt-1 first:mt-0', bullet && 'relative pl-4 before:absolute before:top-[.65em] before:left-0.5 before:size-1.5 before:rounded-full before:bg-gold')}>
        {parts.map((p, j) => (p.startsWith('**') && p.endsWith('**') ? <strong key={j} className="font-semibold">{p.slice(2, -2)}</strong> : p))}
      </p>
    )
  })
}

const storeKey = (id, user) => `boundaryverse_ask_${user || 'guest'}_${id}`
function readHistory(id, user) {
  try {
    return JSON.parse(sessionStorage.getItem(storeKey(id, user))) || []
  } catch {
    return []
  }
}

/** Moves while the browser is listening. The words beside it carry the meaning. */
function ListeningBars() {
  return (
    <span aria-hidden className="flex h-6 items-center gap-1">
      {[0.5, 0.85, 1, 0.7, 0.45].map((h, i) => (
        <span key={i} className="listening w-1 rounded-full bg-gold" style={{ height: `${h * 100}%`, animationDelay: `${i * -0.17}s` }} />
      ))}
    </span>
  )
}

export function AskMatchPage() {
  usePage('ask', 'Ask the Match')
  useMatchParam()
  const { user } = useAuth()
  const { detail, offline } = useMatch()
  const matchId = detail?.id
  const [log, setLog] = useState({ key: null, items: [] })
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const list = useRef(null)
  const input = useRef(null)
  const voice = useDictation(setQuestion)
  const reader = useReader()
  const recording = voice.state !== 'idle'
  const key = matchId ? storeKey(matchId, user?.username) : null
  const currentKey = useRef(key)
  currentKey.current = key

  useEffect(() => {
    if (key) setLog({ key, items: readHistory(matchId, user?.username) })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!log.key) return
    try {
      sessionStorage.setItem(log.key, JSON.stringify(log.items.slice(-40)))
    } catch {
      /* private mode: history lasts until the page closes */
    }
  }, [log])
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [log, asking])
  useEffect(() => world.set({ thinking: asking }), [asking])
  useEffect(() => () => world.set({ thinking: false }), [])
  // Speech goes into the box to be checked, so put the cursor there when it ends
  const heard = voice.message?.ok
  useEffect(() => {
    if (heard) input.current?.focus()
  }, [heard])

  const ask = async (raw) => {
    const q = raw.trim()
    if (!q || asking || !user || !matchId || offline) return
    voice.cancel()
    voice.clearMessage()
    reader.silence()
    const at = key
    // An answer that arrives after switching match belongs to the old conversation
    const push = (item) => currentKey.current === at && setLog((l) => ({ ...l, items: [...l.items, { ...item, at: new Date().toISOString() }] }))
    setQuestion('')
    setAsking(true)
    push({ role: 'you', text: q })
    try {
      const r = await api.ask(matchId, q)
      if (currentKey.current === at) reader.read(r.answer)
      push({ role: 'ai', text: r.answer, source: !r.ai_configured ? 'scoreboard' : r.grounded ? 'ai' : 'scoreboard' })
    } catch (e) {
      push({ role: 'ai', text: e.message, retry: q })
    } finally {
      setAsking(false)
    }
  }

  const listen = () => {
    if (recording) return voice.stop()
    reader.silence() // or the microphone hears the last answer
    voice.start(question)
  }

  const suggestions = useMemo(() => SUGGEST[detail?.status] || SUGGEST.live, [detail?.status])
  const chips = (
    <div className="flex flex-wrap gap-2">
      {suggestions.map((s) => (
        <Button key={s} size="sm" className="whitespace-normal text-left" disabled={!user || asking || !matchId || offline} onClick={() => ask(s)}>{s}</Button>
      ))}
    </div>
  )

  return (
    <PageFrame title="Ask the Match" lead="Answers come only from this match's ball-by-ball record." actions={<MatchSelector />}>
      <section className="panel flex h-[62svh] min-h-80 flex-col overflow-hidden" aria-label="Conversation">
        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-1.5 text-[15px] text-muted">
          <span>{detail?.ai_configured === false ? 'AI is off. Answers are read straight from the scoreboard.' : detail && `${detail.team_a} v ${detail.team_b}`}</span>
          <span className="flex shrink-0 items-center">
            {canRead && (
              <Button kind="bare" size="sm" aria-pressed={reader.on} aria-label="Read answers aloud" title={reader.on ? 'Mute answers' : 'Read answers aloud'} onClick={reader.toggle} className={reader.on ? '!text-gold' : ''}>
                {reader.on ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
                {reader.on ? 'Sound on' : 'Muted'}
              </Button>
            )}
            {log.items.length > 0 && (
              <Button kind="bare" size="sm" onClick={() => (reader.silence(), setLog((l) => ({ ...l, items: [] })))}>
                <Trash2 className="size-4" aria-hidden /> Clear
              </Button>
            )}
          </span>
        </div>
        <div ref={list} role="log" aria-label="Questions and answers" tabIndex={0} className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          {log.items.length === 0 && !asking && (
            <>
              <p className="mb-3 font-display text-2xl font-semibold">What do you want to know?</p>
              {chips}
            </>
          )}
          {log.items.map((m, i) => (
            <article key={i} className={cx('flex', m.role === 'you' && 'justify-end')}>
              <div className={cx('max-w-[88%] rounded-lg px-3.5 py-2.5', m.role === 'you' ? 'bg-gold/18' : m.retry ? 'border border-wicket/50' : 'bg-raise')}>
                <Answer text={m.text} />
                <p className="mt-1.5 flex items-center gap-3 text-sm text-muted">
                  <span>{m.role === 'you' ? 'You' : m.retry ? 'Not answered' : m.source === 'ai' ? 'AI, from match data' : 'From the scoreboard'}, {formatTime(m.at)}</span>
                  {m.retry && (
                    <button type="button" disabled={asking || offline} onClick={() => ask(m.retry)} className="inline-flex items-center gap-1 font-semibold text-gold">
                      <RotateCcw className="size-3.5" aria-hidden /> Retry
                    </button>
                  )}
                </p>
              </div>
            </article>
          ))}
          {asking && (
            <p role="status" className="inline-flex items-center gap-1.5 rounded-lg bg-raise px-3.5 py-3">
              <span className="sr-only">Reading the scorebook</span>
              {[0, 1, 2].map((i) => <span key={i} aria-hidden className="blink size-2 rounded-full bg-gold" style={{ animationDelay: `${i * 0.22}s` }} />)}
            </p>
          )}
          {log.items.length > 0 && !asking && user && <div className="pt-1">{chips}</div>}
        </div>
        <div className="border-t border-line p-3">
          {offline ? (
            <OfflineNote>Questions need a connection. You can still read earlier answers here.</OfflineNote>
          ) : !user ? (
            <SignInPrompt>Sign in to ask about this match, by typing or by voice.</SignInPrompt>
          ) : (
            <form onSubmit={(e) => (e.preventDefault(), ask(question))}>
              {recording && (
                <div className="mb-2.5 flex items-center gap-3 rounded-lg bg-gold/12 px-3 py-2">
                  <ListeningBars />
                  <p className="text-[15px] font-medium">{voice.state === 'starting' ? 'Allow the microphone if your browser asks.' : 'Listening. Ask your question.'}</p>
                </div>
              )}
              <div className="flex gap-2">
                <label htmlFor="q" className="sr-only">Question</label>
                <input ref={input} id="q" value={question} readOnly={recording} onChange={(e) => (setQuestion(e.target.value), voice.clearMessage())} maxLength={300} autoComplete="off" placeholder={recording ? 'Your words appear here' : 'Ask about this match'} aria-describedby="voice-status" className="field" />
                {canDictate && (
                  <Button onClick={listen} disabled={asking} aria-pressed={recording} aria-label={recording ? 'Stop listening' : 'Ask by voice'} title={recording ? 'Stop listening' : 'Ask by voice'} className={cx('!px-3', recording && '!border-gold text-gold')}>
                    {recording ? <Square className="size-5 fill-current" aria-hidden /> : <Mic className="size-5" aria-hidden />}
                  </Button>
                )}
                <Button type="submit" kind="gold" disabled={!question.trim() || asking || recording || !matchId}>
                  <Send className="size-4" aria-hidden /> Ask
                </Button>
              </div>
              <p id="voice-status" role="status" className={cx('mt-2 text-sm', voice.message && !voice.message.ok ? 'text-wicket' : 'text-muted')}>
                {voice.message
                  ? voice.message.text
                  : recording
                    ? 'You can edit the text before you send it.'
                    : canDictate
                      ? 'Type, or press the microphone and speak. Your browser may use its own online service to turn speech into text.'
                      : 'This browser cannot turn speech into text, so voice questions are off. Typing works as usual.'}
              </p>
            </form>
          )}
        </div>
      </section>
    </PageFrame>
  )
}
