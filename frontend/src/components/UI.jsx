import { Loader2, RefreshCw, TriangleAlert, Wifi, WifiOff } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useMatch } from '../context/MatchContext'
import { getToken } from '../lib/api'
import { isSaved } from '../lib/offlineStore'
import { kitFor } from '../lib/teams'
import { world } from '../world/worldStore'

export const cx = (...c) => c.filter(Boolean).join(' ')

/** Names the page and sends the camera to its place in the ground. */
export function usePage(station, title) {
  useEffect(() => {
    document.title = title ? `${title} | BOUNDARYVERSE` : 'BOUNDARYVERSE | Step Inside the Game'
    world.set({ station, scroll: 0 })
    window.scrollTo(0, 0)
  }, [station, title])
}

/** Honour ?matchId= in links from other pages. */
export function useMatchParam() {
  const [params] = useSearchParams()
  const { setMatchRef } = useMatch()
  const wanted = params.get('matchId')
  useEffect(() => {
    if (wanted && /^(demo|[1-9]\d{0,8})$/.test(wanted)) setMatchRef(wanted)
  }, [wanted, setMatchRef])
}

export function Button({ as: As = 'button', kind = 'quiet', size = 'md', className, ...props }) {
  return (
    <As
      {...(As === 'button' && !props.type ? { type: 'button' } : {})}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        size === 'lg' ? 'min-h-12 px-6 text-base' : size === 'sm' ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-4 text-sm',
        kind === 'gold' && 'bg-gold text-gold-deep hover:bg-[#eec468]',
        kind === 'quiet' && 'border border-line bg-raise/80 text-ink hover:border-ink/40',
        kind === 'bare' && 'text-muted hover:text-ink',
        className
      )}
      {...props}
    />
  )
}

/**
 * Page layout: the 3D subject keeps the open side of the screen (or the top, on phones) and the
 * page's content scrolls over the other side.
 */
