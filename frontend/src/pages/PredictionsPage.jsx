import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Lock } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useMatch, useMatchEvent } from '../context/MatchContext'
import { Button, DataTable, ErrorBanner, LoadingState, MatchSelector, PageFrame, Section, SignInPrompt, cx, useMatchParam, usePage, OfflineNote } from '../components/UI'
import { world } from '../world/worldStore'

const CHOICES = [
  ['0-5', '0 to 5', 'A tight over'],
  ['6-10', '6 to 10', 'Strike rotated'],
  ['11+', '11 or more', 'Boundaries flowing'],
]

export function PredictionsPage() {
  usePage('predictions', 'Predictions')
  useMatchParam()
  const { user } = useAuth()
  const { detail, balls, loading, error: matchError, reload, offline } = useMatch()
  const [mine, setMine] = useState([])
  const [picked, setPicked] = useState(null) // over chosen by hand; otherwise follow the next open one
  const [choice, setChoice] = useState('6-10')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const matchId = detail?.id

  const refresh = useCallback(async () => {
    if (!user || !matchId) return setMine([])
    try {
      setMine(await api.myPredictions(matchId))
    } catch (e) {
      if (navigator.onLine) setFeedback({ ok: false, text: e.message })
    }
  }, [user, matchId, offline]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void refresh(), [refresh])
  useEffect(() => {
    setPicked(null)
    setFeedback(null)
  }, [matchId, detail?.current_innings, offline])
  useMatchEvent((e) => {
    if (e.type === 'over_complete' || e.type === 'innings_transition') refresh()
  })

  const limit = detail?.overs_limit || 20
  const innings = detail?.current_innings || 1
  const started = balls.reduce((max, b) => (b.innings_number === innings ? Math.max(max, b.over) : max), 0)
  const done = detail?.status === 'completed'
  const isLocked = (o) => done || o <= started
  const existing = (o) => mine.find((p) => p.innings === innings && p.over === o)
  const nextOpen = Array.from({ length: limit }, (_, i) => i + 1).find((o) => !isLocked(o) && !existing(o))
  const over = picked ?? nextOpen ?? Math.min(started + 1, limit)
  const locked = isLocked(over)
  const placed = existing(over)
  const fixed = locked || Boolean(placed) || offline
  const shown = placed ? placed.choice : choice

  // The three plinths in the stadium are the same control as the buttons below
  useEffect(() => {
    world.set({ pods: { choice: shown, disabled: fixed, onSelect: setChoice } })
  }, [shown, fixed])
  useEffect(() => () => world.set({ pods: null }), [])

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setFeedback(null)
    try {
      await api.predict(matchId, { over, choice, innings })
      setFeedback({ ok: true, text: `Locked in: ${choice} runs in over ${over}.` })
      setPicked(null)
    } catch (err) {
      setFeedback({ ok: false, text: err.message })
    } finally {
      await refresh()
      setBusy(false)
    }
  }

  const points = mine.reduce((n, p) => n + (p.points || 0), 0)
  const exact = mine.filter((p) => p.points === 10).length

  return (
    <PageFrame title="Predictions" lead="Call the runs in an over before its first ball. The right range scores 10 points, the range next to it scores 3." actions={<MatchSelector />}>
      {matchError && !detail && <ErrorBanner message={matchError} onRetry={reload} />}
      {loading && !detail && <div className="panel"><LoadingState label="Opening the prediction book" /></div>}
      {detail && (
        <form onSubmit={submit}>
          <Section
            title={`${detail.batting_team}, innings ${innings}`}
            aside={<span className="text-[15px] text-muted">{done ? 'Match finished, all overs locked' : offline ? 'Saved score' : started ? `Over ${started} in play` : 'Over 1 is open'}</span>}
          >
            <fieldset>
              <legend className="mb-2 font-medium">Over</legend>
              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                {Array.from({ length: limit }, (_, i) => i + 1).map((o) => {
                  const p = existing(o)
                  const state = p ? (p.points != null ? `scored ${p.points} points` : `you picked ${p.choice}`) : isLocked(o) ? 'locked' : 'open'
                  return (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={over === o}
                      aria-label={`Over ${o}, ${state}`}
                      onClick={() => setPicked(o)}
                      className={cx(
                        'flex h-13 flex-col items-center justify-center rounded-md border transition-colors',
                        over === o ? 'border-gold bg-gold/15' : 'border-line bg-night/60 hover:border-ink/40',
                        isLocked(o) && !p && 'text-muted'
                      )}
                    >
                      <span className="num text-xl leading-none font-semibold">{o}</span>
                      <span className="mt-1 text-[13px] leading-none" aria-hidden>
                        {p ? p.points != null ? <b className="font-semibold text-gold">{p.points} pts</b> : <span className="text-gold">{p.choice}</span> : isLocked(o) ? <Lock className="size-3" /> : <span className="text-turf">open</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <fieldset disabled={fixed} className="mt-5">
              <legend className="mb-2 font-medium">Runs in over {over}</legend>
              <div className="grid grid-cols-3 gap-2">
                {CHOICES.map(([value, label, hint]) => (
                  <label
                    key={value}
                    data-solid
                    className={cx(
                      'relative rounded-lg border px-2 py-3 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-gold',
                      shown === value ? 'border-gold bg-gold/15' : 'border-line bg-night/60',
                      fixed ? 'opacity-70' : 'cursor-pointer hover:border-ink/40'
                    )}
                  >
                    <input type="radio" name="bucket" value={value} checked={shown === value} onChange={() => setChoice(value)} className="absolute inset-0 size-full cursor-[inherit] opacity-0" />
                    <span className="block font-display text-2xl leading-none font-bold sm:text-3xl">{label}</span>
                    <span className="mt-1 block text-sm text-muted">{hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p role="status" className={cx('min-w-0 flex-1 text-[15px]', feedback && !feedback.ok ? 'text-wicket' : 'text-muted')}>
                {feedback ? feedback.text : placed ? `You picked ${placed.choice} for this over. Picks cannot be changed.` : locked ? 'This over is locked.' : 'Locks when the first ball of the over is bowled.'}
              </p>
              {user && !offline && (
                <Button type="submit" kind="gold" disabled={fixed || busy}>
                  {placed ? <Check className="size-4" aria-hidden /> : locked ? <Lock className="size-4" aria-hidden /> : null}
                  {busy ? 'Locking in' : placed ? 'Locked in' : locked ? 'Over locked' : 'Lock in prediction'}
                </Button>
              )}
            </div>
            {offline && <div className="mt-4 border-t border-line pt-4"><OfflineNote>Predictions need a connection. They open again when you are back online.</OfflineNote></div>}
            {!user && !offline && <div className="mt-4 border-t border-line pt-4"><SignInPrompt>Sign in to lock in a prediction.</SignInPrompt></div>}
          </Section>
        </form>
      )}
      {user && detail && (
        <Section flush title="Your predictions" aside={<span className="text-[15px] text-muted"><b className="num text-xl text-gold">{points}</b> points, {exact} correct</span>}>
          <DataTable
            caption="Your predictions for this match"
            empty="Nothing predicted for this match yet."
            head={['Over', 'Pick', 'Actual', 'Points']}
            rows={[...mine].reverse().map((p) => ({
              key: p.id,
              cells: [
                `Innings ${p.innings}, over ${p.over}`,
                p.choice,
                p.actual_runs != null ? p.actual_runs : p.status === 'not_bowled' ? 'Not bowled' : 'Waiting',
                p.points != null ? p.points : '-',
              ],
            }))}
          />
          <p className="border-t border-line px-4 py-3">
            <Link to={`/leaderboard?matchId=${detail.slug}`} className="font-medium text-gold hover:underline">See the leaderboard</Link>
          </p>
        </Section>
      )}
    </PageFrame>
  )
}
