import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('hover and focus fetch only the guide HTML once and respect Save-Data', async t => {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  t.after(() => browser.close())
  const script = await readFile(new URL('../assets/reader.js', import.meta.url), 'utf8')
  const page = await browser.newPage()
  const requests = []
  await page.route('https://example.test/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/') return route.fulfill({ contentType: 'text/html', body:
      '<input type="search"><li><a class="row" href="/guide/">Guide</a></li>' })
    requests.push(path)
    return route.fulfill({ contentType: 'text/html', body: '<article>Guide<img src="/media.svg"></article>' })
  })
  await page.goto('https://example.test/')
  await page.addScriptTag({ content: script })
  const link = page.locator('.row')
  assert.deepEqual(requests, [])
  const done = page.waitForEvent('requestfinished', req => req.url().endsWith('/guide/'), { timeout: 5000 })
  await link.hover()
  await done
  await link.focus()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(requests, ['/guide/'])

  await page.reload()
  await page.evaluate(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
  await page.addScriptTag({ content: script })
  await link.focus()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(requests, ['/guide/'])
})

test('saved pages skip requests until expiry and guide updates preserve the visible paragraph', async t => {
  const { createServer } = await import('node:http')
  const asset = file => readFile(new URL('../assets/' + file, import.meta.url))
  const script = await asset('reader.js')
  const worker = await asset('sw.js')
  const css = await asset('theme.css') + await asset('style.css')
  const url = '/field-notes/sample/'
  const svg = '/field-notes/assets/diagram.abcdef012345.svg'
  const pageRequests = []
  let revision = 1
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'max-age=600')
    if (req.url === '/field-notes/sw.js' || req.url.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript')
      return res.end(req.url.endsWith('/sw.js') ? worker : script)
    }
    if (req.url === svg) {
      res.setHeader('Content-Type', 'image/svg+xml')
      return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')
    }
    if (req.url === '/field-notes/') {
      pageRequests.push(req.url)
      res.setHeader('Content-Type', 'text/html')
      return res.end(`<script defer src="/field-notes/assets/reader.123456789abc.js"></script>
        <input type="search"><li><a class="row" href="${url}">Guide</a></li><p id="empty"></p>`)
    }
    if (req.url !== url) return res.writeHead(404).end()
    pageRequests.push(req.headers['if-none-match'] || req.url)
    const etag = '"' + revision + '"'
    res.setHeader('ETag', etag)
    if (req.headers['if-none-match'] === etag) return res.writeHead(304).end()
    const link = '<a href="#next">Next</a>'
    res.setHeader('Content-Type', 'text/html')
    res.end(`<!doctype html><html data-revision="${String(revision).padStart(16, '0')}">
      <style>${css}</style><script defer src="/field-notes/assets/reader.123456789abc.js"></script>
      <main class="reader"><div class="layout">
        <aside class="contents"><nav><strong>On this page</strong>${link}</nav></aside>
        <details><summary>On this page</summary><nav>${link}</nav></details>
        <article><h2 id="next">Next</h2>
        <p>Revision ${revision}</p>${'<p>Extra paragraph</p>'.repeat(revision)}
        <p id="anchor" style="height:4000px">Keep this paragraph here</p>
        <figure><img loading="lazy" src="${svg}"></figure></article>
      </div></main></html>`)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  t.after(() => browser.close())
  for (const width of [1440, 360]) {
    revision = 1
    const page = await browser.newPage({ viewport: { width, height: 800 } })
    page.setDefaultTimeout(6000)
    const address = 'http://127.0.0.1:' + server.address().port + url
    const agePage = hours => page.evaluate(async hours => {
      const cache = await caches.open('field-notes-guides-v1')
      const saved = await cache.match(location.pathname)
      const headers = new Headers(saved.headers)
      headers.set('Date', new Date(Date.now() - hours * 3600000).toUTCString())
      await cache.put(location.pathname, new Response(saved.body, {headers}))
    }, hours)
    const visit = async () => {
      await page.goto('about:blank')
      await page.goto(address)
    }
    await visit()
    await page.evaluate(async () => {
      await caches.open('other-site')
      await navigator.serviceWorker.ready
    })
    await page.waitForFunction(async () => !!await caches.match(location.pathname))
    const image = page.locator('article img')
    assert.equal(await image.getAttribute('loading'), 'lazy')
    if (width > 1210) await page.locator('.contents a').hover()
    else await page.locator('summary').click()
    await page.waitForFunction(() => document.querySelector('article img').naturalWidth > 0)

    // Remove the HTTP cache so only the service worker can satisfy the visit.
    const session = await page.context().newCDPSession(page)
    await session.send('ServiceWorker.enable')
    await agePage(23)
    const home = new URL('/field-notes/', address).href
    await page.goto(home)
    await page.waitForFunction(async () => !!await caches.match(location.pathname))
    await page.goto('about:blank')
    await session.send('Network.clearBrowserCache')
    await session.send('ServiceWorker.stopAllWorkers')
    pageRequests.length = 0
    await page.goto(home)
    await page.locator('.row').focus()
    await page.waitForLoadState('networkidle')
    await page.locator('.row').click()
    await page.waitForLoadState('networkidle')
    assert.deepEqual(pageRequests, [])

    // The first expired visit validates once. A 304 starts a fresh day.
    await agePage(25)
    await visit()
    await page.waitForLoadState('networkidle')
    assert.deepEqual(pageRequests, ['"1"'])
    await visit()
    await page.waitForLoadState('networkidle')
    assert.deepEqual(pageRequests, ['"1"'])

    revision++
    await agePage(25)
    await visit()
    const update = page.getByRole('button', {name: /Update guide/})
    await update.waitFor()
    assert.equal(await page.locator('article p').first().innerText(), 'Revision 1')
    await page.getByRole('button', {name:'Dismiss update'}).click()
    assert.equal(await page.locator('.guide-update').count(), 0)
    assert.equal(await page.locator('article p').first().innerText(), 'Revision 1')
    revision++
    await agePage(25)
    await visit()
    await update.waitFor()
    assert.equal(await page.locator('article p').first().innerText(), 'Revision 2')
    const anchor = page.locator('#anchor')
    await anchor.evaluate(el => scrollBy(0, el.getBoundingClientRect().top + 62))
    const before = (await anchor.boundingBox()).y
    await Promise.all([page.waitForEvent('load'), update.click()])
    assert.equal(await page.locator('article p').first().innerText(), 'Revision 3')
    await page.evaluate(() => document.fonts.ready.then(() => new Promise(requestAnimationFrame)))
    assert(Math.abs((await anchor.boundingBox()).y - before) < 1)
    assert(await page.evaluate(() => caches.has('other-site')))
    assert.equal(await page.locator('.guide-update').count(), 0)
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', {value:{saveData:true}}))
    await visit()
    if (width > 1210) await page.locator('.contents a').focus()
    else await page.locator('summary').click()
    await page.waitForLoadState('networkidle')
    assert.equal(await image.getAttribute('loading'), 'lazy')
    assert.equal(await page.locator('.guide-update').count(), 0)
    await agePage(15 * 24)
    await page.context().setOffline(true)
    await visit()
    assert.equal(await page.locator('article p').first().innerText(), 'Revision 3')
    await page.context().setOffline(false)
    revision++
    await session.send('Network.clearBrowserCache')
    await visit()
    assert.equal(await page.locator('article p').first().innerText(), 'Revision 4')
    await page.goto(home)
    await agePage(2)
    await session.send('Network.clearBrowserCache')
    pageRequests.length = 0
    await page.goto('about:blank')
    await page.goto(home)
    assert.deepEqual(pageRequests, ['/field-notes/'])
    await page.close()
  }
})
