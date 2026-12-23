// Service worker for offline support
// The deploy workflow sets CACHE to the commit, which purges the previous build.
const CACHE = 'm3care-v5'
const BASE = '/g80-wash-plan-react/'
// Pre-cached files are requested with different headers than the page uses. Every
// asset here is a static file, so a Vary header must not turn that into a miss.
const ANY = { ignoreVary: true }

// Core files to pre-cache on install
// The page and its hashed JS, CSS and images. vite.config.js fills ASSETS in at
// build time. Install fails if any of these is missing, so the previous complete
// version stays in place instead of leaving a blank app offline.
const ASSETS = []
const SHELL = [BASE, BASE + 'index.html', ...ASSETS]

// Nice to have: a miss here must not block offline support
const PRECACHE = [
  BASE + 'manifest.webmanifest',
  BASE + 'icon-192.png',
  BASE + 'icon-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache:'reload' skips the browser's own HTTP cache. Pages lets that hold
    // index.html for 10 minutes, long enough to pair an old page with new assets.
    caches.open(CACHE)
      .then(async (cache) => {
        await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))
        await Promise.all(PRECACHE.map((u) => cache.add(u).catch(() => {})))
      })
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Network-first for HTML so a new build is picked up immediately; falls back
  // to cache when offline. Plan data is no longer a file - it comes from the
  // Worker on a different origin and is never cached here.
  if (request.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return res
        })
        .catch(async () => (await caches.match(request, ANY)) || caches.match(BASE + 'index.html', ANY))
    )
    return
  }

  // Cache-first for everything else (JS bundles, CSS, icons, fonts)
  event.respondWith(
    caches.match(request, ANY).then((cached) => {
      if (cached) return cached
      return fetch(request).then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return res
      }).catch(() => {
        if (request.mode === 'navigate') return caches.match(BASE + 'index.html')
      })
    })
  )
})

// Report only this build's static cache. Reading status never populates it.
self.addEventListener('message', event => {
  if (event.data?.type !== 'garage-cache-check' || !event.ports[0]) return
  const reply = ready => event.ports[0].postMessage({ready})
  event.waitUntil((async () => {
    if (!ASSETS.length || !ASSETS.includes(event.data.script) || !await caches.has(CACHE)) return false
    const cache = await caches.open(CACHE)
    const files = await Promise.all(SHELL.map(url => cache.match(url, ANY)))
    if (!files.every(file => file?.ok)) return false
    // Navigation responses can change independently of the active worker.
    const pages = await Promise.all(files.slice(0,2).map(file => file.text()))
    return pages.every(html => html.includes(event.data.script))
  })().then(reply, () => reply(false)))
})
