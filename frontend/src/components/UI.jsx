import { AlertCircle, Loader2, Wifi, WifiOff } from 'lucide-react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export function StatusBadge({ status }) {
  const styles = {
    live: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    upcoming: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    completed: 'bg-slate-700/50 text-slate-300 border-slate-600/50',
  }
  const labels = {
    live: 'LIVE',
    upcoming: 'UPCOMING',
    completed: 'RESULT',
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wider ${
        styles[status] || styles.upcoming
      }`}
    >
      {status === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse-live" />}
      {labels[status] || status?.toUpperCase()}
    </span>
  )
}

export function ConnectionPill({ status, lastSeq, onReconnect }) {
  const isLive = status === 'live'
  return (
    <button
      type="button"
      onClick={onReconnect}
      title="Click to test/force WebSocket reconnect using last sequence number"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono font-medium transition ${
        isLive
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
      }`}
    >
      {isLive ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
      <span>{isLive ? `LIVE · #${lastSeq}` : status.toUpperCase()}</span>
    </button>
  )
}

const TEAM_COLORS = {
  CC: 'from-amber-400 to-yellow-600 text-slate-950',
  MM: 'from-sky-400 to-blue-600 text-white',
  BB: 'from-rose-500 to-red-700 text-white',
  HH: 'from-orange-400 to-orange-600 text-slate-950',
  KK: 'from-purple-500 to-indigo-700 text-white',
  DD: 'from-blue-400 to-indigo-600 text-white',
  JR: 'from-pink-400 to-fuchsia-600 text-white',
  PP: 'from-red-400 to-rose-600 text-white',
}

export function TeamBadge({ short, size = 'md' }) {
  const sizes = {
    sm: 'h-7 w-7 text-[10px]',
    md: 'h-10 w-10 text-xs',
    lg: 'h-12 w-12 text-sm',
  }
  const color = TEAM_COLORS[short] || 'from-emerald-400 to-teal-600 text-slate-950'
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br font-display font-bold shadow-md ${color} ${sizes[size]}`}
    >
      {short || 'TM'}
    </div>
  )
}

export function BallPill({ label, wicket, batRuns, extraType, size = 'md' }) {
  const text = label ?? (wicket ? 'W' : extraType === 'wide' ? 'wd' : extraType === 'noball' ? 'nb' : String(batRuns ?? 0))
  let cls = 'bg-slate-800/90 text-slate-300 border-slate-700'
  if (wicket || text === 'W') {
    cls = 'bg-rose-500/20 text-rose-300 border-rose-500/50 font-bold'
  } else if (batRuns === 6 || text === '6') {
    cls = 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60 font-bold'
  } else if (batRuns === 4 || text === '4') {
    cls = 'bg-sky-500/20 text-sky-200 border-sky-400/50 font-bold'
  } else if (extraType || text.includes('wd') || text.includes('nb')) {
    cls = 'bg-amber-500/15 text-amber-300 border-amber-500/40'
  }
  const sz = size === 'sm' ? 'h-6 min-w-6 px-1.5 text-[10px]' : 'h-8 min-w-8 px-2 text-xs'
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-mono tabular-nums ${sz} ${cls}`}
    >
      {text}
    </span>
  )
}

export function LoadingState({ label = 'Loading match data...' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-400">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

export function ErrorBanner({ message, onRetry }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="shrink-0 rounded-lg border border-rose-400/40 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
        >
          Retry
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/80 bg-[#0d1526]/60 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800/80 text-slate-400">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="font-display text-base font-semibold text-white">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function MatchSelector({ matches, selectedId, onChange }) {
  if (!matches?.length) return null
  return (
    <select
      value={selectedId}
      onChange={(e) => onChange(Number(e.target.value))}
      className="max-w-full rounded-xl border border-slate-700/80 bg-[#0d1526] px-3.5 py-2 text-sm font-medium text-slate-100 outline-none transition focus:border-emerald-500/60"
    >
      {matches.map((m) => (
        <option key={m.id} value={m.id}>
          {m.team_a_short} vs {m.team_b_short} · {m.status.toUpperCase()} ({m.format})
        </option>
      ))}
    </select>
  )
}

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingState label="Checking authentication..." />
  if (!user) return <Navigate to="/auth" state={{ from: location.pathname }} replace />
  return children
}
