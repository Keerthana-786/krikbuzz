import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AuthProvider } from './context/AuthContext'
import { GraphicsProvider } from './context/GraphicsContext'
import { Navbar } from './components/Navbar'
import { ProtectedRoute } from './components/UI'
import { HomePage } from './pages/HomePage'
import { LiveMatchPage } from './pages/LiveMatchPage'
import { PredictionsPage } from './pages/PredictionsPage'
import { LeaderboardPage } from './pages/LeaderboardPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { CricketCinemaPage } from './pages/CricketCinemaPage'
import { FanChatPage } from './pages/FanChatPage'
import { AskMatchPage } from './pages/AskMatchPage'
import { AuthPage } from './pages/AuthPage'
import { ProfilePage } from './pages/ProfilePage'

function AnimatedRoutes() {
  const location = useLocation()
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.18 }}
      >
        <Routes location={location}>
          <Route path="/" element={<HomePage />} />
          <Route path="/match" element={<Navigate to="/match/demo" replace />} />
          <Route path="/match/:id" element={<LiveMatchPage />} />
          <Route path="/predictions" element={<PredictionsPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/cinema" element={<CricketCinemaPage />} />
          <Route path="/chat" element={<FanChatPage />} />
          <Route path="/ask" element={<AskMatchPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  )
}

export default function App() {
  return (
    <GraphicsProvider>
      <AuthProvider>
        <BrowserRouter>
          <div className="min-h-screen flex flex-col text-slate-100">
            <Navbar />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 sm:px-6 lg:px-8">
              <AnimatedRoutes />
            </main>
            <footer className="border-t border-slate-800/70 bg-[#06090f]/85 py-5 text-center text-xs text-slate-500">
              BOUNDARYVERSE · &ldquo;Step Inside the Game.&rdquo; · Immersive 3D AI Cricket Platform powered by Three.js, FastAPI, WebSockets &amp; Gemini AI
            </footer>
          </div>
        </BrowserRouter>
      </AuthProvider>
    </GraphicsProvider>
  )
}
