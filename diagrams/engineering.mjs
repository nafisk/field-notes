// Local prototype. Serve only built Field Notes pages and one fixed read-only feed.
import { createServer } from 'node:http'
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const site = join(import.meta.dirname, '..')
const cache = join(site, 'target/engineering.json')
const origins = {Anthropic:'https://www.anthropic.com', OpenAI:'https://openai.com', Baseten:'https://www.baseten.co'}
const paths = {Anthropic:'/research/', OpenAI:'/index/', Baseten:'/blog/'}

function articleURL(source, url) {
  const link = new URL(url, origins[source])
  if (link.origin !== origins[source] || link.username || link.password || !link.pathname.startsWith(paths[source]) ||
      !/^\/[a-z]+\/[\w-]+\/?$/.test(link.pathname)) throw Error('Unexpected article')
  const path = link.pathname.replace(/\/$/, '') + (source === 'Anthropic' ? '' : '/')
  return link.origin + path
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
    if (url.origin !== origins.Anthropic || ['font','image','media'].includes(request.resourceType())) return route.abort()
    return route.continue()
  })
  await page.goto(origins.Anthropic + '/engineering?view=table', {waitUntil:'domcontentloaded'})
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

async function openai(browser) {
  const xml = await download(origins.OpenAI + '/news/engineering/rss.xml')
  const page = await browser.newPage()
  const items = await page.evaluate(text => {
    const feed = new DOMParser().parseFromString(text, 'application/xml')
    return [...feed.querySelectorAll('channel > item')].map(item =>
      ['title','link','pubDate'].map(key => item.querySelector(key).textContent))
  }, xml)
  return items.map(item => article('OpenAI', ...item))
}

async function baseten(saved) {
  const html = await download(origins.Baseten + '/blog/category/ai-engineering/')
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
  const groups = await Promise.all(Object.entries(readers).map(async ([source, read]) => {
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
  }))
  return {posts:groups.flat().sort((a,b) => b.date.localeCompare(a.date)), stale}
}

async function update(saved) {
  const browser = await chromium.launch({channel:'chrome', chromiumSandbox:true})
  try {
    const result = await combine(saved, {
      Anthropic:() => anthropic(browser), OpenAI:() => openai(browser), Baseten:() => baseten(saved)
    })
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
