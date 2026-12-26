const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export function buildWsUrl(matchId, since = 0) {
  const explicitWs = (import.meta.env.VITE_WS_URL || '').replace(/\/$/, '')
  if (explicitWs) {
    return `${explicitWs}/ws?matchId=${matchId}&since=${since}`
  }
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^http/i, (m) => (m.toLowerCase() === 'https' ? 'wss' : 'ws'))
    return `${wsBase}/ws?matchId=${matchId}&since=${since}`
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws?matchId=${matchId}&since=${since}`
}

const TOKEN_KEY = 'boundaryverse_token'

// Carry over sessions from before the rename
const legacy = localStorage.getItem('krikbuzz_token')
if (legacy) {
  if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, legacy)
  localStorage.removeItem('krikbuzz_token')
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(tok) {
  if (tok) localStorage.setItem(TOKEN_KEY, tok)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message)
    this.status = status
    this.data = data
  }
}

export async function apiFetch(path, { method = 'GET', body, token, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const activeToken = token ?? (auth ? getToken() : null)
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`
  }
  let res
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('Cannot reach the match server. Check your connection and try again.', 0)
  }
  let data = null
  const text = await res.text()
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null // an HTML error page from a proxy is not a useful message
    }
  }
  if (!res.ok) {
    const msg =
      (Array.isArray(data?.detail) ? data.detail.map((d) => d.msg).join(', ') : data?.detail) ||
      (res.status >= 500 ? 'The match server is not responding right now.' : `Request failed (${res.status})`)
    throw new ApiError(msg, res.status, data)
  }
  return data
}

export const api = {
  health: () => apiFetch('/api/health', { auth: false }),
  signup: (payload) => apiFetch('/api/auth/signup', { method: 'POST', body: payload, auth: false }),
  login: (payload) => apiFetch('/api/auth/login', { method: 'POST', body: payload, auth: false }),
  me: () => apiFetch('/api/auth/me'),
  matches: () => apiFetch('/api/matches', { auth: false }),
  match: (id) => apiFetch(`/api/matches/${id}`, { auth: false }),
  videos: (category = 'featured', limit = 12) =>
    apiFetch(`/api/videos?category=${encodeURIComponent(category)}&limit=${limit}`, { auth: false }),
  balls: (id, since = 0) => apiFetch(`/api/matches/${id}/balls?since=${since}`, { auth: false }),
  myPredictions: (id) => apiFetch(`/api/matches/${id}/predictions`),
  predict: (id, payload) => apiFetch(`/api/matches/${id}/predictions`, { method: 'POST', body: payload }),
  leaderboard: (id) => apiFetch(`/api/matches/${id}/leaderboard`, { auth: false }),
  overallLeaderboard: () => apiFetch('/api/leaderboard', { auth: false }),
  chatHistory: (id) => apiFetch(`/api/matches/${id}/chat`, { auth: false }),
  sendChat: (id, text) => apiFetch(`/api/matches/${id}/chat`, { method: 'POST', body: { text } }),
  ask: (id, question) => apiFetch(`/api/matches/${id}/ask`, { method: 'POST', body: { question } }),
  simulate: (id) => apiFetch(`/api/matches/${id}/simulate`, { method: 'POST' }),
  pause: (id) => apiFetch(`/api/matches/${id}/pause`, { method: 'POST' }),
}

export function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function formatDateTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
