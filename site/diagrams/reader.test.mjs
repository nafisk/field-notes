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
