import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Activity,
  Award,
  BarChart3,
  Camera,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useMatchSocket } from '../hooks/useMatchSocket'
import { SceneShell, Default2DFallback } from '../components/3d/SceneShell'
import { CAMERA_PRESETS, StadiumScene } from '../components/3d/StadiumScene'
import {
  BallPill,
  ConnectionPill,
  EmptyState,
  ErrorBanner,
  LoadingState,
  MatchSelector,
  StatusBadge,
  TeamBadge,
} from '../components/UI'

export function LiveMatchPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const matchId = !id || id.toLowerCase() === 'demo' ? 1 : Number(id) || 1
  const { user } = useAuth()

  const [matches, setMatches] = useState([])
  const [detail, setDetail] = useState(null)
  const [balls, setBalls] = useState([])
  const [overComms, setOverComms] = useState([])
  const [tab, setTab] = useState('commentary') // commentary | scorecard | overs
  const [activeInn, setActiveInn] = useState(1)
  const [cameraMode, setCameraMode] = useState('broadcast')
  const [immersive, setImmersive] = useState(false)
  const [ballTriggerKey, setBallTriggerKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [simNotice, setSimNotice] = useState('')
  const [flash, setFlash] = useState(false)

  const refreshDetail = useCallback(async () => {
    try {
      const d = await api.match(matchId)
      setDetail(d)
      setOverComms(d.over_commentaries || [])
      if (d.current_innings) {
        setActiveInn((prev) => (prev > d.innings.length ? d.current_innings : prev))
      }
    } catch (e) {
      setError(e.message || 'Failed to load match')
    }
  }, [matchId])

  const loadInitial = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [list, d, b] = await Promise.all([
        api.matches(),
        api.match(matchId),
        api.balls(matchId, 0),
      ])
      setMatches(list)
      setDetail(d)
      setBalls(b)
      setOverComms(d.over_commentaries || [])
      setActiveInn(d.current_innings || 1)
      if (b.length) {
        syncSeq(b[b.length - 1].seq)
      }
    } catch (e) {
      setError(e.message || 'Failed to load match data')
    } finally {
      setLoading(false)
    }
  }, [matchId])

  const { status: wsStatus, lastSeq, syncSeq, reconnectNow } = useMatchSocket(matchId, {
    onBall: (ball) => {
      setBalls((prev) => (prev.some((x) => x.seq === ball.seq) ? prev : [...prev, ball]))
      setBallTriggerKey((k) => k + 1)
      setFlash(true)
      window.setTimeout(() => setFlash(false), 750)
    },
    onScore: (score, matchSummary) => {
      if (matchSummary) {
        setDetail((prev) =>
          prev ? { ...prev, ...matchSummary, score: score || matchSummary.score } : prev
        )
        if ((score?.legal_balls ?? 0) % 6 === 0 || tab !== 'commentary') {
          refreshDetail()
        }
      } else {
        refreshDetail()
      }
    },
    onAiCommentary: (ev) => {
      setOverComms((prev) => {
        if (prev.some((x) => x.innings === ev.innings && x.over === ev.over)) return prev
        return [{ innings: ev.innings, over: ev.over, text: ev.text, source: ev.source || 'gemini' }, ...prev]
      })
    },
    onBallAiCommentary: (ev) => {
      setBalls((prev) =>
        prev.map((b) => (b.seq === ev.seq ? { ...b, ai_commentary: ev.text } : b))
      )
    },
    onInningsTransition: (tr) => {
      if (tr?.to_innings) {
        setActiveInn(tr.to_innings)
        setSimNotice(`Innings break! Target set to ${tr.target} for ${tr.batting_team}.`)
      } else if (tr?.completed) {
        setSimNotice(`Match completed: ${tr.result_text}`)
      }
      refreshDetail()
    },
  })

  useEffect(() => {
    loadInitial()
  }, [loadInitial])

  const handleSimulate = async () => {
    setSimNotice('')
    try {
      await api.simulate(matchId)
      setSimNotice('Simulator started — bowling one delivery every ~2.5s.')
      refreshDetail()
    } catch (e) {
      setSimNotice(e.message)
    }
  }

  const handlePause = async () => {
    setSimNotice('')
    try {
      const res = await api.pause(matchId)
      setSimNotice(res.status === 'paused' ? 'Simulator paused.' : 'Simulator is not currently running.')
      refreshDetail()
    } catch (e) {
      setSimNotice(e.message)
    }
  }

  if (loading) return <LoadingState label="Loading 3D Live Stadium..." />
  if (error && !detail) return <ErrorBanner message={error} onRetry={loadInitial} />

  const currentInnObj = detail?.innings?.find((i) => i.number === activeInn) || detail?.innings?.[0]
  const recentBalls = [...balls].slice(-12)
  const latestBall = balls[balls.length - 1] || null
  const reversedBalls = [...balls].reverse()

  return (
    <div className="space-y-6 pb-12">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <MatchSelector
            matches={matches}
            selectedId={matchId}
            onChange={(newId) => navigate(`/match/${newId}`)}
          />
          <ConnectionPill status={wsStatus} lastSeq={lastSeq} onReconnect={reconnectNow} />
        </div>

        {/* Admin Simulator Controls */}
        {user?.role === 'admin' && detail?.status !== 'completed' && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleSimulate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              <Play className="h-3.5 w-3.5" />
              {detail?.simulating ? 'Running' : 'Start Simulator'}
            </button>
            <button
              onClick={handlePause}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 hover:text-amber-300"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          </div>
        )}
      </div>

      {simNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {simNotice}
        </div>
      )}

      {/* Interactive 3D Stadium Viewport + Floating Camera Switcher */}
      <section
        className={
          immersive
            ? 'fixed inset-0 z-50 bg-[#050a14]'
            : 'relative h-[400px] sm:h-[480px] lg:h-[520px] overflow-hidden rounded-3xl border border-amber-500/25 bg-[#050a14] shadow-2xl'
        }
      >
        <SceneShell
          camera={{ position: [14, 15, 34], fov: 46 }}
          fallback={<Default2DFallback title="3D Cricket Stadium" subtitle="Live 2D Broadcast Fallback" />}
        >
          <StadiumScene
            match={detail}
            latestBall={latestBall}
            ballTriggerKey={ballTriggerKey}
            cameraMode={cameraMode}
            autoOrbit={false}
            showHudScoreboard
          />
        </SceneShell>

        {/* Top-left Live Delivery Pill */}
        {latestBall && (
          <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2 rounded-2xl border border-slate-700/80 bg-[#060c18]/85 px-3.5 py-2 backdrop-blur-xl">
            <BallPill
              label={latestBall.label}
              wicket={latestBall.wicket}
              batRuns={latestBall.bat_runs}
              extraType={latestBall.extra_type}
              size="sm"
            />
            <span className="max-w-[200px] sm:max-w-xs truncate text-xs font-medium text-slate-200">
              {latestBall.commentary}
            </span>
          </div>
        )}

        {/* Camera Angle Controls + Fullscreen Stadium Toggle */}
        <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-[#060c18]/80 px-3 py-2 backdrop-blur-xl">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Camera className="h-3.5 w-3.5 text-amber-400" />
            Camera
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {Object.entries(CAMERA_PRESETS).map(([key, preset]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCameraMode(key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  cameraMode === key
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setImmersive((v) => !v)}
              title={immersive ? 'Exit Full-Screen Stadium' : 'Enter Full-Screen Stadium'}
              className="ml-1 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:border-amber-400/60"
            >
              {immersive ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
              <span className="hidden sm:inline">{immersive ? 'Exit' : 'Fullscreen'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Broadcast Scoreboard HUD */}
      {detail && (
        <section
          className={`rounded-3xl border border-slate-800 bg-gradient-to-br from-[#0e1a30]/95 via-[#0b1322]/95 to-[#091c18]/95 p-6 sm:p-7 shadow-2xl transition ${
            flash ? 'animate-flash-green border-emerald-500/50' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <StatusBadge status={detail.status} />
              <span className="text-xs font-medium text-slate-400">
                {detail.title} · {detail.venue}
              </span>
            </div>
            <span className="rounded-md bg-slate-800/80 px-2.5 py-1 font-mono text-[11px] text-slate-300">
              {detail.format} · {detail.overs_limit} Overs
            </span>
          </div>

          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center gap-4">
                <TeamBadge short={currentInnObj?.batting_team_short || detail.team_a_short} size="lg" />
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Innings {detail.current_innings} · Batting
                  </div>
                  <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    {detail.batting_team}
                  </h1>
                </div>
              </div>

              <div className="flex flex-wrap items-baseline gap-4">
                <span className="font-display text-5xl font-bold tabular-nums tracking-tight text-white sm:text-6xl">
                  {detail.score.runs}/{detail.score.wickets}
                </span>
                <span className="font-mono text-xl font-medium text-slate-300">
                  ({detail.score.overs} ov)
                </span>
              </div>

              {detail.result_text ? (
                <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-sm font-bold text-emerald-300">
                  <Award className="h-4 w-4" />
                  {detail.result_text}
                </div>
              ) : detail.score.target ? (
                <p className="text-sm text-amber-300">
                  Target <strong>{detail.score.target}</strong> · Need{' '}
                  <strong>{detail.score.required_runs}</strong> runs from{' '}
                  <strong>{detail.score.balls_remaining}</strong> balls
                  {detail.score.required_run_rate !== null && (
                    <> · RRR <strong className="font-mono">{detail.score.required_run_rate.toFixed(2)}</strong></>
                  )}
                </p>
              ) : (
                <p className="text-xs text-slate-400">
                  {detail.status === 'upcoming'
                    ? 'Match ready to begin. Log in as admin to start the live simulator.'
                    : `Live stream synced through delivery #${lastSeq}`}
                </p>
              )}
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-800 bg-[#070d19]/80 p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Run Rate</div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {detail.score.run_rate.toFixed(2)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#070d19]/80 p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Boundaries</div>
                <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {detail.score.fours}
                  <span className="text-xs text-slate-400">×4</span>{' '}
                  <span className="text-emerald-400">{detail.score.sixes}</span>
                  <span className="text-xs text-slate-400">×6</span>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#070d19]/80 p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Extras</div>
                <div className="mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums">
                  {detail.score.extras}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-[#070d19]/80 p-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Balls Bowled</div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-200 tabular-nums">
                  {detail.total_balls}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recent Balls
            </span>
            {recentBalls.length === 0 ? (
              <span className="text-xs text-slate-500">No deliveries bowled yet.</span>
            ) : (
              recentBalls.map((b) => (
                <BallPill
                  key={b.seq}
                  label={b.label}
                  wicket={b.wicket}
                  batRuns={b.bat_runs}
                  extraType={b.extra_type}
                />
              ))
            )}
          </div>
        </section>
      )}

      {/* Main Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-slate-800 bg-[#0d1526] p-1">
              {[
                { key: 'commentary', label: 'Ball-by-Ball', icon: Activity },
                { key: 'scorecard', label: 'Scorecard', icon: BarChart3 },
                { key: 'overs', label: 'Overs', icon: Zap },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    tab === key
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {detail?.innings?.length > 1 && (
              <div className="inline-flex rounded-xl border border-slate-800 bg-[#0d1526] p-1">
                {detail.innings.map((inn) => (
                  <button
                    key={inn.number}
                    onClick={() => setActiveInn(inn.number)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      activeInn === inn.number
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Inn {inn.number}: {inn.batting_team_short}
                  </button>
                ))}
              </div>
            )}
          </div>

          {tab === 'commentary' && (
            <div className="space-y-4">
              {overComms.length > 0 && (
                <div className="space-y-2.5">
                  {overComms.slice(0, 3).map((oc) => (
                    <div
                      key={`${oc.innings}-${oc.over}`}
                      className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 to-slate-900/60 p-4"
                    >
                      <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Over Commentary · Inn {oc.innings}, Over {oc.over}
                      </div>
                      <p className="text-sm leading-relaxed text-slate-200">{oc.text}</p>
                    </div>
                  ))}
                </div>
              )}

              {reversedBalls.length === 0 ? (
                <EmptyState
                  icon={Activity}
                  title="Waiting for first delivery"
                  description={
                    user?.role === 'admin'
                      ? 'Click "Start Simulator" above to launch live 3D ball-by-ball action.'
                      : 'Deliveries will animate in 3D as soon as the match begins.'
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {reversedBalls.map((b) => (
                    <div
                      key={b.seq}
                      className="animate-slide-in rounded-2xl border border-slate-800/90 bg-[#0d1526]/90 p-4 transition hover:border-slate-700"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="flex flex-col items-center gap-1 pt-0.5">
                          <BallPill
                            label={b.label}
                            wicket={b.wicket}
                            batRuns={b.bat_runs}
                            extraType={b.extra_type}
                            size="sm"
                          />
                          <span className="font-mono text-[10px] text-slate-500">#{b.seq}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span className="font-mono font-semibold text-slate-300">
                              Inn {b.innings_number} · Over {b.over}
                            </span>
                            {b.striker_name && (
                              <span>
                                {b.bowler_name} → <strong className="text-slate-200">{b.striker_name}</strong>
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-slate-100">{b.commentary}</p>
                          {b.ai_commentary && (
                            <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-xs text-emerald-200">
                              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                              {b.ai_commentary}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'scorecard' && currentInnObj && (
            <div className="space-y-5">
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1526]">
                <div className="border-b border-slate-800 px-5 py-3.5 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-white">
                    {currentInnObj.batting_team} — Batting
                  </h3>
                  <span className="font-mono text-xs text-emerald-400">
                    {currentInnObj.score.runs}/{currentInnObj.score.wickets} ({currentInnObj.score.overs})
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800/80 bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Batter</th>
                        <th className="px-3 py-2.5 text-right">R</th>
                        <th className="px-3 py-2.5 text-right">B</th>
                        <th className="px-3 py-2.5 text-right">4s</th>
                        <th className="px-3 py-2.5 text-right">6s</th>
                        <th className="px-4 py-2.5 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {currentInnObj.batting.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                            No batting statistics yet.
                          </td>
                        </tr>
                      ) : (
                        currentInnObj.batting.map((row) => (
                          <tr key={row.player_id} className="hover:bg-slate-800/40">
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-white">{row.name}</div>
                              <div className="text-[10px] text-slate-400">
                                {row.out ? 'out' : 'not out'} · {row.role}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-white tabular-nums">{row.runs}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-300 tabular-nums">{row.balls}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-300 tabular-nums">{row.fours}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-emerald-400 tabular-nums">{row.sixes}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">{row.strike_rate.toFixed(1)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-slate-800/80 px-5 py-2.5 text-xs text-slate-400">
                  Extras: <strong className="text-white">{currentInnObj.extras.total}</strong>{' '}
                  (w {currentInnObj.extras.wides}, nb {currentInnObj.extras.noballs})
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1526]">
                <div className="border-b border-slate-800 px-5 py-3.5">
                  <h3 className="font-display text-sm font-bold text-white">
                    {currentInnObj.bowling_team} — Bowling
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800/80 bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Bowler</th>
                        <th className="px-3 py-2.5 text-right">O</th>
                        <th className="px-3 py-2.5 text-right">R</th>
                        <th className="px-3 py-2.5 text-right">W</th>
                        <th className="px-4 py-2.5 text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {currentInnObj.bowling.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            No bowling statistics yet.
                          </td>
                        </tr>
                      ) : (
                        currentInnObj.bowling.map((row) => (
                          <tr key={row.player_id} className="hover:bg-slate-800/40">
                            <td className="px-4 py-2.5 font-semibold text-white">{row.name}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-300 tabular-nums">{row.overs}</td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-300 tabular-nums">{row.runs}</td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-300 tabular-nums">{row.wickets}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-emerald-400 tabular-nums">{row.economy.toFixed(2)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {currentInnObj.fall_of_wickets?.length > 0 && (
                <div className="rounded-2xl border border-slate-800 bg-[#0d1526] p-5">
                  <h3 className="mb-3 font-display text-sm font-bold text-white">Fall of Wickets</h3>
                  <div className="flex flex-wrap gap-2">
                    {currentInnObj.fall_of_wickets.map((f) => (
                      <span
                        key={f.wicket}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-200"
                      >
                        <strong>{f.runs}-{f.wicket}</strong> ({f.batter}, {f.over} ov)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'overs' && currentInnObj && (
            <div className="space-y-3">
              {currentInnObj.overs_breakdown.length === 0 ? (
                <EmptyState icon={Zap} title="No overs bowled yet" description="Over-by-over analytics will appear here live." />
              ) : (
                currentInnObj.overs_breakdown.map((ov) => {
                  const pct = Math.min(100, Math.round((ov.runs / 20) * 100))
                  return (
                    <div
                      key={ov.over}
                      className="rounded-2xl border border-slate-800 bg-[#0d1526] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-sm font-bold text-white">Over {ov.over}</span>
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            Bucket: {ov.bucket}
                          </span>
                          {!ov.complete && (
                            <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                              In progress
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-sm font-bold text-white">
                          {ov.runs} runs · <span className="text-rose-400">{ov.wickets} wkt</span>
                        </span>
                      </div>
                      <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ov.deliveries.map((lbl, idx) => (
                          <BallPill key={idx} label={lbl} size="sm" />
                        ))}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <aside className="lg:col-span-4 space-y-5">
          {detail && (
            <div className="rounded-2xl border border-slate-800 bg-[#0d1526] p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-white">On the Crease</h3>
              <div className="space-y-2.5">
                {detail.current_batsmen?.map((bat) => (
                  <div
                    key={bat.player_id}
                    className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {bat.name}
                        {bat.role === 'striker' && <span className="ml-1 text-emerald-400">*</span>}
                      </div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        {bat.role === 'striker' ? 'Striker' : 'Non-striker'}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-sm font-bold text-white tabular-nums">
                        {bat.runs} <span className="text-xs font-normal text-slate-400">({bat.balls})</span>
                      </div>
                      <div className="text-[10px] text-slate-400">SR {bat.strike_rate.toFixed(1)}</div>
                    </div>
                  </div>
                ))}
              </div>

              {detail.current_bowler && (
                <div className="border-t border-slate-800 pt-3">
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Current Bowler
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/50 px-3.5 py-2.5">
                    <span className="text-sm font-semibold text-white">{detail.current_bowler.name}</span>
                    <div className="text-right font-mono text-xs text-slate-300 tabular-nums">
                      <strong className="text-emerald-400">{detail.current_bowler.wickets}</strong>-
                      {detail.current_bowler.runs} ({detail.current_bowler.overs})
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-[#0d1526] p-5 space-y-2.5">
            <h3 className="mb-3 font-display text-sm font-bold text-white">3D Match Actions</h3>
            <Link
              to={`/predictions?matchId=${matchId}`}
              className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <span className="flex items-center gap-2.5">
                <Target className="h-4 w-4 text-emerald-400" />
                3D Over Predictions
              </span>
              <span className="text-xs">+10 pts</span>
            </Link>
            <Link
              to={`/analytics?matchId=${matchId}`}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                <BarChart3 className="h-4 w-4 text-emerald-400" />
                3D Match Analytics
              </span>
              <span className="text-xs text-slate-400">Charts</span>
            </Link>
            <Link
              to={`/chat?matchId=${matchId}`}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                <MessageSquare className="h-4 w-4 text-sky-400" />
                Fan Chat
              </span>
              <span className="text-xs text-slate-400">Live</span>
            </Link>
            <Link
              to={`/ask?matchId=${matchId}`}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-700 hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-amber-400" />
                Ask AI Orb
              </span>
              <span className="text-xs text-slate-400">Gemini</span>
            </Link>
          </div>
        </aside>
      </div>
    </div>
  )
}
