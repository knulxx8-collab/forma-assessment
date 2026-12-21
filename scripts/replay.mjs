import assert from 'node:assert/strict'
const url = new URL(process.argv[2] || 'http://127.0.0.1:3000')
if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1') throw Error('HTTPS required')
const base = url.origin
const headers = { 'Content-Type': 'application/json' }
async function call(path, method = 'GET', data, init = headers) {
  const r = await fetch(base + path, {
    method,
    headers: init,
    redirect: 'error',
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(30000),
  })
  assert(r.ok, method + ' ' + path.split('/')[1] + ' failed: ' + r.status)
  if (path === '/api/sessions') headers.cookie = r.headers.get('set-cookie').split(';')[0]
  return r.json()
}
const { sessionId } = await call('/api/sessions', 'POST', {})
headers['X-Forma-Session'] = sessionId
try {
  let baseVersion = 0
  const steps = [
    { goal: 'lose' },
    { sex: 'f', age: 28 },
    { heightCm: 168, weightKg: 68 },
    { targetWeightKg: 63 },
    { activity: 'threeFour' },
  ]
  for (const [i, answers] of steps.entries()) {
    const result = await call('/api/assessment/steps/' + (i + 1), 'PUT', { baseVersion, answers })
    baseVersion = result.version
  }
  const { reportUrl } = await call('/api/assessment/submit', 'POST', { baseVersion })
  assert.equal(reportUrl, '/api/reports/' + sessionId)
  const submitAgain = (version) =>
    fetch(base + '/api/assessment/submit', {
      method: 'POST',
      headers,
      body: JSON.stringify({ baseVersion: version }),
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    })
  const repeat = await submitAgain(baseVersion)
  assert.equal(repeat.status, 200)
  assert.deepEqual(await repeat.json(), { reportUrl })
  const stale = await submitAgain(baseVersion - 1)
  assert.equal(stale.status, 409)
  assert.equal((await stale.json()).error.code, 'STALE')
  console.log('Same draft retried: 200. Older draft rejected: 409.')
  const free = await call(reportUrl)
  for (const k of ['dailyKcal', 'curve', 'targetDate', 'reviewDate']) assert(!(k in free))
  assert.equal(free.subscriptionStatus, 'INACTIVE')
  console.log('Free:', Object.keys(free))
  const { proof } = await call('/api/payment-intents', 'POST', {})
  const pay = () =>
    call('/pay', 'POST', {}, { 'Content-Type': 'application/json', Authorization: 'Bearer ' + proof })
  const first = await pay()
  assert.deepEqual(await pay(), first)
  console.log('Activation unchanged on replay:', first.activatedAt)
  const paid = await call(reportUrl)
  assert.equal(paid.subscriptionStatus, 'ACTIVE')
  assert.equal(paid.dailyKcal, 2290)
  assert.equal(paid.curve.length, 141)
  console.log('Paid:', Object.keys(paid), 'PASS')
} finally {
  await call('/api/sessions/current', 'DELETE', {})
  console.log('Removed only the generated test session')
}
