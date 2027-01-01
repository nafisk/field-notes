import { createHash } from 'node:crypto'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import mermaid from 'mermaid'

mermaid.initialize({
  securityLevel: 'strict', htmlLabels: false, theme: 'dark',
  themeVariables: {
    mainBkg: '#202a34', nodeBorder: '#99ceff', nodeTextColor: '#ededed',
    lineColor: '#99ceff', fontSize: '18px', dropShadow: 'none',
  },
})

// Blood has already parsed the Markdown. Work on inert HTML so quoted examples
// stay literal and none of the page's scripts or assets need to run.
function prepareArticle({ html, bookmarks, local }) {
  window.guide = new DOMParser().parseFromString(html, 'text/html')
  // A file URL must name the generated document, including in Markdown links.
  if (local) {
    for (const link of guide.querySelectorAll('a[href^="../"]')) {
      const href = link.getAttribute('href')
      link.setAttribute('href', href.replace(/^(\.\.\/(?:[a-z0-9-]+\/)?)(?=[?#]|$)/, '$1index.html'))
    }
  }
  for (const [id, aliases] of Object.entries(bookmarks)) {
    const heading = guide.getElementById(id)
    if (!heading?.matches('article h2, article h3') || !Array.isArray(aliases)) {
      throw Error('Invalid bookmark target: ' + id)
    }
    const anchors = aliases.map(alias => {
      if (typeof alias !== 'string' || !/^[a-z0-9-]+$/.test(alias)) throw Error('Invalid bookmark: ' + alias)
      const anchor = guide.createElement('span')
      anchor.id = alias
      return anchor
    })
    heading.prepend(...anchors)
  }
  // GFM leaves a term and its colon-prefixed definition in one paragraph.
  for (const p of guide.querySelectorAll('article > p')) {
    const separator = [...p.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.data.includes('\n: '))
    if (!separator) continue
    const term = guide.createElement('dt')
    const definition = guide.createElement('dd')
    const tail = separator.splitText(separator.data.indexOf('\n: '))
    tail.deleteData(0, 3)
    while (p.firstChild !== tail) term.append(p.firstChild)
    definition.append(...p.childNodes)
    let list = p.previousElementSibling
    if (list?.tagName !== 'DL') {
      list = guide.createElement('dl')
      p.before(list)
    }
    list.append(term, definition)
    p.remove()
  }
  // Each level-three heading in the appendix starts an independent disclosure.
  const appendix = guide.querySelector('article > h2#appendix')
  let panel
  let letter = 0
  for (let item = appendix?.nextElementSibling; item && item.tagName !== 'H2';) {
    const next = item.nextElementSibling
    if (item.tagName === 'H3') {
      panel = guide.createElement('details')
      panel.className = 'reference'
      const summary = guide.createElement('summary')
      summary.dataset.letter = String.fromCharCode(65 + letter++)
      item.before(panel)
      summary.append(item)
      panel.append(summary)
    } else if (panel) {
      panel.append(item)
    }
    item = next
  }
  for (const section of guide.querySelectorAll('details.reference')) {
    const count = section.querySelectorAll(':scope > dl > dt, :scope > table > tbody > tr').length
    if (count) {
      const total = guide.createElement('small')
      total.textContent = count
      section.firstElementChild.append(total)
    }
  }
  window.blocks = [...guide.querySelectorAll(
    'article img[src$=".svg"], article img[src$=".mmd"], article img[src$=".mermaid"], article img[src$=".excalidraw"], ' +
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

function typeset() {
  function formula(tex, displayMode) {
    const container = guide.createElement('template')
    container.innerHTML = katex.renderToString(tex, {
      output: 'mathml', displayMode, trust: false, throwOnError: true, maxSize: 20,
    })
    return container.content.firstElementChild
  }
  for (const code of guide.querySelectorAll('article pre > code.language-math')) {
    code.parentElement.replaceWith(formula(code.textContent.trim(), true))
  }
  const walker = guide.createTreeWalker(guide.querySelector('article'), NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.data.includes('$') && !node.parentElement.closest('code, pre, math, script, style')) nodes.push(node)
  }
  for (const node of nodes) {
    // For expressions with Markdown punctuation or line breaks, use a math fence.
    const pattern = /\$\$([^$]+)\$\$|\$(?![\s$])([^$\n]*?[^\s$])\$(?!\d)/g
    const parts = []
    let start = 0
    for (const match of node.data.matchAll(pattern)) {
      parts.push(node.data.slice(start, match.index), formula(match[1] ?? match[2], !!match[1]))
      start = match.index + match[0].length
    }
    if (parts.length) node.replaceWith(...parts, node.data.slice(start))
  }
}

// Work on the finished article so math, diagrams and code stay intact.
function linkGlossary() {
  const panel = guide.querySelector('details.reference:has(> summary > :is(#glossary-of-terms, #glossary))')
  if (!panel) return
  const terms = new Map()
  for (const term of panel.querySelectorAll(':scope > dl > dt')) {
    const names = term.textContent.split(/,\s*(?:and\s+)?|\s+and\s+/i)
    const slug = names[0].split('(')[0].trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
    const id = 'glossary-' + slug
    if (!slug || guide.getElementById(id)) continue
    term.id = id
    term.tabIndex = -1
    // Leave trailing section references like "([Overview](#overview))" in the appendix.
    const definition = term.nextElementSibling
    const body = guide.createRange()
    body.selectNodeContents(definition)
    if (definition.lastChild?.data === ')') {
      let link = definition.lastChild.previousSibling
      while (link?.matches?.('a[href^="#"]')) {
        const before = link.previousSibling
        if (before?.data?.endsWith(' (')) body.setEnd(before, before.length - 2)
        if (before?.data !== ', ') break
        link = before.previousSibling
      }
    }
    const content = guide.createElement('span')
    content.className = 'glossary-definition'
    body.surroundContents(content)
    for (const name of names) {
      // Parenthesized expansions share a link. Skip single-letter notation.
      const aliases = name.split(/[()]/).map(s => s.trim().toLowerCase()).filter(s => s.length > 1)
      for (const alias of aliases) {
        if (!terms.has(alias)) terms.set(alias, {id, name})
      }
    }
  }
  if (!terms.size) return
  const words = [...terms.keys()].sort((a, b) => b.length - a.length).map(RegExp.escape)
  const pattern = new RegExp('(?<![\\p{L}\\p{N}_])(' + words.join('|') + ')s?(?![\\p{L}\\p{N}_])', 'giu')
  const linked = new Set()
  const walker = guide.createTreeWalker(guide.querySelector('article'), NodeFilter.SHOW_TEXT)
  // Prefer explicit introductions such as bold terms or a definition label.
  // This keeps a casual mention of "values" from claiming the link for Value.
  const labels = []
  const prose = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    const parent = node.parentElement
    if (parent.closest('#appendix')) break
    if (parent.closest('p, li, dt, dd') && !parent.closest('a, code, pre, math, kbd, details, figure, table, blockquote')) {
      const group = parent.closest('strong, dt') ? labels : prose
      group.push(node)
    }
  }
  for (const node of [...labels, ...prose]) {
    const parts = []
    let start = 0
    for (const match of node.data.matchAll(pattern)) {
      const { id, name } = terms.get(match[1].toLowerCase())
      if (linked.has(name)) continue
      linked.add(name)
      const link = guide.createElement('a')
      link.className = 'glossary-link'
      link.href = '#' + id
      link.textContent = match[0]
      parts.push(node.data.slice(start, match.index), link)
      start = match.index + match[0].length
    }
    if (parts.length) node.replaceWith(...parts, node.data.slice(start))
  }
}

function insertFigure({ index, desktop, mobile, sketch }) {
  function parse({ svg }) {
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
    const box = root.viewBox?.baseVal
    if (root.localName !== 'svg' || !(box?.width > 0 && box.height > 0)) throw Error('Invalid SVG dimensions')
    return { root, box }
  }
  const { root, box } = parse(desktop)
  const node = blocks[index]
  const img = guide.createElement('img')
  img.alt = node.alt || root.querySelector('title')?.textContent ||
    (sketch ? 'Excalidraw diagram' : root.getAttribute('aria-roledescription') || 'Mermaid diagram')
  img.src = desktop.url
  img.width = Math.ceil(box.width)
  img.height = Math.ceil(box.height)
  img.loading = index === 0 ? 'eager' : 'lazy'
  if (index === 0) img.fetchPriority = 'high'
  img.decoding = 'async'
  let visual = img
  if (mobile) {
    const source = guide.createElement('source')
    const { box } = parse(mobile)
    source.media = '(max-width: 599px)'
    source.srcset = mobile.url
    source.width = Math.ceil(box.width)
    source.height = Math.ceil(box.height)
    visual = guide.createElement('picture')
    visual.append(source, img)
  }
  const parent = node.parentElement
  if (parent.tagName === 'PRE' || (parent.tagName === 'P' && parent.childNodes.length === 1)) {
    const figure = guide.createElement('figure')
    // Keep stable fragment links even as diagram content and asset hashes change.
    const src = node.getAttribute('src')
    if (node.closest('article[data-inference]') && /^fig-\d+[a-z]\.svg$/.test(src)) {
      figure.id = src.slice(0, -4)
    }
    figure.append(visual)
    const next = parent.nextElementSibling
    const label = next?.firstChild
    const caption = guide.createElement('figcaption')
    if (next?.tagName === 'P' && label?.tagName === 'EM' && /^Figure \d+[A-Z]?\.$/.test(label.textContent)) {
      if (node.alt?.startsWith('Figure ') && !node.alt.startsWith(label.textContent)) {
        throw Error('Caption does not match ' + node.alt)
      }
      caption.append(...next.childNodes)
      next.remove()
    } else if (node.alt) {
      const number = node.alt.match(/^Figure \d+[A-Z]?\./)?.[0]
      if (number) {
        const prefix = guide.createElement('em')
        prefix.textContent = number
        caption.append(prefix, node.alt.slice(number.length))
      } else {
        caption.textContent = node.alt
      }
      img.alt = root.querySelector('title')?.textContent || node.alt
    }
    if (caption.hasChildNodes()) figure.append(caption)
    parent.replaceWith(figure)
  } else {
    node.replaceWith(visual)
  }
}

// Bundle only the guide's own code. The cached page and the local file preview
// both keep the player, its styles and Blood's model data together.
async function addAnimations(page) {
  const { outputFiles } = await build({
    entryPoints: [join(import.meta.dirname, 'motion/player.js')],
    bundle: true, minify: true, write: false, outdir: '.', charset: 'utf8',
  })
  const css = outputFiles.find(file => file.path.endsWith('.css')).text
  const js = outputFiles.find(file => file.path.endsWith('.js')).text
  await page.evaluate(({ css, js }) => {
    const style = guide.createElement('style')
    style.textContent = css
    guide.head.append(style)
    const script = guide.createElement('script')
    script.textContent = js
    guide.body.append(script)
  }, { css, js })
}

export async function renderGuide(browser, html, { source, assets, assetUrl }) {
  async function read(name) {
    if (!/^[\w-]+\.(mmd|mermaid|excalidraw|svg)$/.test(name)) throw Error('Use a local diagram filename: ' + name)
    const path = join(source, name)
    if (!(await lstat(path)).isFile()) throw Error('Expected a regular file: ' + name)
    return readFile(path, 'utf8')
  }
  async function save(svg) {
    const hash = createHash('sha256').update(svg).digest('hex').slice(0, 12)
    const name = 'diagram.' + hash + '.svg'
    await writeFile(join(assets, name), svg)
    return { svg, url: assetUrl + name }
  }

  const bookmarks = join(source, 'bookmarks.json')
  let aliases = {}
  try {
    if (!(await lstat(bookmarks)).isFile()) throw Error('Expected a regular file: ' + bookmarks)
    aliases = JSON.parse(await readFile(bookmarks, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const page = await browser.newPage({ serviceWorkers: 'block' })
  try {
    // Only the bundled fonts may be requested. No third-party rendering service.
    await page.route('**/*', route => {
      const match = /^https:\/\/fonts\.invalid\/(fonts\/[\w-]+\/[\w-]+\.woff2)$/.exec(route.request().url())
      if (!match) return route.abort()
      const path = fileURLToPath(new URL('./node_modules/@excalidraw/excalidraw/dist/prod/' + match[1], import.meta.url))
      return route.fulfill({ path, headers: { 'Access-Control-Allow-Origin': '*' } })
    })
    const diagrams = await page.evaluate(prepareArticle, { html, bookmarks: aliases, local: assetUrl.startsWith('../') })
    if (html.includes('$') || html.includes('language-math')) {
      await page.addScriptTag({ path: fileURLToPath(new URL('./node_modules/katex/dist/katex.min.js', import.meta.url)) })
      await page.evaluate(typeset)
    }
    if (diagrams.some(d => d.sketch)) await loadExcalidraw(page)
    for (const [index, diagram] of diagrams.entries()) {
      const { src, sketch } = diagram
      const text = src ? await read(src) : diagram.text
      try {
        const native = src?.endsWith('.svg')
        let svg = text
        if (sketch) svg = await page.evaluate(exportDrawing, JSON.parse(text))
        else if (!native) svg = (await mermaid.render('diagram', text)).svg
        let mobile
        if (native) {
          const variant = await read(src.slice(0, -4) + '-mobile.svg').catch(error => {
            if (error.code !== 'ENOENT') throw error
          })
          if (variant !== undefined) mobile = await save(variant)
        }
        await page.evaluate(insertFigure, { index, desktop: await save(svg), mobile, sketch })
      } catch (error) {
        throw Error('Cannot render ' + (src ?? 'code block ' + (index + 1)), { cause: error })
      }
    }
    await page.evaluate(linkGlossary)
    if (await page.evaluate(() => !!guide.querySelector('article[data-inference]'))) await addAnimations(page)
    return await page.evaluate(() => '<!doctype html>' + guide.documentElement.outerHTML)
  } finally {
    await page.close()
  }
}
