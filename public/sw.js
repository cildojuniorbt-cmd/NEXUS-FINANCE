// NEXUS FINANCE: guarda só os arquivos do app (mesma origem). Dados do Supabase nunca são guardados.
// Caminhos relativos à pasta do service worker: funciona na raiz ou numa subpasta do site.
const CACHE = 'nexus-finance-v2'
const BASE = new URL('./', self.location).pathname
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './manifest.webmanifest', './icon.svg'])).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', e => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./', copy)); return res }).catch(() => caches.match('./')))
    return
  }
  if (url.pathname.startsWith(BASE + 'assets/') || /\.(svg|png|webmanifest|woff2?)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)) } return res })))
  }
})
