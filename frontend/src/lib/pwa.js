import { useSyncExternalStore } from 'react'
import { api } from './api'

/** Install, service worker and wicket alerts: one small store shared by every control that shows them. */
const ua = navigator.userAgent
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const WANTED = 'boundaryverse_wicket_alerts' // this browser asked for alerts; lets us restore a lost subscription

let state = { canInstall: false, installed: standalone(), alerts: 'checking', busy: false, slow: false, error: '' }
const listeners = new Set()
const set = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
export const usePwa = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)

// ---- install

let installEvent = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // offered through our own button instead
  installEvent = e
  set({ canInstall: true })
})
window.addEventListener('appinstalled', () => {
  installEvent = null
  set({ canInstall: false, installed: true })
})

export async function install() {
  if (!installEvent) return
  const e = installEvent
  installEvent = null // a prompt can be used once; the browser offers a new one if it was declined
  set({ canInstall: false })
  await e.prompt()
}

// ---- service worker

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const { active } = await navigator.serviceWorker.ready
      const keep = () => active.postMessage({ type: 'keep', paths: performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname) })
      setTimeout(keep, 8000) // after the 3D world has loaded, so a first visit already works offline
    } catch (e) {
      console.warn('Offline mode is unavailable:', e.message)
    }
  })
}

const within = (promise, ms, message) => {
  let timer
  const limit = new Promise((_, no) => (timer = setTimeout(() => no(new Error(message)), ms)))
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}
const ready = () => within(navigator.serviceWorker.ready, 10000, 'The app is still being set up. Try again in a moment.')

// ---- wicket alerts

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const keyBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
const sameKey = (sub, key) => {
  const have = new Uint8Array(sub.options.applicationServerKey || [])
  return have.length === key.length && have.every((b, i) => b === key[i])
}
const wanted = (v) => {
  if (v === undefined) return localStorage.getItem(WANTED) === '1'
  if (v) localStorage.setItem(WANTED, '1')
  else localStorage.removeItem(WANTED)
}

async function subscribe(publicKey) {
  const reg = await ready()
  const key = keyBytes(publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe() // the server's keys were replaced, so the old subscription is dead
    sub = null
  }
  // A browser that has never used push first registers with its own service, which can take half a minute
  sub ||= await within(
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
    90000,
    'Your browser’s notification service did not answer. Try again later.'
  )
  const { endpoint, keys } = sub.toJSON()
  await api.pushSubscribe({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } })
}

/**
 * Work out where this browser stands, and renew its subscription if it has one. Never asks for
 * permission. Runs on load and whenever the signed-in user changes, which also links or unlinks them.
 */
export async function syncAlerts() {
  if (!supported) return set({ alerts: isIOS && !standalone() ? 'needs-install' : 'unsupported' })
  if (Notification.permission === 'denied') return set({ alerts: 'denied' })
  try {
    const { enabled, public_key } = await api.pushConfig()
    if (!enabled) return set({ alerts: 'server-off' })
    const on = Notification.permission === 'granted' && wanted()
    if (on) await subscribe(public_key)
    set({ alerts: on ? 'on' : 'off', error: '' })
  } catch {
    set({ alerts: Notification.permission === 'granted' && wanted() ? 'on' : 'off' }) // offline: tried again later
  }
}

/** Call only from a click. */
export async function enableAlerts() {
  set({ busy: true, error: '' })
  let hint
  try {
    // First, while the click still counts: Safari ignores a request made after waiting for the network
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') return set({ alerts: permission === 'denied' ? 'denied' : 'off', error: permission === 'denied' ? '' : 'Alerts stay off until you allow notifications.' })
    const { enabled, public_key } = await api.pushConfig()
    if (!enabled) return set({ alerts: 'server-off' })
    hint = setTimeout(() => set({ slow: true }), 4000)
    await subscribe(public_key)
    wanted(true)
    set({ alerts: 'on' })
  } catch (e) {
    set({ alerts: 'off', error: e.name === 'AbortError' ? 'This browser could not reach its notification service.' : e.message })
  } finally {
    clearTimeout(hint)
    set({ busy: false, slow: false })
  }
}

export async function disableAlerts() {
  set({ busy: true, error: '' })
  wanted(false)
  try {
    const sub = await (await ready()).pushManager.getSubscription()
    await sub?.unsubscribe() // this alone stops the alerts; the server also drops dead addresses by itself
    if (sub) await api.pushUnsubscribe(sub.endpoint).catch(() => {})
    set({ alerts: 'off' })
  } catch (e) {
    set({ error: e.message })
  } finally {
    set({ busy: false })
  }
}

// The user may change the permission in the browser's own settings while the app is open
navigator.permissions?.query({ name: 'notifications' }).then((p) => (p.onchange = syncAlerts), () => {})
