import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Award, Medal, Target, Trophy } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { EmptyState, ErrorBanner, LoadingState, MatchSelector } from '../components/UI'
import { AmbientCricketBg } from '../components/3d/AmbientCricketBg'
import { LeaderboardPodium3D } from '../components/3d/Interactive3DWidgets'

export function LeaderboardPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const [matches, setMatches] = useState([])
  const [matchId, setMatchId] = useState(Number(params.get('matchId')) || 1)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const list = await api.matches()
      setMatches(list)
      const activeId = list.some((m) => m.id === matchId) ? matchId : list[0]?.id || 1
      const lb = await api.leaderboard(activeId)
      setRows(lb)
    } catch (e) {
      setError(e.message || 'Failed to load leaderboard')
    } finally {
      setLoading(false)
    }
  }, [matchId])

  useEffect(() => {
    load()
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [load])

  const handleMatchChange = (id) => {
    setMatchId(id)
    setParams({ matchId: String(id) })
  }

  if (loading) return <LoadingState label="Loading 3D Championship Podium..." />

  const topThree = rows.slice(0, 3)

  return (
    <div className="relative space-y-6 pb-12">
      <AmbientCricketBg accent="#fbbf24" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl flex items-center gap-2.5">
            <Award className="h-7 w-7 text-emerald-400" />
            3D Match Leaderboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Interactive Gold / Silver / Bronze 3D podium updated live after every completed over.
          </p>
        </div>
        <MatchSelector matches={matches} selectedId={matchId} onChange={handleMatchChange} />
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {rows.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No predictions scored yet"
          description="Be the first fan to predict upcoming overs and claim the #1 spot on the 3D podium!"
          action={
            <Link
              to={`/predictions?matchId=${matchId}`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Target className="h-4 w-4" />
              Make a Prediction
            </Link>
          }
        />
      ) : (
        <>
          {/* Interactive 3D Podium */}
          <LeaderboardPodium3D topThree={topThree} />

          {/* Top 3 Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            {topThree.map((r) => {
              const badge =
                r.rank === 1
                  ? 'border-amber-400/50 bg-gradient-to-br from-amber-500/15 to-[#0d1526]'
                  : r.rank === 2
                  ? 'border-slate-400/40 bg-gradient-to-br from-slate-500/15 to-[#0d1526]'
                  : 'border-orange-500/40 bg-gradient-to-br from-orange-500/15 to-[#0d1526]'
              return (
                <motion.div
                  key={r.username}
                  layout
                  className={`rounded-2xl border p-5 ${badge}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-300">
                      <Medal className="h-4 w-4 text-amber-400" />
                      Rank #{r.rank}
                    </span>
                    <span className="text-xs text-slate-400">{r.correct} exact</span>
                  </div>
                  <div className="mt-3 font-display text-xl font-bold text-white truncate">
                    {r.username}
                    {user?.username === r.username && (
                      <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        YOU
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-3xl font-bold text-emerald-400 tabular-nums">
                    {r.points} <span className="text-xs font-normal text-slate-400">pts</span>
                  </div>
                </motion.div>
              )
            })}
          </div>

          {/* Full Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1526]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5">Rank</th>
                    <th className="px-5 py-3.5">Player</th>
                    <th className="px-5 py-3.5 text-right">Correct (10pt)</th>
                    <th className="px-5 py-3.5 text-right">Total Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rows.map((r) => {
                    const isMe = user?.username === r.username
                    return (
                      <tr
                        key={r.username}
                        className={`transition ${
                          isMe ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-5 py-3.5 font-mono font-bold text-slate-300">#{r.rank}</td>
                        <td className="px-5 py-3.5 font-semibold text-white">
                          {r.username}
                          {isMe && (
                            <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              YOU
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-slate-300 tabular-nums">
                          {r.correct}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-base font-bold text-emerald-400 tabular-nums">
                          {r.points}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
