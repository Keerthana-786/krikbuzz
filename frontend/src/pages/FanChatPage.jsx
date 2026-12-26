import { useEffect, useRef, useState } from 'react'
import { Send, ShieldCheck } from 'lucide-react'
import { api, formatTime, getToken } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useMatch, useMatchEvent } from '../context/MatchContext'
import { Button, ConnectionPill, EmptyState, ErrorBanner, LoadingState, MatchSelector, PageFrame, SignInPrompt, cx, useMatchParam, usePage, OfflineNote } from '../components/UI'
import { world } from '../world/worldStore'

const LIMIT = 300
const WINDOW = { max: 5, ms: 10000 } // mirrors the server's limit, which is the one that is enforced

const hue = (name) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)

export function FanChatPage() {
  usePage('chat', 'Fan chat')
  useMatchParam()
  const { user } = useAuth()
  const { detail, send, status, offline } = useMatch()
  const [messages, setMessages] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [pending, setPending] = useState(null)
  const [notice, setNotice] = useState(null)
  const [recent, setRecent] = useState([]) // send times inside the rate window
  const list = useRef(null)
  const pinned = useRef(true) // only follow new messages when the reader is at the bottom
  const matchId = detail?.id

  const add = (m) => setMessages((prev) => ((prev || []).some((x) => x.id === m.id) ? prev : [...(prev || []), m]))
  const load = () =>
    api.chatHistory(matchId).then(
      (rows) => (setMessages(rows), setError('')),
      (e) => setError(e.message)
    )
  useEffect(() => {
    if (!matchId) return
    setMessages(null)
    setNotice(null)
    pinned.current = true
    load()
  }, [matchId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Chat is not replayed by the socket, so fetch what was missed after a reconnection
  const was = useRef(status)
  useEffect(() => {
    if (['reconnecting', 'offline'].includes(was.current) && status === 'live' && matchId) load()
    was.current = status
  }, [status]) // eslint-disable-line react-hooks/exhaustive-deps

  const accepted = (m) => {
    setPending(null)
    setText('')
    setNotice({ ok: true, text: m.moderated_by === 'ai' ? 'Approved by AI moderation.' : 'Approved by the word filter. AI moderation is unavailable right now.' })
  }
  const refused = (detailText) => {
    setPending(null) // the draft stays in the box to edit
    setNotice({ ok: false, text: detailText || 'Message could not be sent.' })
  }
  useMatchEvent((e) => {
    if (e.type === 'chat') {
      add(e.message)
      if (e.message.username === user?.username && pending) accepted(e.message)
    } else if (e.type === 'chat_error') refused(e.detail)
  })

  useEffect(() => world.set({ fans: (messages || []).slice(-5) }), [messages])
  useEffect(() => () => world.set({ fans: [] }), [])
  useEffect(() => {
    if (pinned.current && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [messages, pending])
  useEffect(() => {
    if (!recent.length) return
    const t = setTimeout(() => setRecent((r) => r.filter((x) => Date.now() - x < WINDOW.ms)), recent[0] + WINDOW.ms - Date.now() + 30)
    return () => clearTimeout(t)
  }, [recent])
  // A moderation reply can be lost with the connection
  useEffect(() => {
    if (!pending) return
    const t = setTimeout(() => refused('No reply from the server. Try sending again.'), 20000)
    return () => clearTimeout(t)
  }, [pending])

  const submit = async (e) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || pending || !matchId) return
    pinned.current = true
    setNotice(null)
    setPending(body)
    setRecent((r) => [...r, Date.now()])
    if (send({ type: 'chat', token: getToken(), text: body })) return
    try {
      const m = await api.sendChat(matchId, body)
      add(m)
      accepted(m)
    } catch (err) {
      refused(err.message)
    }
  }
  const left = Math.max(0, WINDOW.max - recent.length)

  return (
    <PageFrame title="Fan chat" lead="Your message goes up on a placard in the stand." actions={<><MatchSelector /><ConnectionPill /></>}>
      {error && !offline && <ErrorBanner message={error} onRetry={load} />}
      <section className="panel flex h-[62svh] min-h-80 flex-col overflow-hidden" aria-label="Chat">
        <p className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[15px] text-muted">
          <ShieldCheck className="size-4 text-turf" aria-hidden />
          {detail?.ai_configured === false ? 'Messages are checked by a word filter. AI moderation is off.' : 'Every message is checked by AI before it appears.'}
        </p>
        <div
          ref={list}
          tabIndex={0}
          role="log"
          aria-label="Messages"
          onScroll={(e) => (pinned.current = e.target.scrollHeight - e.target.scrollTop - e.target.clientHeight < 60)}
          className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4"
        >
          {!messages && !error && !offline && <LoadingState label="Finding your seat" />}
          {!messages && offline && <EmptyState title="The stands are out of reach" description="Messages load when you are back online." />}
          {messages?.length === 0 && !pending && <EmptyState title="Quiet in the stands" description="Say something about the match." />}
          {messages?.map((m) => {
            const mine = m.username === user?.username
            return (
              <article key={m.id} className={cx('flex gap-2.5', mine && 'flex-row-reverse')}>
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full font-display text-lg font-bold text-white" style={{ background: `hsl(${hue(m.username)} 38% 34%)` }}>
                  {m.username[0]?.toUpperCase()}
                </span>
                <div className={cx('min-w-0 max-w-[80%] rounded-lg px-3 py-2', mine ? 'bg-gold/18' : 'bg-raise')}>
                  <p className="text-sm text-muted">
                    <b className="font-semibold text-ink">{mine ? 'You' : m.username}</b> <time dateTime={m.created_at}>{formatTime(m.created_at)}</time>
                  </p>
                  <p className="break-words">{m.text}</p>
                </div>
              </article>
            )
          })}
          {pending && (
            <article className="flex flex-row-reverse">
              <div className="max-w-[80%] rounded-lg border border-dashed border-line px-3 py-2 text-muted">
                <p className="text-sm">Checking your message</p>
                <p className="break-words">{pending}</p>
              </div>
            </article>
          )}
        </div>
        <div className="border-t border-line p-3">
          {offline ? (
            <OfflineNote>Chat needs a connection. Your draft stays here until you are back online.</OfflineNote>
          ) : !user ? (
            <SignInPrompt>Sign in to join the chat.</SignInPrompt>
          ) : (
            <form onSubmit={submit}>
              <div className="flex gap-2">
                <label htmlFor="msg" className="sr-only">Message</label>
                <input id="msg" value={text} onChange={(e) => setText(e.target.value)} maxLength={LIMIT} autoComplete="off" placeholder="Message the stand" className="field" />
                <Button type="submit" kind="gold" disabled={!text.trim() || Boolean(pending) || !left || !matchId}>
                  <Send className="size-4" aria-hidden /> Send
                </Button>
              </div>
              <div className="mt-2 flex justify-between gap-3 text-sm text-muted">
                <p role="status" className={cx(notice && (notice.ok ? 'text-turf' : 'text-wicket'))}>
                  {notice?.text || `${left} of ${WINDOW.max} messages left in this 10 seconds`}
                </p>
                <span className="num shrink-0 text-base">{text.length}/{LIMIT}</span>
              </div>
            </form>
          )}
        </div>
      </section>
    </PageFrame>
  )
}
