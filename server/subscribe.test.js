import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createStore } from './store.js'
import { createRedisStore } from './redis-store.js'
import { createSubscribeHandler, normaliseEmail } from './subscribe.js'

const dir = mkdtempSync(path.join(tmpdir(), 'hiqo-'))
const store = createStore(dir)
const server = createServer(createSubscribeHandler(store))
await new Promise((r) => server.listen(0, r))
const url = `http://localhost:${server.address().port}/`
const post = (body, headers = {}) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body })

after(() => {
  server.close()
  store.close()
  rmSync(dir, { recursive: true, force: true })
})

test('validates and normalises addresses', () => {
  assert.equal(normaliseEmail('  A.B+c@Example.CO.uk '), 'a.b+c@example.co.uk')
  for (const bad of ['', 'a', 'a@b', 'a@b.', 'a b@c.com', 'a@-c.com', 'a..b@c.com', null, `${'x'.repeat(65)}@c.com`])
    assert.equal(normaliseEmail(bad), null, String(bad))
})

test('stores once, encrypted, and replies the same to a duplicate', async () => {
  const first = await post('{"email":"One@example.com"}')
  const second = await post('{"email":"one@example.com "}')
  assert.equal(first.status, 200)
  assert.equal(await first.text(), await second.text())
  assert.deepEqual((await store.all()).map((s) => s.email), ['one@example.com'])
  for (const f of ['subscribers.db', 'subscribers.db-wal'])
    assert.ok(!readFileSync(path.join(dir, f)).includes('one@example.com'))
})

test('rejects bad input, then rate limits', async () => {
  assert.equal((await fetch(url)).status, 405)
  assert.equal((await post('{"email":"nope"}')).status, 422)
  assert.equal((await post('{bad')).status, 400)
  assert.equal((await post(JSON.stringify({ email: 'x'.repeat(4000) }))).status, 413)
  assert.equal((await post('{"email":"x@example.com"}', { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await post('{"email":"bot@example.com","company":"spam"}')).status, 200)
  assert.equal((await store.all()).length, 1)
  let status
  for (let i = 0; i < 6; i++) status = (await post('{"email":"two@example.com"}')).status
  assert.equal(status, 429)
})

test('serverless function stores once in Redis, encrypted', async () => {
  const hash = new Map()
  const redis = createServer(async (req, res) => {
    let raw = ''
    for await (const c of req) raw += c
    const [cmd, , field, value] = JSON.parse(raw)
    const result = cmd === 'HSETNX' ? (hash.has(field) ? 0 : (hash.set(field, value), 1)) : [...hash.values()]
    res.end(JSON.stringify({ result }))
  })
  await new Promise((r) => redis.listen(0, r))
  const config = { url: `http://localhost:${redis.address().port}`, token: 't' }
  const { POST, GET } = await import('../api/subscribe.js')
  const call = (body) => POST(new Request('http://x/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }))

  assert.equal((await call('{"email":"a@example.com"}')).status, 503) // refuses instead of losing the address
  Object.assign(process.env, { KV_REST_API_URL: config.url, KV_REST_API_TOKEN: 't', HIQO_SECRET: 's'.repeat(32) })
  assert.equal((await call('{"email":"a@example.com"}')).status, 200)
  assert.equal((await call('{"email":"A@example.com"}')).status, 200)
  assert.equal((await call('{"email":"nope"}')).status, 422)
  assert.equal((await GET(new Request('http://x/api/subscribe'))).status, 405)
  assert.equal(hash.size, 1)
  assert.ok(![...hash.values()][0].includes('example.com'))
  assert.deepEqual((await createRedisStore(config).all()).map((s) => s.email), ['a@example.com'])
  redis.close()
})
