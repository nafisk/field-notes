import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { httpError, reason, report, retry } from './refresh.mjs'
import { combine, parseFeed, mergeFeed, summarize } from './engineering.mjs'

test('a partial or failed listing retains its cached articles independently', async () => {
  const old = {source:'A', url:'a', date:'2025-01-01'}
  const second = {source:'A', url:'b', date:'2025-03-01'}
  const fresh = {source:'B', url:'c', date:'2026-01-01'}
  const readers = {B:async () => [fresh]}
  for (const fail of [async () => { throw Error('Offline') }, async () => [old], async () => [old,old]]) {
    const data = await combine([old,second], {...readers, A:fail})
    assert.deepEqual(data.stale, ['A'])
    assert.deepEqual(data.posts, [fresh,second,old])
  }
})

test('RSS and Atom preserve older entries when the publisher rotates its feed', async t => {
  const browser = await chromium.launch({channel:'chrome', chromiumSandbox:true})
  t.after(() => browser.close())
  const page = await browser.newPage()
  const rss = '<rss><channel><item><title>A &amp; B</title><link>https://example.org/a</link><pubDate>2026-11-01</pubDate></item></channel></rss>'
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A &amp; B</title><link rel="self" href="metadata"/><link href="https://example.org/a"/><updated>2026-11-01</updated></entry></feed>'
  for (const feed of [rss, atom]) {
    assert.deepEqual(await page.evaluate(parseFeed, feed), [['A & B','https://example.org/a','2026-11-01']])
  }
  await assert.rejects(page.evaluate(parseFeed, '<rss>'), /Invalid feed/)
  const older = {url:'https://example.org/old/'}
  const newer = {url:'https://example.org/a'}
  const edited = {url:'https://example.org/a/',title:'Edited'}
  assert.deepEqual(mergeFeed([older,newer],[edited]), [older,{...edited,url:newer.url}])
  assert.throws(() => mergeFeed([older],[]), /Empty feed/)
})

test('the directory uses unique public feeds and only three initial selections', async () => {
  const {publicURL} = await import('./feed.mjs')
  const directory = JSON.parse(await readFile(new URL('../assets/publishers.json', import.meta.url)))
  const names = Object.keys(directory)
  assert.deepEqual(names.filter(name => directory[name].default), ['Anthropic','Baseten','OpenAI'])
  const feeds = Object.values(directory).filter(source => source.feed).map(source => source.feed)
  assert.equal(new Set(feeds).size, feeds.length)
  assert.equal(feeds.length, names.length - 2)
  assert(feeds.every(url => publicURL(new URL(url))))
  for (const name of ['Shopify Engineering','Ramp Engineering','Spotify','AWS Architecture','Datadog Engineering']) {
    assert(directory[name].feed)
  }
  for (const url of ['http://example.org','https://localhost/', 'https://192.168.0.1', 'https://[::1]', 'https://example.org:8080']) {
    assert(!publicURL(new URL(url)))
  }
})

test('transient errors back off with jitter, respect retry limits and never log recovered attempts', async () => {
  const waits = []
  let calls = 0
  const errors = []
  const attempt = () => {
    calls++
    if (calls === 1) throw httpError(429, '2')
    if (calls === 2) throw Object.assign(Error(), {code:'ECONNRESET'})
    return [{source:'OpenAI',url:'a',date:'2027-01-01'}]
  }
  const readers = {OpenAI:() => retry(attempt, ms => waits.push(ms), () => 0.5)}
  const result = await combine([], readers, errors)
  assert.deepEqual(waits, [2250,500])
  assert.deepEqual(errors, [])
  assert.deepEqual(result.stale, [])
  assert.equal(result.posts.length, 1)
  for (const error of [httpError(403), httpError(429, '120'), Error('Private address')]) {
    await assert.rejects(retry(() => { throw error }, () => assert.fail('No retry expected')), error)
  }
})

test('one final error per failed publisher, cached posts retained, summary counts recovered sources', async () => {
  const post = {source:'Baseten',url:'a',date:'2026-12-01'}
  const errors = []
  let attempts = 0
  const result = await combine([post], {
    Baseten:() => retry(() => { attempts++; throw httpError(503) }, () => {}),
    Anthropic:() => { throw Error('page.evaluate: Error: Invalid feed XML\nstack with private data') },
    OpenAI:() => [{source:'OpenAI',url:'b',date:'2027-01-01'}]
  }, errors)
  assert.equal(attempts, 3)
  assert.deepEqual(errors.map(e => [e.publisher,e.error]).sort(), [['Anthropic','Invalid feed XML'],['Baseten','HTTP 503']])
  assert(errors.every(e => new Date(e.at).toISOString() === e.at))
  assert.equal(reason(Error('unexpected body with private data')), 'Unexpected refresh failure')
  assert.equal(summarize(result, ['OpenAI','Baseten'], 3), '1 refreshed (1 recovered) · 2 unavailable (1 with saved articles) · 2 article records')
})

test('history appends compact JSON lines and CI exports only the current failures', async t => {
  const dir = await mkdtemp(join(tmpdir(),'field-notes-history-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const file = join(dir,'feed-errors.jsonl')
  const first = {at:'2027-01-01T00:17:00Z',publisher:'OpenAI',error:'HTTP 503'}
  const second = {...first,at:'2027-01-01T04:17:00Z',error:'HTTP 429'}
  await report([first], '', {}, file)
  await report([], '', {}, file)
  await report([second], '', {}, file)
  assert.equal(await readFile(file, 'utf8'), JSON.stringify(first)+'\n'+JSON.stringify(second)+'\n')
  const output = join(dir,'output')
  await report([second], '', {GITHUB_OUTPUT:output})
  const [key,encoded] = (await readFile(output,'utf8')).trim().match(/^failures=(.+)$/)
  assert(key)
  assert.equal(Buffer.from(encoded,'base64').toString(), JSON.stringify(second)+'\n')
})
