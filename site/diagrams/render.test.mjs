import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { render } from './render.mjs'

test('render source files and fences without changing escaped examples', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nguides-'))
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
  assert.equal(result.match(/loading="lazy"/g).length, 2)
  assert.doesNotMatch(result, /language-mermaid|lookup\.mmd|<script/)
  const files = (await readdir(dir)).filter(name => name.endsWith('.svg'))
  assert.equal(files.length, 2)
  for (const file of files) {
    assert.ok(result.includes('/nGuides/assets/' + file))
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
