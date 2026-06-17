// PROD-MINIAPP-BLACK-SCREEN-HOTFIX-1 — bump the cache version so the activate handler
// purges any stale app-shell/asset cache from a prior deploy (the prod Telegram webview
// could serve a stale shell → black screen). Bump this on every cache-affecting release.
// PROD-MINIAPP-WEBVIEW-PREMOUNT-CRASH-FIX-1 — v3→v4: purge old caches AND stop precaching
// the HTML shell ('/' removed from APP_SHELL) so the service worker can never pin a stale
// index.html that references an old bundle. Navigation stays network-first (below).
const CACHE_NAME = 'rielt-crm-v4'

const APP_SHELL = [
  '/offline.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
]

// Install: cache app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  )
  self.skipWaiting()
})

// Activate: remove old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  )
  self.clients.claim()
})

// Fetch: network-first for API, cache-first for assets, offline fallback for navigation
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // Skip non-GET and cross-origin requests
  if (request.method !== 'GET' || url.origin !== location.origin) return

  // API calls: network only, no cache
  if (url.pathname.startsWith('/api/')) return

  // Navigation requests: network-first, fallback to offline page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .catch(() => caches.match('/offline.html'))
    )
    return
  }

  // Static assets: cache-first
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached

      return fetch(request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response
        }
        const clone = response.clone()
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
        return response
      })
    })
  )
})
