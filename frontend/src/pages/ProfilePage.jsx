import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Award, Flame, LogOut, Mail, Shield, Target, Trophy } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { AmbientCricketBg } from '../components/3d/AmbientCricketBg'
import { formatDateTime } from '../lib/api'

export function ProfilePage() {
  const { user, logout, refreshProfile } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    refreshProfile()
  }, [refreshProfile])

  if (!user) return null

  const pts = user.stats?.points ?? 0
  const preds = user.stats?.predictions ?? 0
  const exact = user.stats?.correct ?? 0
  const accuracy = preds > 0 ? Math.round((exact / preds) * 100) : 0

  const badges = [
    { label: 'Debutant', unlocked: true, desc: 'Joined BOUNDARYVERSE' },
    { label: 'Predictor', unlocked: preds >= 1, desc: 'Placed 1+ predictions' },
    { label: 'Bullseye', unlocked: exact >= 1, desc: 'Hit an exact +10 over' },
    { label: 'Century Club', unlocked: pts >= 100, desc: 'Earned 100+ points' },
  ]

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  return (
    <div className="relative mx-auto max-w-2xl space-y-6 pb-12">
      <AmbientCricketBg accent="#10b981" />

      <div className="rounded-3xl border border-emerald-500/25 bg-[#0b1324]/85 p-7 backdrop-blur-xl shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 font-display text-2xl font-bold text-slate-950 shadow-lg">
              {user.username?.[0]?.toUpperCase() || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-2xl font-bold text-white">{user.username}</h1>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    user.role === 'admin'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-400">
                <Mail className="h-3.5 w-3.5" />
                {user.email}
              </p>
              {user.created_at && (
                <p className="mt-0.5 text-xs text-slate-500">
                  Joined {formatDateTime(user.created_at)}
                </p>
              )}
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>

        <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-800 pt-6 text-center">
          <div className="rounded-2xl border border-slate-800 bg-[#070d19]/90 p-4">
            <Trophy className="mx-auto mb-1.5 h-5 w-5 text-amber-400" />
            <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">{pts}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Points</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#070d19]/90 p-4">
            <Target className="mx-auto mb-1.5 h-5 w-5 text-sky-400" />
            <div className="font-mono text-2xl font-bold text-white tabular-nums">{preds}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Predictions</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#070d19]/90 p-4">
            <Award className="mx-auto mb-1.5 h-5 w-5 text-emerald-400" />
            <div className="font-mono text-2xl font-bold text-white tabular-nums">{exact}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Exact Hits</div>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#070d19]/90 p-4">
            <Flame className="mx-auto mb-1.5 h-5 w-5 text-orange-400" />
            <div className="font-mono text-2xl font-bold text-white tabular-nums">{accuracy}%</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Exact Rate</div>
          </div>
        </div>

        {/* Achievement Badges */}
        <div className="mt-6 border-t border-slate-800 pt-5">
          <h2 className="mb-3 font-display text-xs font-bold uppercase tracking-wider text-slate-400">
            Achievement Badges
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {badges.map((b) => (
              <div
                key={b.label}
                className={`rounded-xl border p-3 text-center transition ${
                  b.unlocked
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-white'
                    : 'border-slate-800 bg-slate-900/50 text-slate-500 opacity-60'
                }`}
              >
                <div className="font-display text-xs font-bold">{b.label}</div>
                <div className="mt-0.5 text-[10px]">{b.desc}</div>
              </div>
            ))}
          </div>
        </div>

        {user.role === 'admin' && (
          <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <Shield className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Admin privileges enabled: you can start and pause the live match simulator from any{' '}
              <Link to="/match/1" className="underline font-semibold">
                3D Live Match page
              </Link>
              .
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
