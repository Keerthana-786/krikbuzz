import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BarChart3, Flame, TrendingUp } from 'lucide-react'
import { api } from '../lib/api'
import { EmptyState, ErrorBanner, LoadingState, MatchSelector } from '../components/UI'
import { AnalyticsBars3D } from '../components/3d/Interactive3DWidgets'

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams()
  const [matches, setMatches] = useState([])
  const [matchId, setMatchId] = useState(Number(params.get('matchId')) || 4)
  const [detail, setDetail] = useState(null)
  const [activeInn, setActiveInn] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const list = await api.matches()
      setMatches(list)
      const activeId = list.some((m) => m.id === matchId) ? matchId : list[0]?.id || 1
      const d = await api.match(activeId)
      setDetail(d)
      setActiveInn((prev) => (prev > (d.innings?.length || 1) ? 1 : prev))
    } catch (e) {
      setError(e.message || 'Failed to load analytics')
    } finally {
      setLoading(false)
    }
  }, [matchId])

  useEffect(() => {
    load()
    const t = setInterval(load, 6000)
    return () => clearInterval(t)
  }, [load])

  const handleMatchChange = (id) => {
    setMatchId(id)
    setParams({ matchId: String(id) })
    setActiveInn(1)
  }

  if (loading) return <LoadingState label="Loading 3D Cricket Analytics..." />

  const innObj = detail?.innings?.find((i) => i.number === activeInn) || detail?.innings?.[0]
  const overs = innObj?.overs_breakdown || []

  // Cumulative progression
  let cum = 0
  const progression = overs.map((ov) => {
    cum += ov.runs
    return { ...ov, cumulative: cum, rr: ov.over > 0 ? +(cum / ov.over).toFixed(2) : 0 }
  })

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl flex items-center gap-2.5">
            <BarChart3 className="h-7 w-7 text-emerald-400" />
            3D Match Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Drag to rotate 3D over-by-over scoring bars, run-rate progression, and player impact.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <MatchSelector matches={matches} selectedId={matchId} onChange={handleMatchChange} />
          {detail?.innings?.length > 1 && (
            <div className="inline-flex rounded-xl border border-slate-800 bg-[#0d1526] p-1">
              {detail.innings.map((inn) => (
                <button
                  key={inn.number}
                  onClick={() => setActiveInn(inn.number)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeInn === inn.number ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Inn {inn.number}: {inn.batting_team_short}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {overs.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No analytics data yet"
          description="Select a live or completed match (such as Match 4) or start the simulator to visualize 3D analytics."
        />
      ) : (
        <>
          {/* Interactive 3D Bar Chart */}
          <div className="space-y-2">
            <AnalyticsBars3D overs={overs} />
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400 px-1">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-sky-400" /> 0–5 runs</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-emerald-400" /> 6–10 runs</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-amber-400" /> 11+ runs</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-rose-500" /> Wicket in over</span>
            </div>
          </div>

          {/* Innings Comparison Cards */}
          {detail?.innings?.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {detail.innings.map((inn) => (
                <div key={inn.number} className="rounded-2xl border border-slate-800 bg-[#0d1526] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      Innings {inn.number} · {inn.batting_team}
                    </span>
                    <span className="font-mono text-lg font-bold text-white">
                      {inn.score.runs}/{inn.score.wickets} ({inn.score.overs})
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-slate-900/70 p-2.5">
                      <div className="font-mono text-base font-bold text-emerald-400">{inn.score.run_rate.toFixed(2)}</div>
                      <div className="text-[10px] uppercase text-slate-400">Run Rate</div>
                    </div>
                    <div className="rounded-xl bg-slate-900/70 p-2.5">
                      <div className="font-mono text-base font-bold text-white">{inn.score.fours + inn.score.sixes}</div>
                      <div className="text-[10px] uppercase text-slate-400">Boundaries</div>
                    </div>
                    <div className="rounded-xl bg-slate-900/70 p-2.5">
                      <div className="font-mono text-base font-bold text-amber-300">{inn.extras.total}</div>
                      <div className="text-[10px] uppercase text-slate-400">Extras</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Accessible Numeric Over Progression Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1526]">
            <div className="border-b border-slate-800 px-5 py-3.5 flex items-center gap-2">
              <Flame className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-bold text-white">
                Accessible Over-by-Over Progression ({innObj?.batting_team})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/80 bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Over</th>
                    <th className="px-4 py-2.5 text-right">Runs</th>
                    <th className="px-4 py-2.5 text-right">Wickets</th>
                    <th className="px-4 py-2.5 text-right">Cumulative</th>
                    <th className="px-4 py-2.5 text-right">Run Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {progression.map((p) => (
                    <tr key={p.over} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono font-bold text-white">Over {p.over}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-emerald-400">{p.runs}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-rose-300">{p.wickets}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-white">{p.cumulative}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300">{p.rr.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
