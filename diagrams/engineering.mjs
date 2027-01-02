// Local prototype. Serve only built Field Notes pages and one fixed read-only feed.
import { createServer } from 'node:http'
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const site = join(import.meta.dirname, '..')
const cache = join(site, 'target/engineering.json')
const publishers = JSON.parse(await readFile(join(site, 'assets/publishers.json'), 'utf8'))

function articleURL(source, url) {
  const {articles, feed} = publishers[source]
  const link = new URL(url, feed || articles)
  if (link.protocol !== 'https:' || link.username || link.password || !link.href.startsWith(articles))
    throw Error('Unexpected article URL')
  if (feed) return link.href
  if (!/^\/[a-z]+\/[\w-]+\/?$/.test(link.pathname)) throw Error('Unexpected article path')
  return link.origin + link.pathname.replace(/\/$/, '') + (source === 'Anthropic' ? '' : '/')
}

function article(source, title, url, date) {
  if (!title.trim() || !date) throw Error('Missing article metadata')
  const day = new Date(date).toISOString().slice(0,10)
  return {source, date:day, title:title.trim().replace(/\s*\u2014\s*/g, ', '), url:articleURL(source, url)}
}

async function download(url) {
  const response = await fetch(url, {signal:AbortSignal.timeout(9000), redirect:'error'})
  if (!response.ok) throw Error('Publisher returned ' + response.status)
  return response.text()
}

async function anthropic(browser) {
  const page = await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(8000)
  await page.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== new URL(publishers.Anthropic.listing).origin || ['font','image','media'].includes(request.resourceType())) return route.abort()
    return route.continue()
  })
  await page.goto(publishers.Anthropic.listing, {waitUntil:'domcontentloaded'})
  const rows = page.locator('main [data-listing-row]')
  await page.locator('li[data-listing-row]').first().waitFor({state:'attached'})
  const total = Number(await page.locator('main [data-listing-state]').first().textContent())
  if (!total) throw Error('Missing article count')
  while (await rows.count() < total) {
    const count = await rows.count()
    await page.getByRole('button', {name:'See more'}).click()
    await rows.nth(count).waitFor({state:'attached'})
  }
  const items = await rows.evaluateAll(nodes => nodes.map(row => [
    row.querySelector('a').textContent, row.querySelector('a').href, row.querySelector('time').textContent
  ]))
  if (items.length !== total) throw Error('Incomplete article list')
  return items.map(item => article('Anthropic', ...item))
}

// Parse XML on a blank page in the browser already used for the Anthropic listing.
export function parseFeed(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Invalid feed XML')
  const atom = doc.documentElement.localName === 'feed'
  return [...doc.querySelectorAll(atom ? 'feed > entry' : 'channel > item')].map(entry => {
    const field = key => entry.querySelector(key)?.textContent.trim()
    const url = atom ? entry.querySelector('link[rel="alternate"],link:not([rel])')?.getAttribute('href') : field('link')
    if (!url) throw Error('Missing article link')
    return [field('title'), url, field('pubDate') || field('published') || field('updated') || field('dc\\:date')]
  })
}

export function mergeFeed(previous, fresh) {
  if (!fresh.length) throw Error('Empty feed')
  const articles = new Map()
  for (const post of [...previous, ...fresh]) {
    const key = post.url.replace(/\/$/, '')
    articles.set(key, {...post, url:articles.get(key)?.url || post.url})
  }
  return [...articles.values()]
}

async function readFeed(browser, source, saved) {
  const xml = await download(publishers[source].feed)
  const page = await browser.newPage()
  try {
    const items = await page.evaluate(parseFeed, xml)
    const fresh = items.map(item => article(source, ...item))
    return mergeFeed(saved.filter(post => post.source === source), fresh)
  } finally {
    await page.close()
  }
}

