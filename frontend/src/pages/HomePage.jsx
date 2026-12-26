import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Activity,
  ArrowRight,
  BarChart3,
  Calendar,
  Camera,
  Film,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react'
import { api, formatDateTime } from '../lib/api'
import { ErrorBanner, LoadingState, StatusBadge, TeamBadge } from '../components/UI'
import { SceneShell, Default2DFallback } from '../components/3d/SceneShell'
import { StadiumScene } from '../components/3d/StadiumScene'

function MatchCard3D({ match }) {
  const inn1 = match.innings_scores?.[0]
  const inn2 = match.innings_scores?.[1]
  return (
    <motion.div whileHover={{ y: -5, scale: 1.01 }} transition={{ duration: 0.2 }}>
      <Link
        to={`/match/${match.id}`}
        className="group flex h-full flex-col justify-between rounded-2xl border border-slate-700/70 bg-[#0b1324]/85 p-5 backdrop-blur-xl transition hover:border-emerald-500/50 hover:bg-[#101c34]/95 hover:shadow-2xl hover:shadow-emerald-950/40"
      >
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <StatusBadge status={match.status} />
            <span className="rounded-md bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-300">
              {match.format}
            </span>
          </div>

          <h3 className="text-xs font-medium text-slate-400">{match.title}</h3>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamBadge short={match.team_a_short} size="sm" />
                <span className="truncate font-semibold text-white">{match.team_a}</span>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-white">
                {inn1?.batting_team === match.team_a
                  ? `${inn1.score.runs}/${inn1.score.wickets}`
                  : inn2?.batting_team === match.team_a
                  ? `${inn2.score.runs}/${inn2.score.wickets}`
                  : '—'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamBadge short={match.team_b_short} size="sm" />
                <span className="truncate font-semibold text-white">{match.team_b}</span>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-white">
                {inn1?.batting_team === match.team_b
                  ? `${inn1.score.runs}/${inn1.score.wickets}`
                  : inn2?.batting_team === match.team_b
                  ? `${inn2.score.runs}/${inn2.score.wickets}`
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 border-t border-slate-800/80 pt-3">
          {match.result_text ? (
            <p className="text-xs font-semibold text-emerald-400">{match.result_text}</p>
          ) : match.status === 'live' ? (
            <p className="flex items-center justify-between text-xs text-slate-300">
              <span>
                Overs: <strong className="font-mono text-white">{match.score.overs}</strong>
              </span>
              <span>
                CRR: <strong className="font-mono text-emerald-400">{match.score.run_rate.toFixed(2)}</strong>
              </span>
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              {formatDateTime(match.scheduled_at)}
            </p>
          )}
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1 truncate pr-2">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{match.venue}</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-400 group-hover:translate-x-0.5 transition">
              Enter 3D <ArrowRight className="h-3 w-3" />
            </span>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}

export function HomePage() {
  const [matches, setMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exploreMode, setExploreMode] = useState(false)

  const load = async () => {
    setError('')
    try {
      const data = await api.matches()
      setMatches(data)
    } catch (e) {
      setError(e.message || 'Failed to load matches')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    const timer = setInterval(load, 8000)
    return () => clearInterval(timer)
  }, [])

  if (loading) return <LoadingState label="Entering BOUNDARYVERSE 3D Stadium..." />

  const liveMatches = matches.filter((m) => m.status === 'live')
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming')
  const completedMatches = matches.filter((m) => m.status === 'completed')
  const featured = liveMatches[0] || matches[0]

  return (
    <div className="space-y-10 pb-12">
      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* Full-Screen Immersive 3D Stadium Hero */}
      <section className="relative min-h-[540px] lg:min-h-[600px] overflow-hidden rounded-3xl border border-emerald-500/25 bg-[#050a14] shadow-2xl">
        {/* Live 3D Stadium Canvas */}
        <div className="absolute inset-0">
          <SceneShell
            camera={{ position: [0, 26, 46], fov: 46 }}
            fallback={<Default2DFallback title="Krikbuzz 3D Stadium" subtitle="2D Fallback Mode Active" />}
          >
            <StadiumScene
              match={featured}
              latestBall={null}
              ballTriggerKey={0}
              cameraMode={exploreMode ? 'aerial' : 'broadcast'}
              autoOrbit={!exploreMode}
              showHudScoreboard
            />
          </SceneShell>
        </div>

        {/* Gradient vignette so HUD stays crisp & readable */}
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
            exploreMode
              ? 'bg-gradient-to-t from-[#050a14]/70 via-transparent to-transparent'
              : 'bg-gradient-to-r from-[#050a14]/92 via-[#050a14]/65 to-[#050a14]/30'
          }`}
        />

        {/* Camera Explore Toggle */}
        <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExploreMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold backdrop-blur-xl transition ${
              exploreMode
                ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30'
                : 'border-slate-700/80 bg-[#070d1b]/80 text-slate-200 hover:border-emerald-400/50'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            {exploreMode ? 'Show Match Overlay' : 'Explore 3D Stadium'}
          </button>
        </div>

        {/* Floating 3D Match Overlay */}
        {featured && !exploreMode && (
          <div className="relative z-10 grid gap-8 p-6 sm:p-8 lg:grid-cols-12 lg:items-center lg:p-10">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <StatusBadge status={featured.status} />
                <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  BOUNDARYVERSE · Step Inside the Game
                </span>
                <span className="text-xs text-slate-300">{featured.format}</span>
              </div>

              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
                  {featured.team_a} <span className="text-slate-400 font-normal">vs</span> {featured.team_b}
                </h1>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-300">
                  <MapPin className="h-4 w-4 text-emerald-400" />
                  {featured.venue}
                </p>
              </div>

              <p className="max-w-xl text-sm leading-relaxed text-slate-200/90">
                Drag to orbit the 3D floodlit stadium, watch real WebSocket deliveries animate live on
                the pitch, predict overs on floating 3D pods, and query grounded Gemini AI analytics.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to={`/match/${featured.slug || featured.id}`}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
                >
                  <Activity className="h-4 w-4" />
                  Enter Stadium
                </Link>
                <Link
                  to="/predictions"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-600/80 bg-[#080f1e]/80 px-4 py-3 text-sm font-semibold text-white backdrop-blur transition hover:border-emerald-500/60"
                >
                  <Target className="h-4 w-4 text-emerald-400" />
                  3D Predictions
                </Link>
                <Link
                  to="/ask"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-600/80 bg-[#080f1e]/80 px-4 py-3 text-sm font-semibold text-white backdrop-blur transition hover:border-emerald-500/60"
                >
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  Ask AI Orb
                </Link>
              </div>
            </div>

            {/* Floating Broadcast HUD Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-emerald-500/25 bg-[#070d19]/85 p-5 backdrop-blur-xl shadow-2xl">
                <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
                  <span className="font-semibold uppercase tracking-wider text-emerald-400">
                    {featured.status === 'live' ? `Innings ${featured.current_innings}` : featured.title}
                  </span>
                  <span className="font-mono">
                    {featured.score.overs} / {featured.overs_limit}.0 ov
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <TeamBadge short={featured.team_a_short} size="lg" />
                    <div>
                      <div className="font-display text-lg font-bold text-white">{featured.team_a_short}</div>
                      <div className="text-xs text-slate-400">vs {featured.team_b_short}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-display text-4xl font-bold tabular-nums text-white">
                      {featured.score.runs}/{featured.score.wickets}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-emerald-400">
                      CRR {featured.score.run_rate.toFixed(2)}
                    </div>
                  </div>
                </div>

                {featured.score.target && (
                  <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    Target <strong>{featured.score.target}</strong> · Need{' '}
                    <strong>{featured.score.required_runs}</strong> runs from{' '}
                    <strong>{featured.score.balls_remaining}</strong> balls
                  </div>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800 pt-4 text-center">
                  <div>
                    <div className="font-mono text-base font-bold text-white">{featured.score.fours}</div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Fours</div>
                  </div>
                  <div>
                    <div className="font-mono text-base font-bold text-emerald-400">{featured.score.sixes}</div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Sixes</div>
                  </div>
                  <div>
                    <div className="font-mono text-base font-bold text-slate-200">{featured.score.extras}</div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Extras</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Live Matches */}
      {liveMatches.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse-live" />
            <h2 className="font-display text-xl font-bold text-white">Live Matches</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {liveMatches.map((m) => (
              <MatchCard3D key={m.id} match={m} />
            ))}
          </div>
        </section>
      )}

      {/* Upcoming Matches */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-white">Upcoming Matches</h2>
          <span className="text-xs text-slate-400">{upcomingMatches.length} fixtures</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {upcomingMatches.map((m) => (
            <MatchCard3D key={m.id} match={m} />
          ))}
        </div>
      </section>

      {/* Recent Results */}
      {completedMatches.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-xl font-bold text-white">Recent Results</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {completedMatches.map((m) => (
              <MatchCard3D key={m.id} match={m} />
            ))}
          </div>
        </section>
      )}

      {/* Cricket Cinema & Platform Highlights */}
      <section className="rounded-3xl border border-amber-500/20 bg-gradient-to-r from-[#0e1522] via-[#0b121c] to-[#12160f] p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
              <Film className="h-4 w-4" />
              Cricket Cinema
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Official Highlights, Analysis &amp; Masterclasses
            </h2>
            <p className="max-w-2xl text-xs text-slate-400">
              Watch privacy-enhanced YouTube cricket highlights, batting &amp; bowling tutorials, and official ICC/IPL channels.
            </p>
          </div>
          <Link
            to="/cinema"
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
          >
            <Film className="h-4 w-4" />
            Open Cricket Cinema
          </Link>
        </div>
      </section>

      {/* 3D Platform Feature Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Zap,
            title: '3D Stadium & Ball Physics',
            desc: '6 broadcast camera angles, 11 fielders, and live WebSocket ball trajectories.',
          },
          {
            icon: Target,
            title: '3D Prediction Pods',
            desc: 'Lock 0–5, 6–10, or 11+ runs before each over; earn +10 exact / +3 adjacent.',
          },
          {
            icon: BarChart3,
            title: '3D Match Analytics',
            desc: 'Rotatable 3D over-by-over run bars, wicket markers, and player scorecards.',
          },
          {
            icon: ShieldCheck,
            title: 'Gemini AI & Moderation',
            desc: '3D holographic AI orb grounded in PostgreSQL + AI-moderated 5/10s fan chat.',
          },
        ].map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="rounded-2xl border border-slate-800/80 bg-[#0d1526]/80 p-5 backdrop-blur"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-white">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{desc}</p>
          </div>
        ))}
      </section>
    </div>
  )
}
