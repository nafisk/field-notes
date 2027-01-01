import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { chromium } from 'playwright-core'
import { renderGuide } from './render.mjs'

let browser
before(async () => { browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true }) })
after(async () => { await browser?.close() })
const render = (html, source, assets) =>
  renderGuide(browser, html, { source, assets, assetUrl: '/field-notes/assets/' })

test('render source files and fences without changing escaped examples', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'field-notes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'lookup.mmd'), 'flowchart LR\n A[Tokens] --> B[Vectors]')
  const original = '<pre><code class="language-text">&lt;img src="literal.mmd"&gt;</code></pre>'
  const html = '<article><p><img src="lookup.mmd" alt="Look &amp; learn" /></p>' +
    '<pre><code class="language-mermaid">sequenceDiagram\n accTitle: Greeting\n Alice-&gt;&gt;Bob: Hello\n</code></pre>' +
    original + '</article>'
  const result = await render(html, dir, dir)
  assert.ok(result.includes(original))
  assert.ok(result.includes('<figcaption>Look &amp; learn</figcaption>'))
  assert.ok(result.includes('alt="Greeting"'))
  const images = result.match(/<img [^>]+>/g)
  assert.match(images[0], /loading="eager"/)
  assert.match(images[0], /fetchpriority="high"/)
  assert.match(images[1], /loading="lazy"/)
  assert.doesNotMatch(images[1], /fetchpriority/)
  assert.doesNotMatch(result, /language-mermaid|lookup\.mmd|<script/)
  const files = (await readdir(dir)).filter(name => name.endsWith('.svg'))
  assert.equal(files.length, 2)
  for (const file of files) {
    assert.ok(result.includes('/field-notes/assets/' + file))
    assert.match(await readFile(join(dir, file), 'utf8'), /<svg /)
  }
})

test('reject paths outside the guide', async () => {
  await assert.rejects(render('<article><img src="../outside.mmd" alt="Example"></article>', '.', '.'), /local diagram filename/)
})

test('malformed drawings fail the build', async () => {
  const html = '<article><pre><code class="language-excalidraw">{}</code></pre></article>'
  await assert.rejects(render(html, '.', '.'), /Cannot render code block/)
})

test('emit native math and preserve currency and literal examples', async () => {
  const html = String.raw`<article><p>Pay $5 or $10 for $x^2$ and $\sqrt{d}$.</p>
    <p>$$a &lt; b$$</p><pre><code class="language-math">\frac{1}{2}</code></pre>
    <p><code>$x$</code></p><pre><code>$$y$$</code></pre></article>`
  const result = await render(html, '.', '.')
  assert.equal(result.match(/<math /g).length, 4)
  assert.equal(result.match(/display="block"/g).length, 2)
  assert.match(result, /Pay \$5 or \$10 for /)
  assert.match(result, /<msqrt>/)
  assert.match(result, /<mfrac>/)
  assert.ok(result.includes('<code>$x$</code>') && result.includes('<code>$$y$$</code>'))
  assert.doesNotMatch(result, /<script|language-math/)
  await assert.rejects(render('<article><p>$\\badCommand$</p></article>', '.', '.'), /Undefined control sequence/)
})

test('choose a local mobile SVG only when supplied and reserve both aspect ratios', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'field-notes-svg-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const name of ['one', 'one-mobile', 'two']) {
    const dims = name === 'one-mobile' ? '320 450' : '680 240'
    await writeFile(join(dir, name + '.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims}"/>`)
  }
  const html = '<article><p><img src="one.svg" alt="A"></p><p><img src="two.svg" alt="B"></p></article>'
  const result = await render(html, dir, dir)
  assert.equal(result.match(/<picture>/g).length, 1)
  assert.match(result, /<source media="\(max-width: 599px\)" srcset="\/field-notes\/assets\/diagram\.[a-f0-9]{12}\.svg" width="320" height="450">/)
  assert.match(result, /<figure><img alt="B" [^>]*width="680" height="240"/)
})

test('preserve formatting in figure captions and definition lists', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'field-notes-labels-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'test.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 240"/>')
  const html = '<article><p><img src="test.svg" alt="Figure 1A. Description"></p>' +
    '<p><em>Figure 1A.</em> The <code>KV</code> cache.</p><p>In Figure 1A, we see a cache.</p>' +
    '<p>Key (<code>K</code>)\n: The <a href="#key">key</a>.</p><p>Value\n: A vector.</p></article>'
  const result = await render(html, dir, dir)
  assert.ok(result.includes('<figcaption><em>Figure 1A.</em> The <code>KV</code> cache.</figcaption></figure>'))
  assert.ok(result.includes('<p>In Figure 1A, we see a cache.</p>'))
  assert.ok(result.includes('<dl><dt>Key (<code>K</code>)</dt><dd>The <a href="#key">key</a>.</dd><dt>Value</dt><dd>A vector.</dd></dl>'))
  await assert.rejects(render(html.replace('1A.</em>', '2B.</em>'), dir, dir), /Cannot render test.svg/)
})
