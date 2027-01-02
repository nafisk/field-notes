// Cache only Field Notes routes and content-addressed files. Other Pages projects
// share this origin, including its Cache Storage namespace.
const assets = 'field-notes-assets-v1'
const page = /^\/field-notes\/(?:[a-z0-9-]+\/)?$/
const hour = 3600000
const asset = /^\/field-notes\/assets\/(?:favicon\.[a-f0-9]{12}\.png|diagram\.[a-f0-9]{12}\.svg|reader\.[a-f0-9]{12}\.js|geist-latin\.[a-f0-9]{12}\.woff2)$/

// Ask supporting browsers to wait for our cache lookup instead of racing
// a speculative navigation request when the worker starts up.
self.addEventListener('install', event => {
  if (event.addRoutes) {
    event.waitUntil(event.addRoutes({
      condition: {requestMode: 'navigate'}, source: 'fetch-event',
    }).catch(() => {}))
  }
})

async function fromCache(request, isPage, event) {
  const cache = await caches.open(isPage ? 'field-notes-guides-v1' : assets)
  const hit = await cache.match(request)
  if (isPage) {
    // Guides get a background check after one day. After two weeks,
    // prefer the network before retired diagrams disappear from Pages.
    const path = new URL(request.url).pathname
    const limit = path === '/field-notes/engineering/' ? 0 : path === '/field-notes/' ? hour : 14 * 24 * hour
    const age = hit && Date.now() - Date.parse(hit.headers.get('Date'))
    if (hit && age >= 0 && age < limit && request.cache !== 'reload') return hit
    const response = await fetch(request).catch(() => null)
    if (!response || response.status >= 500) return hit || response || Response.error()
    if (response.status === 200 && !response.redirected && response.headers.get('Content-Type')?.startsWith('text/html')) {
      event.waitUntil(cache.put(request, response.clone()))
    } else if (response.status === 404 || response.status === 410) {
      event.waitUntil(cache.delete(request))
    }
    return response
  }
  if (hit) return hit
  const response = await fetch(request)
  if (response.status === 200 && !response.redirected) {
    event.waitUntil(cache.put(request, response.clone()).then(async () => {
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, -256).map(key => cache.delete(key)))
    }))
  }
  return response
}

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || url.search) return
  const isPage = request.mode === 'navigate' && page.test(url.pathname)
  if (isPage || asset.test(url.pathname)) {
    event.respondWith(fromCache(request, isPage, event).catch(() => fetch(request)))
  }
})
