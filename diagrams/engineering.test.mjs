import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { combine, parseFeed, mergeFeed } from './engineering.mjs'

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