export function PageFrame({ title, lead, actions, children, wide = false, screen = false }) {
  return (
    <div className={cx('stage relative z-10 px-3 pt-[calc(var(--nav)+36svh)] pb-[calc(var(--tabs)+1.5rem)] sm:px-6 lg:px-8', screen ? 'lg:pt-[calc(var(--nav)+38svh)]' : 'lg:pt-[calc(var(--nav)+1.25rem)]')}>
      <div className={cx('space-y-4', wide ? 'mx-auto max-w-6xl' : 'mx-auto max-w-2xl lg:mx-0 lg:w-[46vw] lg:max-w-[44rem]')}>
        <header className="panel flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 py-4">
          <div className="min-w-0">
            <h1 className="text-4xl leading-none font-bold sm:text-5xl">{title}</h1>
            {lead && <p className="mt-2 max-w-prose text-[15px] text-muted">{lead}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {children}
        <Footer />
      </div>
    </div>
  )
}

export function Footer() {
  return (
    <footer className="pt-3 text-sm">
      <span className="inline-block rounded-md bg-night/80 px-3 py-1.5 text-muted">BOUNDARYVERSE. Step Inside the Game. All matches here are simulated.</span>
    </footer>
  )
}

export function Section({ title, aside, children, className, flush = false }) {
  return (
    <section className={cx('panel overflow-hidden', className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="text-xl leading-tight font-semibold">{title}</h2>
          {aside}
        </div>
      )}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  )
}

export function Tabs({ tabs, value, onChange, label, className }) {
  return (
    <div role="tablist" aria-label={label} className={cx('scroll-x flex gap-1', className)}>
      {tabs.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={cx(
            'min-h-11 shrink-0 border-b-2 px-3 text-sm font-semibold transition-colors',
            value === key ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink'
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

const STATUS = { live: 'Live', upcoming: 'Upcoming', completed: 'Result', saved: 'Saved' }
/** "Live" is only ever shown while the server is confirming it. */
export function StatusBadge({ status: actual }) {
  const { offline } = useMatch()
  const status = offline && actual === 'live' ? 'saved' : actual
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold whitespace-nowrap', status === 'live' ? 'text-gold' : 'text-muted')}>
      {status === 'live' && <span className="blink size-2 rounded-full bg-gold" />}
      {STATUS[status] || status}
    </span>
  )
}

export function ConnectionPill() {
  const { status, lastSeq, reconnect, offline, online } = useMatch()
  const live = status === 'live' && !offline
  const Icon = live ? Wifi : WifiOff
  return (
    <button
      type="button"
      onClick={reconnect}
      title="Reconnect and fetch any missed deliveries"
      className={cx('panel inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium', live ? 'text-turf' : 'text-gold')}
    >
      <Icon className="size-4" aria-hidden />
      <span>{live ? `Connected, ball ${lastSeq}` : !online ? 'Offline' : offline || status === 'reconnecting' ? 'Reconnecting' : 'Connecting'}</span>
    </button>
  )
}

export function TeamBadge({ short, size = 'md' }) {
  const { shirt, trim } = kitFor(short)
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-md font-display font-bold text-white [text-shadow:0_1px_2px_rgb(0_0_0/.6)]',
        { sm: 'size-8 text-sm', md: 'size-10 text-lg', lg: 'size-12 text-xl' }[size]
      )}
      style={{ background: shirt, boxShadow: `inset 0 -4px 0 ${trim}` }}
    >
      {short}
    </span>
  )
}

/** Outcome chip. The text always carries the meaning; colour only repeats it. */
export function BallPill({ label, size = 'md' }) {
  const kind = label === 'W' ? 'w' : /wd|nb/.test(label) ? 'x' : label === '4' || label === '6' ? 'b' : label === '0' ? '0' : 'r'
  return (
    <span
      className={cx(
        'num inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        size === 'sm' ? 'h-7 min-w-7 px-1.5 text-base' : 'h-9 min-w-9 px-2 text-lg',
        { w: 'bg-[#a63c28] text-white', b: 'bg-gold text-gold-deep', x: 'border border-gold/60 text-gold', 0: 'border border-line text-muted', r: 'bg-raise text-ink' }[kind]
      )}
    >
      {label === '0' ? <span aria-label="dot ball">0</span> : label}
    </span>
  )
}

export function LoadingState({ label = 'Loading' }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-10 text-muted">
      <Loader2 className="size-5 animate-spin text-gold" aria-hidden />
      {label}
    </div>
  )
}

export function ErrorBanner({ message, onRetry }) {
  return (
    <div role="alert" className="panel flex items-center justify-between gap-3 border-wicket/50 px-4 py-3 text-[15px]">
      <span className="flex items-start gap-2.5">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-wicket" aria-hidden />
        {message}
      </span>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          <RefreshCw className="size-4" aria-hidden /> Retry
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="px-4 py-8 text-center">
      <p className="font-display text-xl font-semibold">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-sm text-[15px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function MatchSelector({ onChange }) {
  const { matches, matchRef, setMatchRef, detail, offline } = useMatch()
  const [params, setParams] = useSearchParams()
  if (!matches.length) return null
  const pick = (v) => {
    if (onChange) return onChange(v)
    setMatchRef(v)
    params.set('matchId', v)
    setParams(params, { replace: true })
  }
  const current = detail && matchRef !== 'demo' ? String(detail.id) : matchRef
  return (
    <select
      aria-label="Choose a match"
      value={matches.some((m) => m.slug === current) ? current : matches.find((m) => String(m.id) === current)?.slug || 'demo'}
      onChange={(e) => pick(e.target.value)}
      className="panel min-h-10 max-w-full min-w-0 truncate px-3 text-sm font-medium text-ink"
    >
      {matches.map((m) => (
        <option key={m.id} value={m.slug} disabled={offline && !isSaved(localStorage, m.id)} className="bg-panel">
          {m.team_a_short} v {m.team_b_short}, {m.slug === 'demo' ? (offline ? 'demo' : 'live demo') : offline && m.status === 'live' ? 'saved' : STATUS[m.status].toLowerCase()}
        </option>
      ))}
    </select>
  )
}

/** Table that scrolls inside itself, so the page never overflows sideways. */
export function DataTable({ head, rows, caption, empty = 'Nothing recorded yet.' }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full text-[15px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            {head.map((h, i) => (
              <th key={h} scope="col" className={cx('px-3 py-2 font-medium first:pl-4 last:pr-4', i ? 'text-right' : 'text-left')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="px-4 py-6 text-center text-muted">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.key} className={cx('border-b border-line/60 last:border-0', r.active && 'bg-gold/12')}>
              {r.cells.map((c, i) =>
                i ? (
                  <td key={i} className="num px-3 py-2 text-right text-lg last:pr-4">
                    {c}
                  </td>
                ) : (
                  <th key={i} scope="row" className="px-3 py-2 pl-4 text-left font-medium">
                    {c}
                  </th>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Replaces an action that cannot work without the server. */
export function OfflineNote({ children }) {
  return (
    <p className="flex items-center gap-2.5 text-[15px]">
      <WifiOff className="size-4 shrink-0 text-gold" aria-hidden />
      {children}
    </p>
  )
}

export function SignInPrompt({ children }) {
  const { pathname, search } = useLocation()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[15px]">{children}</p>
      <Button as={Link} kind="gold" to="/auth" state={{ from: pathname + search }}>
        Sign in
      </Button>
    </div>
  )
}

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="stage relative z-10 pt-40"><LoadingState label="Checking your session" /></div>
  if (!user && getToken() && !navigator.onLine)
    return <PageFrame title="Profile"><div className="panel p-4"><OfflineNote>Your profile loads when you are back online. You are still signed in.</OfflineNote></div></PageFrame>
  if (!user) return <Navigate to="/auth" state={{ from: location.pathname }} replace />
  return children
}
