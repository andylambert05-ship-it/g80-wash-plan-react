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
const SCRIPTS = ASSETS.filter(path => path.endsWith('.js'))

function matchesBuild(html, script) {
  return script ? SCRIPTS.includes(script) && html.includes(script) :
    SCRIPTS.some(path => html.includes(path))
}

// Fetch and validate the entire shell before changing the cache. A stale CDN
// response must not replace a complete offline copy with a mixed build.
let filling
function populateShell(script) {
  if (filling) return filling
  filling = (async () => {
    const responses = await Promise.all(SHELL.map(path => {
      const url = path.endsWith('.html') || path === BASE
        ? path+'?garage-build='+encodeURIComponent(CACHE) : path
      return fetch(new Request(url, {cache:'reload'}))
    }))
    if (!responses.every(res => res.ok)) throw Error('App file unavailable')
    const pages = await Promise.all(responses.slice(0,2).map(res=>res.clone().text()))
    const entry = script || SCRIPTS.find(path => pages.every(html=>matchesBuild(html,path)))
    if (!entry || !pages.every(html=>matchesBuild(html,entry))) throw Error('App version mismatch')
    const cache = await caches.open(CACHE)
    await Promise.all(SHELL.map((path,i)=>cache.put(path,responses[i])))
  })().finally(()=>{filling=undefined})
  return filling
}

async function shellStatus(script) {
  if (!SCRIPTS.includes(script)) return {ready:false, reason:'version'}
  if (!await caches.has(CACHE)) return {ready:false, reason:'missing'}
  const cache = await caches.open(CACHE)
  const files = await Promise.all(SHELL.map(url=>cache.match(url,ANY)))
  if (!files.every(file=>file?.ok)) return {ready:false, reason:'missing'}
  const pages = await Promise.all(files.slice(0,2).map(file=>file.text()))
  return pages.every(html=>matchesBuild(html,script))
    ? {ready:true} : {ready:false, reason:'stale'}
}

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
    populateShell()
      .then(async () => {
        const cache = await caches.open(CACHE)
        await Promise.all(PRECACHE.map((u) => cache.add(u).catch(() => {})))
      })
      .then(() => self.skipWaiting())
      .catch(async error=>{
        // Indicate a failed install to open tabs before the worker is discarded.
        const reason = error.message==='App version mismatch'?'Version mismatch':
          error.message==='App file unavailable'?'App file unavailable':error.name||'Error'
        try {
          const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true})
          for (const client of clients)client.postMessage({type:'garage-install-error',reason})
        }catch{}
        throw error
      })
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('m3care-') && k !== CACHE).map((k) => caches.delete(k)))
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
      // Do not overwrite the installed shell with navigation HTML; only a
      // validated install or repair can replace the canonical cached pages.
      fetch(request)
        .catch(async () => {
          const cache = await caches.open(CACHE)
          return (await cache.match(BASE + 'index.html', ANY)) || cache.match(BASE, ANY)
        })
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

// Report the active shell, or repair it on explicit request. No record cache
// or localStorage is touched. Refuse to repair a different page build.
self.addEventListener('message', event => {
  const {type,script} = event.data || {}
  if(type==='garage-claim' && SCRIPTS.includes(script)) {
    event.waitUntil(self.clients.claim())
    return
  }
  if (!['garage-cache-check','garage-cache-repair'].includes(type) || !event.ports[0]) return
  const reply = status => event.ports[0].postMessage(status)
  event.waitUntil((async () => {
    let status = await shellStatus(script)
    if (type === 'garage-cache-repair' && !status.ready && status.reason !== 'version') {
      try { await populateShell(script); status = await shellStatus(script) }
      catch { return {ready:false,reason:'repair-failed'} }
    }
    return status
  })().then(reply,()=>reply({ready:false,reason:'storage'})))
})
