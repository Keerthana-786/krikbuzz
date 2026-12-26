import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Lock, Target, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { ErrorBanner, LoadingState, MatchSelector } from '../components/UI'
import { PredictionArena3D } from '../components/3d/Interactive3DWidgets'

const CHOICES = [
  { value: '0-5', label: '0–5 Runs', desc: 'Tight over, dot balls or a wicket', accent: 'from-sky-500/20 to-slate-900 border-sky-500/40' },
  { value: '6-10', label: '6–10 Runs', desc: 'Balanced over with rotated strike', accent: 'from-emerald-500/20 to-slate-900 border-emerald-500/40' },
  { value: '11+', label: '11+ Runs', desc: 'Big over with boundaries or sixes', accent: 'from-amber-500/20 to-slate-900 border-amber-500/40' },
]

export function PredictionsPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()

  const [matches, setMatches] = useState([])
  const [matchId, setMatchId] = useState(Number(params.get('matchId')) || 1)
  const [detail, setDetail] = useState(null)
  const [myPreds, setMyPreds] = useState([])
  const [selectedOver, setSelectedOver] = useState(1)
  const [selectedChoice, setSelectedChoice] = useState('6-10')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const list = await api.matches()
      setMatches(list)
      const activeId = list.some((m) => m.id === matchId) ? matchId : list[0]?.id || 1
      const d = await api.match(activeId)
      setDetail(d)
      if (user) {
        const preds = await api.myPredictions(activeId)
        setMyPreds(preds)
      } else {
        setMyPreds([])
      }
      const nextOver = Math.min((d.score.legal_balls >= 0 ? Math.floor(d.score.legal_balls / 6) + 2 : 1), d.overs_limit || 20)
      setSelectedOver((prev) => {
        const startedOver = d.total_balls > 0 ? Math.floor(d.score.legal_balls / 6) + 1 : 0
        return prev <= startedOver ? Math.min(nextOver, d.overs_limit || 20) : prev
      })
    } catch (e) {
      setError(e.message || 'Failed to load predictions')
    } finally {
      setLoading(false)
    }
  }, [matchId, user])

  useEffect(() => {
    load()
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  }, [load])

  const handleMatchChange = (id) => {
    setMatchId(id)
    setParams({ matchId: String(id) })
    setSelectedOver(1)
    setFeedback(null)
  }

  const currentInn = detail?.current_innings || 1
  const currentInnBalls = detail?.recent_balls?.filter((b) => b.innings_number === currentInn) || []
  const maxStartedOver = Math.max(
    0,
    ...(detail?.innings?.find((i) => i.number === currentInn)?.overs_breakdown?.map((o) => o.over) || []),
    ...currentInnBalls.map((b) => b.over)
  )
  const oversLimit = detail?.overs_limit || 20
  const isOverLocked = (ov) => detail?.status === 'completed' || ov <= maxStartedOver
  const existingForOver = (ov) => myPreds.find((p) => p.innings === currentInn && p.over === ov)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!user) return
    setSubmitting(true)
    setFeedback(null)
    try {
      await api.predict(matchId, { over: selectedOver, choice: selectedChoice, innings: currentInn })
      setFeedback({ type: 'success', message: `Locked in "${selectedChoice}" for Innings ${currentInn}, Over ${selectedOver}!` })
      await load()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <LoadingState label="Entering 3D Prediction Arena..." />

  const totalPoints = myPreds.reduce((sum, p) => sum + (p.points || 0), 0)
  const exactCount = myPreds.filter((p) => p.points === 10).length
  const locked = isOverLocked(selectedOver)
  const already = existingForOver(selectedOver)

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl flex items-center gap-2.5">
            <Target className="h-7 w-7 text-emerald-400" />
            3D Over Predictions
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Click a floating 3D prediction pod before the over starts to lock your call.
          </p>
        </div>
        <MatchSelector matches={matches} selectedId={matchId} onChange={handleMatchChange} />
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* Interactive 3D Prediction Pods */}
      <PredictionArena3D
        selectedChoice={selectedChoice}
        onSelect={setSelectedChoice}
        disabled={locked || Boolean(already)}
      />

      {/* Scoring Rules & Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Exact Match</div>
          <div className="mt-1 font-display text-2xl font-bold text-white">+10 Points</div>
          <div className="text-xs text-slate-300">Actual runs fall in your exact bucket.</div>
        </div>
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Next Closest</div>
          <div className="mt-1 font-display text-2xl font-bold text-white">+3 Points</div>
          <div className="text-xs text-slate-300">One category adjacent to actual runs.</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-[#0d1526] p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Your Match Score</div>
          <div className="mt-1 font-display text-2xl font-bold text-emerald-400 tabular-nums">
            {totalPoints} pts
          </div>
          <div className="text-xs text-slate-400">{exactCount} exact hit{exactCount !== 1 ? 's' : ''}</div>
        </div>
      </div>

      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-5">
          <div>
            <h3 className="font-display text-base font-bold text-white">Sign in to lock in predictions</h3>
            <p className="text-sm text-slate-300">Track earned points and compete on the 3D match leaderboard.</p>
          </div>
          <Link
            to="/auth"
            state={{ from: `/predictions?matchId=${matchId}` }}
            className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
          >
            Sign In / Join
          </Link>
        </div>
      )}

      {/* Prediction Form */}
      <form onSubmit={handleSubmit} className="rounded-3xl border border-slate-800 bg-[#0d1526]/90 p-6 space-y-6 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Innings {currentInn} · Select Over
            </h2>
            <p className="text-xs text-slate-400">
              {detail?.status === 'completed'
                ? 'This match is completed. All overs are locked.'
                : maxStartedOver > 0
                ? `Overs 1–${maxStartedOver} are locked. Pick Over ${Math.min(maxStartedOver + 1, oversLimit)} or later.`
                : 'No overs started yet — Over 1 is open for predictions!'}
            </p>
          </div>
          <span className="rounded-lg bg-slate-800 px-3 py-1 font-mono text-xs text-slate-300">
            Selected: Over {selectedOver} · {selectedChoice}
          </span>
        </div>

        {/* Over Grid */}
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
          {Array.from({ length: oversLimit }, (_, i) => i + 1).map((ov) => {
            const ovLocked = isOverLocked(ov)
            const ovPred = existingForOver(ov)
            const isSel = selectedOver === ov
            return (
              <button
                key={ov}
                type="button"
                onClick={() => setSelectedOver(ov)}
                className={`flex flex-col items-center justify-center rounded-xl border py-2 text-xs font-mono font-bold transition ${
                  isSel
                    ? 'border-emerald-400 bg-emerald-500/20 text-white ring-2 ring-emerald-500/30'
                    : ovPred?.points !== null && ovPred?.points !== undefined
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : ovPred
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                    : ovLocked
                    ? 'border-slate-800 bg-slate-900/70 text-slate-600'
                    : 'border-slate-700/80 bg-slate-900/50 text-slate-200 hover:border-emerald-500/40'
                }`}
              >
                <span>{ov}</span>
                {ovPred ? (
                  <span className="text-[9px] font-normal">
                    {ovPred.points !== null ? `+${ovPred.points}` : 'SET'}
                  </span>
                ) : ovLocked ? (
                  <Lock className="h-2.5 w-2.5 mt-0.5" />
                ) : (
                  <span className="text-[9px] font-normal text-emerald-400">open</span>
                )}
              </button>
            )
          })}
        </div>

        {/* Accessible Category Cards (synced with 3D Pods) */}
        <div className="grid gap-4 md:grid-cols-3">
          {CHOICES.map((c) => {
            const active = selectedChoice === c.value
            return (
              <button
                key={c.value}
                type="button"
                onClick={() => setSelectedChoice(c.value)}
                className={`rounded-2xl border bg-gradient-to-br p-5 text-left transition ${c.accent} ${
                  active ? 'ring-2 ring-emerald-400 scale-[1.01]' : 'opacity-80 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-2xl font-bold text-white">{c.label}</span>
                  {active && <CheckCircle2 className="h-5 w-5 text-emerald-400" />}
                </div>
                <p className="mt-1.5 text-xs text-slate-300">{c.desc}</p>
              </button>
            )
          })}
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              feedback.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-400">
            {already ? (
              <span className="text-amber-300">
                You already predicted <strong>{already.choice}</strong> for Over {selectedOver}. Cannot edit once submitted.
              </span>
            ) : locked ? (
              <span className="flex items-center gap-1.5 text-rose-300">
                <Lock className="h-3.5 w-3.5" /> Over {selectedOver} is locked.
              </span>
            ) : (
              <span>Predictions lock automatically the moment the over begins.</span>
            )}
          </div>
          <button
            type="submit"
            disabled={!user || locked || Boolean(already) || submitting}
            className="rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting ? 'Submitting...' : already ? 'Already Submitted' : locked ? 'Over Locked' : `Lock "${selectedChoice}"`}
          </button>
        </div>
      </form>

      {/* My Predictions History */}
      {user && (
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1526]">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              My Predictions & Results
            </h2>
            <Link to={`/leaderboard?matchId=${matchId}`} className="text-xs font-semibold text-emerald-400 hover:underline">
              View 3D Leaderboard →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800/80 bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3">Innings / Over</th>
                  <th className="px-4 py-3">Your Pick</th>
                  <th className="px-4 py-3">Actual</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {myPreds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                      You have not placed any predictions for this match yet.
                    </td>
                  </tr>
                ) : (
                  myPreds.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono font-semibold text-white">
                        Inn {p.innings} · Over {p.over}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono font-bold text-slate-200">
                          {p.choice}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {p.actual_runs !== null ? `${p.actual_runs} runs (${p.actual_bucket})` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {p.status === 'scored' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" /> SCORED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                            <Clock className="h-3 w-3" /> PENDING
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-sm font-bold tabular-nums">
                        {p.points === null ? (
                          <span className="text-slate-500">—</span>
                        ) : p.points === 10 ? (
                          <span className="text-emerald-400">+10</span>
                        ) : p.points === 3 ? (
                          <span className="text-amber-300">+3</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
