import { Component, Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { AuthProvider } from './context/AuthContext'
import { GraphicsProvider, useGraphics } from './context/GraphicsContext'
import { MatchProvider } from './context/MatchContext'
import { AppLifecycle, OfflineBar } from './components/AppControls'
import { Ground2D } from './components/Ground2D'
import { Logo, Navbar } from './components/Navbar'
import { Button, LoadingState, PageFrame, ProtectedRoute, usePage } from './components/UI'
import { HomePage } from './pages/HomePage'
import { useWorld } from './world/worldStore'

const World = lazy(() => import('./components/3d/World'))
const page = (load, name) => lazy(() => load().then((m) => ({ default: m[name] })))
const LiveMatchPage = page(() => import('./pages/LiveMatchPage'), 'LiveMatchPage')
const PredictionsPage = page(() => import('./pages/PredictionsPage'), 'PredictionsPage')
const LeaderboardPage = page(() => import('./pages/LeaderboardPage'), 'LeaderboardPage')
const AnalyticsPage = page(() => import('./pages/AnalyticsPage'), 'AnalyticsPage')
const FanChatPage = page(() => import('./pages/FanChatPage'), 'FanChatPage')
const AskMatchPage = page(() => import('./pages/AskMatchPage'), 'AskMatchPage')
const AuthPage = page(() => import('./pages/AuthPage'), 'AuthPage')
const ProfilePage = page(() => import('./pages/ProfilePage'), 'ProfilePage')

function NotFoundPage() {
  usePage('lost', 'Page not found')
  return (
    <PageFrame title="Lost ball" lead="That page went over the rope and we can't find it.">
      <Button as={Link} to="/" kind="gold">
        Back to the ground
      </Button>
    </PageFrame>
  )
}

class PageBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.error('Page failed:', error)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <PageFrame title="Play has stopped" lead="Something went wrong on this page. Reloading usually fixes it.">
        <Button kind="gold" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </PageFrame>
    )
  }
}

/** Branded cover while the stadium builds. It never waits longer than a few seconds. */
function Curtain({ up }) {
  return (
    <AnimatePresence>
      {!up && (
        <motion.div exit={{ opacity: 0 }} transition={{ duration: 0.7 }} className="fixed inset-0 z-50 grid place-content-center justify-items-center gap-3 bg-night" role="status">
          <Logo size={64} />
          <span className="font-display text-3xl font-bold tracking-wide">BOUNDARYVERSE</span>
          <span className="text-muted">Step Inside the Game.</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** The 3D files may be missing (offline before they were saved) or fail to start: use the 2D ground. */
class WorldBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.warn('3D view unavailable:', error.message)
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

function Ground({ onReady }) {
  const { config, webglFailed } = useGraphics()
  useEffect(() => {
    if (!config.use3D) onReady()
  }, [config.use3D, onReady])
  if (!config.use3D) return <Ground2D />
  return (
    <div className="fixed inset-0 bg-night" aria-hidden>
      <WorldBoundary onFail={webglFailed}>
        <Suspense fallback={null}>
          <World onReady={onReady} />
        </Suspense>
      </WorldBoundary>
    </div>
  )
}

function Pages() {
  const location = useLocation()
  const immersive = useWorld((s) => s.immersive)
  return (
    <>
      <AppLifecycle />
      {immersive ? <OfflineBar className="fixed inset-x-0 top-0 z-40" /> : <Navbar />}
      <main id="main" tabIndex={-1} className="pointer-events-none outline-none">
        <PageBoundary key={location.pathname}>
          <Suspense fallback={<div className="relative z-10 pt-[45svh]"><LoadingState /></div>}>
            <Routes location={location}>
              <Route path="/" element={<HomePage />} />
              <Route path="/match" element={<Navigate to="/match/demo" replace />} />
              <Route path="/match/:id" element={<LiveMatchPage />} />
              <Route path="/predictions" element={<PredictionsPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/chat" element={<FanChatPage />} />
              <Route path="/ask" element={<AskMatchPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </PageBoundary>
      </main>
    </>
  )
}

export default function App() {
  const [up, setUp] = useState(false)
  const raise = useCallback(() => setTimeout(() => setUp(true), 250), [])
  useEffect(() => {
    const t = setTimeout(() => setUp(true), 6000)
    return () => clearTimeout(t)
  }, [])
  return (
    <GraphicsProvider>
      <AuthProvider>
        <MatchProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <MotionConfig reducedMotion="user">
              <Ground onReady={raise} />
              <Pages />
              <Curtain up={up} />
            </MotionConfig>
          </BrowserRouter>
        </MatchProvider>
      </AuthProvider>
    </GraphicsProvider>
  )
}
