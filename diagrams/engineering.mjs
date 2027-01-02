// Refresh a static archive at build time. The local preview only serves built files.
import { createServer } from 'node:http'
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { httpError, policy, reason, report, retry, RefreshError } from './refresh.mjs'
import { download, publicURL } from './feed.mjs'

const site = join(import.meta.dirname, '..')
const snapshot = join(site, 'dist/engineering/posts.json')
const cache = join(site, 'target/archive.json')
const history = join(site, 'target/feed-errors.jsonl')
const publishers = JSON.parse(await readFile(join(site, 'assets/publishers.json'), 'utf8'))

function articleURL(source, url) {
  const {articles, feed} = publishers[source]
  const link = new URL(url, feed || articles)
  if (link.protocol === 'http:') link.protocol = 'https:'
  if (!publicURL(link)) throw new RefreshError('Unexpected article URL')
  if (feed && publishers[source].also?.includes(link.hostname)) return link.href
  if (!link.href.startsWith(articles)) throw new RefreshError('Unexpected article URL')
  if (feed) return link.href
  if (!/^\/[a-z]+\/[\w-]+\/?$/.test(link.pathname)) throw new RefreshError('Unexpected article path')
  return link.origin + link.pathname.replace(/\/$/, '') + (source === 'Anthropic' ? '' : '/')
}

function article(source, title, url, date) {
  if (!title.trim() || !date) throw new RefreshError('Missing article metadata')
  const day = new Date(date).toISOString().slice(0,10)
  return {source, date:day, title:title.trim().replace(/\s*\u2014\s*/g, ', '), url:articleURL(source, url)}
}

function fetchText(url, timeout = policy.listingTimeout) {
  return retry(async () => {
    const response = await fetch(url, {signal:AbortSignal.timeout(timeout), redirect:'error'})
    if (!response.ok) throw httpError(response.status, response.headers.get('retry-after'))
    return response.text()
  })
}

async function anthropic(browser) {
  return retry(async () => {
    const page = await browser.newPage({serviceWorkers:'block'})
    try { return await readAnthropic(page) }
    finally { await page.close() }
  })
}

async function readAnthropic(page) {
  page.setDefaultTimeout(policy.listingTimeout)
  await page.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== new URL(publishers.Anthropic.listing).origin || ['font','image','media'].includes(request.resourceType())) return route.abort()
    return route.continue()
  })
  const response = await page.goto(publishers.Anthropic.listing, {waitUntil:'domcontentloaded'})
  if (!response.ok()) throw httpError(response.status(), response.headers()['retry-after'])
  const rows = page.locator('main [data-listing-row]')
  await page.locator('li[data-listing-row]').first().waitFor({state:'attached'})
  const total = Number(await page.locator('main [data-listing-state]').first().textContent())
  if (!total) throw new RefreshError('Missing article count')
  while (await rows.count() < total) {
    const count = await rows.count()
    await page.getByRole('button', {name:'See more'}).click()
    await rows.nth(count).waitFor({state:'attached'})
  }
  const items = await rows.evaluateAll(nodes => nodes.map(row => [
    row.querySelector('a').textContent, row.querySelector('a').href, row.querySelector('time').textContent
  ]))
  if (items.length !== total) throw new RefreshError('Incomplete article list')
  return items.map(item => article('Anthropic', ...item))
}

// Parse XML on a blank page in the browser already used for the Anthropic listing.
export function parseFeed(text) {
  if (/<!ENTITY/i.test(text)) throw Error('Unsupported XML entity declaration')
  const doc = new DOMParser().parseFromString(text.trimStart(), 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Invalid feed XML')
  const atom = doc.documentElement.localName === 'feed'
  return [...doc.querySelectorAll(atom ? 'feed > entry' : 'channel > item, RDF > item')].map(entry => {
    const field = key => [...entry.children].find(child => child.localName === key)?.textContent.trim()
    const url = atom ? entry.querySelector('link[rel="alternate"],link:not([rel])')?.getAttribute('href') : field('link')
    return [field('title'), url, field('pubDate') || field('published') || field('updated') || field('date')]
  })
}

export function mergeFeed(previous, fresh) {
  if (!fresh.length) throw new RefreshError('Empty feed')
  const articles = new Map()
  for (const post of [...previous, ...fresh]) {
    const key = post.url.replace(/\/$/, '')
    articles.set(key, {...post, url:articles.get(key)?.url || post.url})
  }
  return [...articles.values()]
}

async function readFeed(page, source, previous, validators, get) {
  const {feed} = publishers[source]
  const cached = previous.length ? validators[source] : null
  const headers = {}
  for (const key of ['If-None-Match','If-Modified-Since']) {
    if (cached?.feed === feed && cached[key]) headers[key] = cached[key]
  }
  const response = await retry(() => get(feed, headers, source))
  if (response.unchanged) {
    if (!previous.length) throw new RefreshError('No cached items for 304 response')
    return previous
  }
  const items = await page.evaluate(parseFeed, response.text)
  const fresh = []
  for (const [title, href, date] of items) {
    if (!href || !title || !date || !Number.isFinite(Date.parse(date)) || Date.parse(date) > Date.now() + 86400000) continue
    try {
      fresh.push(article(source, title.slice(0, 500), new URL(href, response.url), date))
    } catch { /* Ignore individual invalid links without dropping the feed. */ }
  }
  const merged = mergeFeed(previous, fresh)
  validators[source] = {feed, ...response.validators}
  return merged
}

async function baseten(saved) {
  const html = await fetchText(publishers.Baseten.listing)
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
      const text = await fetchText(url)
      date = text.match(/<meta property="article:published_time" content="([\d-]+)T/)?.[1]
      if (!date) throw new RefreshError('Missing publication date')
    }
    posts.push(article('Baseten', title, href, date))
  }
  return posts
}

