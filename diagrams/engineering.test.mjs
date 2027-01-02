import test from 'node:test'
import assert from 'node:assert/strict'
import { combine } from './engineering.mjs'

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
