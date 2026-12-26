import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import {
  Activity,
  Award,
  BarChart3,
  Film,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Sliders,
  Sparkles,
  Target,
  User,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useGraphics } from '../context/GraphicsContext'

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/match/demo', label: '3D Stadium', icon: Activity, matchPrefix: '/match' },
  { to: '/predictions', label: 'Predictions', icon: Target },
  { to: '/leaderboard', label: 'Leaderboard', icon: Award },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/cinema', label: 'Cinema', icon: Film },
  { to: '/chat', label: 'Fan Chat', icon: MessageSquare },
  { to: '/ask', label: 'Ask AI', icon: Sparkles },
]

export function Navbar() {
  const { user, logout } = useAuth()
  const { quality, setQuality, presets, config } = useGraphics()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  const linkClass = (to, matchPrefix, isActive) => {
    return matchPrefix ? location.pathname.startsWith(matchPrefix) : isActive
  }

  const handleLogout = () => {
    logout()
    setOpen(false)
    navigate('/')
  }

  return (
    <header className="sticky top-0 z-50 border-b border-emerald-500/15 bg-[#060b16]/80 backdrop-blur-xl shadow-lg shadow-black/30">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 shadow-lg shadow-emerald-500/25 transition group-hover:scale-105">
            <Activity className="h-5 w-5 stroke-[2.5]" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#060b16] bg-emerald-300 animate-pulse-live" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-lg font-bold tracking-tight text-white">
              BOUNDARY<span className="text-amber-400">VERSE</span>
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Step Inside the Game
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 xl:flex" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, matchPrefix }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                  linkClass(to, matchPrefix, isActive)
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-inner shadow-emerald-500/10'
                    : 'text-slate-300 border border-transparent hover:bg-slate-800/70 hover:text-white'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Right Actions: Quality Selector + Auth */}
        <div className="hidden items-center gap-2 xl:flex">
          <div
            className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs"
            title="3D Graphics Quality (supports Low/Med/High/Ultra or 2D Fallback)"
          >
            <Sliders className="h-3.5 w-3.5 text-emerald-400" />
            <select
              aria-label="Graphics quality"
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-200 outline-none cursor-pointer"
            >
              {Object.entries(presets).map(([k, p]) => (
                <option key={k} value={k} disabled={!config.webglSupported && k !== '2d'} className="bg-slate-900 text-slate-100">
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {user ? (
            <>
              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                  {user.username?.[0]?.toUpperCase() || 'U'}
                </span>
                <span>{user.username}</span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                    Admin
                  </span>
                )}
              </Link>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </Link>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="rounded-xl border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 xl:hidden"
          aria-label="Toggle menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="border-t border-slate-800/80 bg-[#080f1e]/95 px-4 pb-4 pt-2 xl:hidden animate-slide-in">
          <div className="space-y-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end, matchPrefix }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium ${
                    linkClass(to, matchPrefix, isActive)
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'text-slate-300 hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-3 text-xs">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Sliders className="h-3.5 w-3.5 text-emerald-400" />
              3D Quality
            </span>
            <select
              aria-label="Mobile graphics quality"
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200"
            >
              {Object.entries(presets).map(([k, p]) => (
                <option key={k} value={k} disabled={!config.webglSupported && k !== '2d'}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-3 border-t border-slate-800 pt-3">
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <Link
                  to="/profile"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 text-sm font-medium text-slate-200"
                >
                  <User className="h-4 w-4 text-emerald-400" />
                  {user.username}
                  {user.role === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                </Link>
                <button
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <Link
                to="/auth"
                onClick={() => setOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950"
              >
                <LogIn className="h-4 w-4" />
                Sign In / Create Account
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