export async function combine(saved, readers, errors = []) {
  const stale = []
  const groups = []
  const existing = new Map()
  for (const post of saved) {
    if (!existing.has(post.source)) existing.set(post.source, [])
    existing.get(post.source).push(post)
  }
  const queue = Object.entries(readers)
  async function fetchOne([source, read]) {
    const previous = existing.get(source) || []
    try {
      const fresh = await read(previous)
      if (!fresh.length || new Set(fresh.map(p => p.url)).size !== fresh.length || fresh.length < previous.length)
        throw new RefreshError('Incomplete list')
      return fresh
    } catch (error) {
      errors.push({at:new Date().toISOString(), publisher:source, error:reason(error)})
      stale.push(source)
      return previous
    }
  }
  let next = 0
  async function worker() {
    while (next < queue.length) {
      const i = next++
      groups[i] = await fetchOne(queue[i])
    }
  }
  await Promise.all(Array.from({length:policy.workers}, worker))
  return {posts:groups.flat().sort((a,b) => b.date.localeCompare(a.date)), stale:stale.sort()}
}

export async function update({posts, validators = {}}, get = (url, headers) => download(url, headers), errors = []) {
  const browser = await chromium.launch({channel:'chrome', chromiumSandbox:true})
  try {
    const parser = await browser.newPage({offline:true})
    const listings = {Anthropic:() => anthropic(browser), Baseten:() => baseten(posts)}
    const readers = Object.create(null)
    for (const [name, publisher] of Object.entries(publishers)) {
      readers[name] = publisher.feed ? old => readFeed(parser, name, old, validators, get) : listings[name]
    }
    const result = await combine(posts, readers, errors)
    return {...result, validators, updated:new Date().toISOString()}
  } finally {
    await browser.close()
  }
}

async function restore() {
  let prior
  if (process.env.GITHUB_ACTIONS) {
    const text = await fetchText('https://nafisk.github.io/field-notes/engineering/posts.json?build=' + Date.now(),
      policy.restoreTimeout)
    prior = JSON.parse(text)
  } else {
    try { prior = JSON.parse(await readFile(cache,'utf8')) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  if (prior === undefined) return {posts:JSON.parse(await readFile(join(site,'assets/engineering.json'),'utf8'))}
  if (!Array.isArray(prior?.posts) || !prior.posts.length || !Array.isArray(prior.stale)) throw new RefreshError('Invalid archive')
  return prior
}

export function summarize(result, previous, total) {
  const stale = new Set(result.stale)
  const recovered = previous.filter(name => !stale.has(name) && Object.hasOwn(publishers, name)).length
  const cached = new Set(result.posts.filter(p => stale.has(p.source)).map(p => p.source)).size
  return [total - stale.size + ' refreshed (' + recovered + ' recovered)',
    stale.size + ' unavailable (' + cached + ' with saved articles)', result.posts.length + ' article records'].join(' · ')
}

async function refresh() {
  await mkdir(join(site,'target'), {recursive:true})
  const errors = []
  let result, summary
  try {
    const prior = await restore()
    result = await update(prior, undefined, errors)
    summary = summarize(result, prior.stale || [], Object.keys(publishers).length)
  } catch (error) {
    errors.push({at:new Date().toISOString(), publisher:'Archive', error:reason(error)})
    throw Error('Archive refresh failed: ' + reason(error))
  } finally {
    await report(errors, summary, process.env, history)
  }
  if (result.stale.length === Object.keys(publishers).length) throw Error('No sources available. Retaining the last published archive.')
  await writeFile(cache + '.tmp', JSON.stringify(result))
  await rename(cache + '.tmp', cache)
  await writeFile(snapshot, JSON.stringify(result))
}

const main = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (main && process.argv[2] === '--refresh') {
  try { await refresh() }
  catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
} else if (main) {
  const address = '127.0.0.1:4178'
  const types = {js:'text/javascript',html:'text/html',woff2:'font/woff2',png:'image/png',svg:'image/svg+xml',txt:'text/plain',json:'application/json'}
  createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    if (req.headers.host !== address || req.method !== 'GET' || (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate')) {
      return res.writeHead(403).end()
    }
    const path = req.url.split('?')[0]
    try {
      if (!/^\/field-notes\/(?:engineering\/posts\.json|[a-z0-9-]+\/|[a-z0-9-]+\.html|sw\.js|assets\/[\w.-]+)?$/.test(path)) return res.writeHead(404).end()
      const file = path.slice('/field-notes/'.length) + (path.endsWith('/') ? 'index.html' : '')
      const body = await readFile(join(site,'dist',file))
      res.writeHead(200, {'Content-Type':types[file.split('.').pop()] || 'application/octet-stream'}).end(body)
    } catch (error) {
      console.warn(error.message)
      res.writeHead(error.code === 'ENOENT' ? 404 : 502).end()
    }
  }).listen(4178,'127.0.0.1', () => console.log('http://' + address + '/field-notes/'))
}
