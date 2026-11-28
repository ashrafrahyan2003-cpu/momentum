const CACHE = 'momentum-shell-v5'
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

async function cacheResponse(cache, request, response) {
  // Store a clean same-origin response, not transport-specific caching/CORS headers.
  const headers = new Headers({ 'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream' })
  const body = await response.clone().arrayBuffer()
  await cache.put(request, new Response(body, { status: response.status, statusText: response.statusText, headers }))
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const response = await fetch('/')
    const html = await response.clone().text()
    const assets = Array.from(html.matchAll(/(?:src|href)="\.?\/(assets\/[^"]+)"/g), match => `/${match[1]}`)
    for (const url of [...SHELL, ...assets]) {
      const resource = url === '/' ? response : await fetch(url)
      if (!resource.ok) throw new Error(`Could not cache ${url}`)
      await cacheResponse(cache, url, resource)
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('momentum-shell-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone()
          caches.open(CACHE).then(cache => cacheResponse(cache, '/', copy))
          return response
        })
        .catch(() => caches.match('/'))
    )
    return
  }

  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone()
        caches.open(CACHE).then(cache => cacheResponse(cache, request, copy))
      }
      return response
    }).catch(() => caches.match(request))
  )
})
