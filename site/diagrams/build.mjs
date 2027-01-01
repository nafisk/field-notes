import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { render } from './render.mjs'

const site = resolve(import.meta.dirname, '..')
const page = join(site, 'dist/language-models/index.html')
const html = await readFile(page, 'utf8')
let output = await render(html, join(site, 'guides/01-language-models'), join(site, 'dist/assets'))
// Keep bookmarks from the shorter version of this guide working without JavaScript.
const previousSections = {
  'appendix': ['prerequisites-symbols-and-definitions'],
  'how-a-reply-is-generated': ['the-next-token'],
  'prefill-begins-text-tokens-and-embeddings': ['tokenization', 'embeddings'],
  'inside-one-transformer-block': ['attention', 'transformer-layers'],
  'choosing-the-first-token-logits-softmax-and-sampling': ['choosing-a-token'],
  'decode-generating-one-token-at-a-time': ['generating-the-response'],
}
for (const [section, bookmarks] of Object.entries(previousSections)) {
  const heading = `<h2 id="${section}">`
  const anchors = bookmarks.map(id => `<span id="${id}"></span>`).join('')
  output = output.replace(heading, heading + anchors)
}
output = output.replace('<h3 id="prerequisites">', '<h3 id="prerequisites"><span id="helpful-background-before-reading"></span>')
await writeFile(page, output)
