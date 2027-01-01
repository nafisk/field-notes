import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright-core'

test('new guide folders drive the index, routes, section links and per-guide diagrams', async t => {
  const site = resolve(import.meta.dirname, '..')
  const cwd = await mkdtemp(join(tmpdir(), 'nguides-site-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const files = (await readdir(site)).filter(f => f.endsWith('.blood'))
  for (const f of [...files, 'package.lock', 'assets', 'check.py']) {
    await cp(join(site, f), join(cwd, f), { recursive: true })
  }
  async function guide(folder, markdown) {
    const dir = join(cwd, 'guides', folder)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'index.md'), markdown)
    await writeFile(join(dir, 'chart.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><title>${folder}</title></svg>`)
  }
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, stdio: 'pipe' })
  const readPage = path => readFile(join(cwd, 'dist', path, 'index.html'), 'utf8')
  const short = '# A short note\n\nDescription.\n\nBody without sections.'
  await guide('100-note', short)
  await guide('11-second', '# Second\n\nAnother description.\n\n## Shared\n\n![Other](chart.svg)')
  await guide('02-first', '# First & foremost\r\n\r\nFirst description.\r\n\r\n## Shared\r\n\r\n![One](chart.svg)\r\n\r\n[Next](../second/#shared)')
  await writeFile(join(cwd, 'guides/02-first/bookmarks.json'), '{"shared":["old-heading"]}')
  run('blood', 'run', '--frozen')
  run(process.execPath, join(site, 'diagrams/build.mjs'), cwd)
  run('python3', 'check.py')
  const home = await readPage('')
  assert.deepEqual([...home.matchAll(/class="number">([0-9]+)</g)].map(m => m[1]), ['02', '11', '100'])
  assert.match(home, /First &amp; foremost/)
  const first = await readPage('first')
  assert.match(first, /name="description" content="First description\."/)
  assert.equal(first.match(/href="#shared"/g).length, 2)
  assert.doesNotMatch(await readPage('note'), /<nav/)
  const image = html => html.match(/<img [^>]*src="([^"]+)"/)[1]
  const second = await readPage('second')
  assert.notEqual(image(first), image(second))
  assert.match(first, /id="old-heading"/)
  assert.doesNotMatch(second, /old-heading/)
  assert.match(first, /href="\.\.\/second\/#shared"/)
  await checkNavigation(t, cwd)
  await writeFile(join(cwd, 'dist/first/index.html'), first.replace('../second/#shared', '../second/#old-heading'))
  assert.throws(() => run('python3', 'check.py'), /old-heading/)

  for (const conflict of ['03-first', '02-other']) {
    await guide(conflict, short)
    assert.throws(() => run('blood', 'run', '--frozen'), /Duplicate guide number or URL/)
    await rm(join(cwd, 'guides', conflict), { recursive: true })
  }
})

async function checkNavigation(t, cwd) {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const errors = []
  const fetched = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('https://example.test/nGuides/**', route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().resourceType() === 'fetch') fetched.push(path)
    const file = path.slice('/nGuides/'.length) + (path.endsWith('/') ? 'index.html' : '')
    return route.fulfill({ path: join(cwd, 'dist', file) })
  })
  await page.goto('https://example.test/nGuides/')
  const search = page.getByRole('searchbox')
  await search.fill('missing')
  assert(await page.locator('#empty').isVisible())
  await search.fill('short')
  assert.equal(await page.locator('.row:visible').count(), 1)
  const done = page.waitForEvent('requestfinished', req => req.resourceType() === 'fetch', { timeout: 5000 })
  await page.getByRole('link', { name: /short/ }).focus()
  await done
  assert.deepEqual(fetched, ['/nGuides/note/'])
  await search.press('Enter')
  await page.waitForURL('https://example.test/nGuides/note/')
  assert.deepEqual(errors, [])
}
