import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, getToken, setToken } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setTok] = useState(() => getToken())
  const [loading, setLoading] = useState(true)

  const refreshProfile = useCallback(async () => {
    const t = getToken()
    if (!t) {
      setUser(null)
      setTok(null)
      setLoading(false)
      return null
    }
    try {
      const profile = await api.me()
      setUser(profile)
      setTok(t)
      return profile
    } catch (e) {
      // Only a rejected token signs the user out; a network blip must not.
      if (e.status === 401) {
        setToken(null)
        setUser(null)
        setTok(null)
      }
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshProfile()
    window.addEventListener('online', refreshProfile)
    return () => window.removeEventListener('online', refreshProfile)
  }, [refreshProfile])

  const login = useCallback(async (email, password) => {
    const res = await api.login({ email, password })
    setToken(res.token)
    setTok(res.token)
    const profile = await api.me().catch(() => res.user)
    setUser(profile)
    return profile
  }, [])

  const signup = useCallback(async (username, email, password) => {
    const res = await api.signup({ username, email, password })
    setToken(res.token)
    setTok(res.token)
    const profile = await api.me().catch(() => res.user)
    setUser(profile)
    return profile
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    setTok(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, token, loading, login, signup, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
