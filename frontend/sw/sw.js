/*
 * BOUNDARYVERSE service worker: the offline app shell and wicket alerts.
 *
 * It never touches /api or /ws. Scores are saved by the page itself (src/lib/offlineStore.js) with
 * the time they were fetched, so nothing private is cached here and old data cannot pose as live.
 * `vite.config.js` fills in the two constants at build time; in development the list is empty and
 * only the alerts are active.
 */
const PRECACHE = self.__PRECACHE__
const VERSION = self.__VERSION__
const SHELL = `boundaryverse-shell-${VERSION}`

self.addEventListener('install', (e) => {
  // A new version waits until every tab of the old one is closed, so an open page never loses its files
  e.waitUntil(PRECACHE.length ? caches.open(SHELL).then((c) => c.addAll(PRECACHE)) : self.skipWaiting())
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('boundaryverse-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

const isHtml = (res) => (res.headers.get('content-type') || '').includes('text/html')

/** Hashed files never change, so the saved copy is always right. */
async function asset(request) {
  const cache = await caches.open(SHELL)
  const hit = await cache.match(request, { ignoreVary: true })
  if (hit) return hit
  const res = await fetch(request)
  // A host may answer a missing file with the app's HTML; that must not be saved as a script
  if (res.ok && !isHtml(res)) await cache.put(request, res.clone())
  return res
}

/** Pages come from the network when it answers in time, otherwise from the saved shell. */
async function page(request) {
  const saved = () => caches.open(SHELL).then((c) => c.match('/index.html'))
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 4000)
  try {
    const res = await fetch(request, { signal: abort.signal })
    return res.status >= 500 ? (await saved()) || res : res
  } catch {
    return (await saved()) || Response.error()
  } finally {
    clearTimeout(timer)
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = new URL(request.url)
  if (!PRECACHE.length || request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/ws')) return
  if (request.mode === 'navigate') e.respondWith(page(request))
  else if (url.pathname.startsWith('/assets/') || PRECACHE.includes(url.pathname)) e.respondWith(asset(request))
})

self.addEventListener('message', (e) => {
  // The first visit loads its files before this worker exists: keep the ones this device really uses
  if (e.data?.type === 'keep' && PRECACHE.length) {
    const paths = e.data.paths.filter((p) => p.startsWith('/assets/'))
    e.waitUntil(Promise.all(paths.map((p) => asset(new Request(p)).catch(() => {}))))
  }
})

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data.json()
  } catch {
    /* handled by the defaults below: browsers require every push to show something */
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'BOUNDARYVERSE', {
      body: d.body || 'There is news from the match.',
      tag: d.tag || 'boundaryverse', // the same wicket replaces itself and does not alert again
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { url: d.url || '/match/demo' },
    })
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/', self.location.origin)
  if (url.origin !== self.location.origin) return
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => w.focused) || windows[0]
      if (!open) return self.clients.openWindow(url.href)
      await open.focus().catch(() => {})
      open.postMessage({ type: 'open', path: url.pathname }) // the page moves there without reloading
    })
  )
})