async function baseten(saved) {
  const html = await download(publishers.Baseten.listing)
  // The category page embeds the full archive, including rows behind Load more.
  const resources = []
  for (const [,chunk] of html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)) {
    for (const line of JSON.parse(chunk)[1].split('\n')) {
      if (!line.includes('"resources":[')) continue
      JSON.parse(line.slice(line.indexOf(':') + 1), (key, value) => {
        if (key === 'resources') resources.push(...value.filter(p => p.categories?.includes('ai-engineering')))
        return value
      })
    }
  }
  const dates = new Map(saved.map(p => [p.url,p.date]))
  const posts = []
  for (const {title,href} of resources) {
    const url = articleURL('Baseten', href)
    let date = dates.get(url)
    if (!date) {
      const text = await download(url)
      date = text.match(/<meta property="article:published_time" content="([\d-]+)T/)?.[1]
      if (!date) throw Error('Missing publication date')
    }
    posts.push(article('Baseten', title, href, date))
  }
  return posts
}

export async function combine(saved, readers) {
  const stale = []
  const groups = []
  const queue = Object.entries(readers)
  async function fetchOne([source, read]) {
    const previous = saved.filter(post => post.source === source)
    try {
      const fresh = await read()
      if (!fresh.length || new Set(fresh.map(p => p.url)).size !== fresh.length || fresh.length < previous.length)
        throw Error('Incomplete list')
      return fresh
    } catch (error) {
      console.warn(source, error.message)
      stale.push(source)
      return previous
    }
  }
  // Limit simultaneous requests and XML parsing pages as publishers are added.
  for (let i = 0; i < queue.length; i += 6) {
    groups.push(...await Promise.all(queue.slice(i, i + 6).map(fetchOne)))
  }
  return {posts:groups.flat().sort((a,b) => b.date.localeCompare(a.date)), stale}
}

async function update(saved) {
  const browser = await chromium.launch({channel:'chrome', chromiumSandbox:true})
  try {
    const listings = {Anthropic:() => anthropic(browser), Baseten:() => baseten(saved)}
    const readers = Object.create(null)
    for (const [name, publisher] of Object.entries(publishers)) {
      readers[name] = publisher.feed ? () => readFeed(browser, name, saved) : listings[name]
    }
    const result = await combine(saved, readers)
    if (JSON.stringify(result.posts) !== JSON.stringify(saved)) {
      await mkdir(join(site,'target'), {recursive:true})
      await writeFile(cache + '.tmp', JSON.stringify(result.posts))
      await rename(cache + '.tmp', cache)
    }
    return result
  } finally {
    await browser.close()
  }
}

if (import.meta.main) {
  const address = '127.0.0.1:4178'
  const types = {js:'text/javascript',html:'text/html',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml',txt:'text/plain'}
  let saved = JSON.parse(await readFile(cache,'utf8').catch(() => readFile(join(site,'assets/engineering.json'),'utf8')))
  let pending
  createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    if (req.headers.host !== address || req.method !== 'GET' || (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate')) {
      return res.writeHead(403).end()
    }
    const path = req.url.split('?')[0]
    try {
      if (path === '/field-notes/engineering/posts.json') {
        if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return res.writeHead(403).end()
        pending ??= update(saved).finally(() => {pending = null})
        const result = await pending
        saved = result.posts
        return res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify(result))
      }
      if (!/^\/field-notes\/(?:[a-z0-9-]+\/|[a-z0-9-]+\.html|sw\.js|assets\/[\w.-]+)?$/.test(path)) return res.writeHead(404).end()
      const file = path.slice('/field-notes/'.length) + (path.endsWith('/') ? 'index.html' : '')
      const body = await readFile(join(site,'dist',file))
      res.writeHead(200, {'Content-Type':types[file.split('.').pop()] || 'application/octet-stream'}).end(body)
    } catch (error) {
      console.warn(error.message)
      res.writeHead(error.code === 'ENOENT' ? 404 : 502).end()
    }
  }).listen(4178,'127.0.0.1', () => console.log('http://' + address + '/field-notes/'))
}
