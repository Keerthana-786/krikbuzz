import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, Home, LogIn, LogOut, Menu, MessageSquare, SlidersHorizontal, Sparkles, Target, Trophy, Tv, UserRound, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { QUALITY_OPTIONS, useGraphics } from '../context/GraphicsContext'
import { useMatch } from '../context/MatchContext'
import { InstallApp, OfflineBar, WicketAlerts } from './AppControls'
import { Button, cx } from './UI'

const LINKS = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/match/demo', label: 'Live', icon: Tv, prefix: '/match' },
  { to: '/predictions', label: 'Predict', icon: Target },
  { to: '/chat', label: 'Lounge', icon: MessageSquare },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/ask', label: 'Ask AI', icon: Sparkles },
]

export function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <ellipse cx="32" cy="32" rx="29" ry="23" stroke="#f4f1e8" strokeWidth="4" />
      <path d="M6 43C18 26 39 17 59 22" stroke="#e0b04a" strokeWidth="4" strokeLinecap="round" strokeDasharray="6 5.4" />
      <circle cx="32" cy="32" r="8" fill="#e0b04a" />
    </svg>
  )
}

function QualityPicker({ id }) {
  const { quality, setQuality, config } = useGraphics()
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold">
        Graphics quality
      </label>
      <select id={id} value={quality} onChange={(e) => setQuality(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-line bg-raise px-3 text-[15px]">
        {QUALITY_OPTIONS.map(([k, label]) => (
          <option key={k} value={k} disabled={!config.webgl && k !== '2d' && k !== 'auto'}>
            {label}
            {k === 'auto' && config.use3D ? ` (now ${config.tier})` : ''}
          </option>
        ))}
      </select>
      <p className="mt-1.5 text-sm text-muted">
        {config.webgl ? 'Auto lowers detail if your device slows down.' : '3D is not available right now, so the ground is drawn in 2D.'}
      </p>
    </div>
  )
}

/** Closes on Escape and on a press outside. */
function useDismiss(open, close) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && close()
    const onDown = (e) => !ref.current?.contains(e.target) && close()
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, close])
  return ref
}

function Ticker() {
  const { detail } = useMatch()
  const { pathname } = useLocation()
  if (!detail || pathname.startsWith('/match') || pathname === '/') return null
  const batting = detail.batting_team === detail.team_a ? detail.team_a_short : detail.team_b_short
  return (
    <Link to={`/match/${detail.slug}`} className="num flex items-baseline gap-1.5 rounded-lg px-2 py-1 text-lg font-semibold whitespace-nowrap hover:bg-raise lg:hidden xl:flex" aria-label="Open live match">
      <span className="text-muted">{batting}</span>
      {detail.score.runs}/{detail.score.wickets}
      <span className="text-base text-muted">({detail.score.overs})</span>
    </Link>
  )
}

export function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [menu, setMenu] = useState('') // '' | 'settings' | 'more'
  const close = () => setMenu('')
  const settingsRef = useDismiss(menu === 'settings', close)
  const moreRef = useDismiss(menu === 'more', close)
  useEffect(close, [pathname])

  const isActive = (l) => (l.prefix ? pathname.startsWith(l.prefix) : pathname === l.to)
  const signOut = () => {
    logout()
    close()
    navigate('/')
  }
  const moreActive = LINKS.slice(4).some(isActive) || pathname === '/profile'

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-lg focus:bg-gold focus:px-4 focus:py-2 focus:text-gold-deep">
        Skip to content
      </a>
      <header className="fixed inset-x-0 top-0 z-40 h-[var(--nav)] border-b border-line bg-night/80 backdrop-blur-md">
        <div className="flex h-[calc(var(--nav)-var(--bar))] items-center justify-between gap-3 px-3 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5" aria-label="BOUNDARYVERSE home">
            <Logo />
            <span className="font-display text-xl font-bold tracking-wide max-[359px]:hidden">BOUNDARYVERSE</span>
          </Link>
          <nav aria-label="Main" className="hidden h-full items-stretch gap-1 lg:flex">
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                aria-current={isActive(l) ? 'page' : undefined}
                className={cx(
                  'flex items-center border-b-2 px-2 text-[15px] whitespace-nowrap font-medium transition-colors xl:px-3.5',
                  isActive(l) ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink'
                )}
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <Ticker />
            <div ref={settingsRef} className="relative">
              <Button kind="bare" size="sm" className="!px-2.5" aria-label="Settings" aria-expanded={menu === 'settings'} onClick={() => setMenu(menu === 'settings' ? '' : 'settings')}>
                <SlidersHorizontal className="size-5" />
              </Button>
              {menu === 'settings' && (
                <div className="panel absolute top-12 right-0 max-h-[calc(100svh-6rem)] w-80 max-w-[calc(100vw-1.5rem)] space-y-5 overflow-y-auto !bg-panel p-4 shadow-2xl">
                  <WicketAlerts />
                  <InstallApp />
                  <QualityPicker id="quality" />
                </div>
              )}
            </div>
            {user ? (
              <div className="hidden items-center gap-1 lg:flex">
                <Button as={Link} to="/profile" size="sm" aria-label={`Profile (${user.username})`}>
                  <UserRound className="size-4" aria-hidden /> <span className="hidden max-w-36 truncate xl:inline">{user.username}</span>
                </Button>
                <Button kind="bare" size="sm" className="!px-2.5" onClick={signOut} aria-label="Sign out">
                  <LogOut className="size-4" />
                </Button>
              </div>
            ) : (
              <Button as={Link} to="/auth" kind="gold" size="sm" className="!hidden sm:!inline-flex">
                Sign in
              </Button>
            )}
          </div>
        </div>
        <OfflineBar />
      </header>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-night/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="grid h-14 grid-cols-5">
          {LINKS.slice(0, 4).map((l) => (
            <Link key={l.to} to={l.to} aria-current={isActive(l) ? 'page' : undefined} className={cx('flex flex-col items-center justify-center gap-0.5 text-xs font-medium', isActive(l) ? 'text-gold' : 'text-muted')}>
              <l.icon className="size-5" aria-hidden />
              {l.label}
            </Link>
          ))}
          <button type="button" aria-expanded={menu === 'more'} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(menu === 'more' ? '' : 'more')} className={cx('flex flex-col items-center justify-center gap-0.5 text-xs font-medium', moreActive ? 'text-gold' : 'text-muted')}>
            {menu === 'more' ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            More
          </button>
        </div>
      </nav>

      {menu === 'more' && (
        <div ref={moreRef} className="panel fixed inset-x-3 bottom-[calc(var(--tabs)+.5rem)] z-40 !bg-panel p-2 shadow-2xl lg:hidden">
          {[...LINKS.slice(4), user ? { to: '/profile', label: `Profile (${user.username})`, icon: UserRound } : { to: '/auth', label: 'Sign in', icon: LogIn }].map((l) => (
            <Link key={l.to} to={l.to} className={cx('flex min-h-12 items-center gap-3 rounded-lg px-3 text-base font-medium', isActive(l) ? 'text-gold' : 'text-ink')}>
              <l.icon className="size-5" aria-hidden />
              {l.label}
            </Link>
          ))}
          {user && (
            <button type="button" onClick={signOut} className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-base font-medium">
              <LogOut className="size-5" aria-hidden />
              Sign out
            </button>
          )}
        </div>
      )}
    </>
  )
}
