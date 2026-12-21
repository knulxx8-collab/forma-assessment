import { test } from 'node:test'
import assert from 'node:assert/strict'
import entry from '../hosting/netlify/functions/forma.mjs'

const origin = 'https://app.example'
const request = (path, method = 'POST', headers = {}) =>
  new Request(origin + path, {
    method,
    headers: { origin, 'content-type': 'application/json', ...headers },
    body: method === 'GET' ? undefined : '{}',
  })

test('entry rejects unrelated routes, cross-site writes and excessive payloads before forwarding', async (t) => {
  const spy = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('no network expected')
  })
  for (const [req, code] of [
    [request('/api/other'), 404],
    [request('/api/assessment/steps/6', 'PUT'), 404],
    [request('/api/sessions', 'POST', { origin: 'https://other.example' }), 403],
    [request('/pay', 'POST', { 'sec-fetch-site': 'cross-site' }), 403],
    [new Request(origin + '/api/sessions', { method: 'POST', body: ' '.repeat(8193) }), 413],
  ])
    assert.equal((await entry(req)).status, code)
  assert.equal(spy.mock.callCount(), 0)
})
test('entry uses one service, restricts headers, preserves anonymous session and response privacy', async (t) => {
  const cookie = 'forma=' + 'a'.repeat(64)
  const setCookie = cookie + '; Secure; HttpOnly; Path=/; SameSite=Lax'
  const forwarded = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ sessionId: 'test' }, { status: 201, headers: { 'set-cookie': setCookie } }),
  )
  const r = await entry(
    request('/api/sessions?unused=yes', 'POST', {
      cookie: 'other=ignore; ' + cookie,
      authorization: 'unused',
    }),
  )
  const [url, opts] = forwarded.mock.calls[0].arguments
  assert.equal(url, 'https://forma-one-silk.vercel.app/api/sessions')
  assert.equal(opts.headers.get('origin'), new URL(url).origin)
  assert.equal(opts.headers.get('cookie'), cookie)
  assert.equal(opts.headers.has('authorization'), false)
  assert.equal(opts.redirect, 'error')
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('set-cookie'), setCookie)
  assert.match(r.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await r.json(), { sessionId: 'test' })
})
test('payment takes only its own authorization, backend errors stay JSON', async (t) => {
  const forwarded = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { code: 'INVALID_PROOF' } }, { status: 403 }),
  )
  const r = await entry(
    request('/pay', 'POST', { cookie: 'forma=' + 'a'.repeat(64), authorization: 'Bearer sample' }),
  )
  const [, opts] = forwarded.mock.calls[0].arguments
  assert.equal(opts.headers.has('cookie'), false)
  assert.equal(opts.headers.get('authorization'), 'Bearer sample')
  assert.equal(r.status, 403)
  assert.equal((await r.json()).error.code, 'INVALID_PROOF')
  forwarded.mock.mockImplementation(async () => new Response('<h1>unavailable</h1>'))
  assert.equal((await entry(request('/api/assessment', 'GET'))).status, 503)
})
