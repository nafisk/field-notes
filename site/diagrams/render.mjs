import { createHash } from 'node:crypto'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import mermaid from 'mermaid'
import { chromium } from 'playwright-core'

mermaid.initialize({
  securityLevel: 'strict', htmlLabels: false, theme: 'dark',
  themeVariables: {
    mainBkg: '#202a34', nodeBorder: '#99ceff', nodeTextColor: '#ededed',
    lineColor: '#99ceff', fontSize: '18px', dropShadow: 'none',
  },
})

// Blood has already parsed the Markdown. Work on inert HTML so quoted examples
// stay literal and none of the page's scripts or assets need to run.
function findDiagrams(html) {
  window.guide = new DOMParser().parseFromString(html, 'text/html')
  window.blocks = [...guide.querySelectorAll(
    'article img[src$=".mmd"], article img[src$=".mermaid"], article img[src$=".excalidraw"], ' +
    'article pre > code.language-mermaid, article pre > code.language-excalidraw'
  )]
  return blocks.map(node => {
    if (node.tagName === 'CODE') {
      return { sketch: node.classList.contains('language-excalidraw'), text: node.textContent }
    }
    const src = node.getAttribute('src')
    if (!node.alt.trim()) throw Error('Add alt text for ' + src)
    return { sketch: src.endsWith('.excalidraw'), src }
  })
}

async function loadExcalidraw(page) {
  const { outputFiles } = await build({
    stdin: { contents: 'export { exportToSvg } from "@excalidraw/excalidraw"', resolveDir: import.meta.dirname },
    bundle: true, write: false, minify: true, globalName: 'drawing',
  })
  await page.evaluate(() => { window.EXCALIDRAW_ASSET_PATH = 'https://fonts.invalid/' })
  await page.addScriptTag({ content: outputFiles[0].text })
}

async function exportDrawing(scene) {
  if (scene.type !== 'excalidraw' || !scene.elements?.some(e => !e.isDeleted)) {
    throw Error('Expected a nonempty Excalidraw scene')
  }
  const svg = await drawing.exportToSvg({
    elements: scene.elements.filter(e => !e.isDeleted), files: scene.files ?? {},
    appState: { ...scene.appState, exportEmbedScene: false }, exportPadding: 18,
  })
  return svg.outerHTML
}

function insertFigure({ index, svg, url, sketch }) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  const box = root.viewBox?.baseVal
  if (root.localName !== 'svg' || !(box?.width > 0 && box.height > 0)) throw Error('Invalid SVG dimensions')
  const node = blocks[index]
  const img = guide.createElement('img')
  img.alt = node.alt || root.querySelector('title')?.textContent ||
    (sketch ? 'Excalidraw diagram' : root.getAttribute('aria-roledescription') || 'Mermaid diagram')
  img.src = url
  img.width = Math.ceil(box.width)
  img.height = Math.ceil(box.height)
  img.loading = 'lazy'
  img.decoding = 'async'
  const parent = node.parentElement
  if (parent.tagName === 'PRE' || (parent.tagName === 'P' && parent.childNodes.length === 1)) {
    const figure = guide.createElement('figure')
    figure.append(img)
    if (node.alt) {
      const caption = guide.createElement('figcaption')
      caption.textContent = node.alt
      figure.append(caption)
    }
    parent.replaceWith(figure)
  } else {
    node.replaceWith(img)
  }
}

export async function render(html, source, assets) {
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    // Only the bundled fonts may be requested. No third-party rendering service.
    await page.route('**/*', route => {
      const match = /^https:\/\/fonts\.invalid\/(fonts\/[\w-]+\/[\w-]+\.woff2)$/.exec(route.request().url())
      if (!match) return route.abort()
      const path = fileURLToPath(new URL('./node_modules/@excalidraw/excalidraw/dist/prod/' + match[1], import.meta.url))
      return route.fulfill({ path, headers: { 'Access-Control-Allow-Origin': '*' } })
    })
    const diagrams = await page.evaluate(findDiagrams, html)
    if (!diagrams.length) return html
    if (diagrams.some(d => d.sketch)) await loadExcalidraw(page)
    for (const [index, diagram] of diagrams.entries()) {
      const { src, sketch } = diagram
      let text = diagram.text
      if (src) {
        if (!/^[\w-]+\.(mmd|mermaid|excalidraw)$/.test(src)) throw Error('Use a local diagram filename: ' + src)
        const path = join(source, src)
        if (!(await lstat(path)).isFile()) throw Error('Expected a regular file: ' + src)
        text = await readFile(path, 'utf8')
      }
      try {
        const svg = sketch ? await page.evaluate(exportDrawing, JSON.parse(text))
          : (await mermaid.render('diagram', text)).svg
        const hash = createHash('sha256').update(svg).digest('hex').slice(0, 12)
        const name = 'diagram.' + hash + '.svg'
        await page.evaluate(insertFigure, { index, svg, url: '/nGuides/assets/' + name, sketch })
        await writeFile(join(assets, name), svg)
      } catch (error) {
        throw Error('Cannot render ' + (src ?? 'code block ' + (index + 1)), { cause: error })
      }
    }
    return await page.evaluate(() => '<!doctype html>' + guide.documentElement.outerHTML)
  } finally {
    await browser.close()
  }
}
