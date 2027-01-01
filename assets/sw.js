// Cache only nGuides routes and content-addressed files. Other Pages projects
// share this origin, including its Cache Storage namespace.
const assets = 'nguides-assets-v1'
const guide = /^\/nGuides\/[a-z0-9-]+\/$/
const asset = /^\/nGuides\/assets\/(?:diagram\.[a-f0-9]{12}\.svg|reader\.[a-f0-9]{12}\.js|geist-latin\.[a-f0-9]{12}\.woff2)$/

async function fromCache(request, isGuide, event) {
  const cache = await caches.open(isGuide ? 'nguides-guides-v1' : assets)
  const hit = await cache.match(request)
  if (isGuide) {
    // The reader checks for a new revision after load. Retired diagrams
    // remain available for 30 days, longer than this 14-day reuse window.
    const age = hit && Date.now() - Date.parse(hit.headers.get('Date'))
    if (hit && age < 14 * 86400000 && request.cache !== 'reload') return hit
    return fetch(request).catch(() => hit || Response.error())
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
  const isGuide = request.mode === 'navigate' && guide.test(url.pathname)
  if (isGuide || asset.test(url.pathname)) {
    event.respondWith(fromCache(request, isGuide, event).catch(() => fetch(request)))
  }
})
