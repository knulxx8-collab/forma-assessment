import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { db } from '../src/server/db'
import { readFunnel } from '../src/server/funnel'
import { demoIds } from '../src/model'
import { assess } from '../src/server/algorithm'
import { createHmac } from 'node:crypto'

const origin = process.env.APP_ORIGIN!
if (!origin.startsWith('http://127.0.0.1:') || !process.env.DATABASE_URL?.includes('@127.0.0.1:'))
  throw Error('Only isolated local test databases allowed')
after(() => db.$disconnect())
type Client = { sessionId: string; cookie: string }
async function send(
  c: Client | null,
  path: string,
  method = 'GET',
  data?: unknown,
  extra: Record<string, string> = {},
) {
  const res = await fetch(origin + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(c ? { Cookie: c.cookie, 'X-Forma-Session': c.sessionId } : {}),
      ...extra,
    },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  })
  const text = await res.text()
  assert.match(res.headers.get('cache-control') || '', /no-store/)
  return { code: res.status, headers: res.headers, text, body: JSON.parse(text) }
}
async function session() {
  const r = await send(null, '/api/sessions', 'POST', {})
  assert.equal(r.code, 201)
  const set = r.headers.get('set-cookie')!
  assert.match(set, /HttpOnly/i)
  return { sessionId: r.body.sessionId as string, cookie: set.split(';')[0] }
}
const steps = [
  { goal: 'lose' },
  { sex: 'f', age: 28 },
  { heightCm: 168, weightKg: 68 },
  { targetWeightKg: 63 },
  { activity: 'threeFour' },
]
const save = (c: Client, i: number, baseVersion = i, answers: unknown = steps[i]) =>
  send(c, '/api/assessment/steps/' + (i + 1), 'PUT', { baseVersion, answers })
const submit = (c: Client, v = 5) => send(c, '/api/assessment/submit', 'POST', { baseVersion: v })
const report = (c: Client | null, id: string) => send(c, '/api/reports/' + id)
const pay = (proof: string) => send(null, '/pay', 'POST', {}, { Authorization: 'Bearer ' + proof })
const issue = (c: Client) => send(c, '/api/payment-intents', 'POST', {})
async function draft() {
  const c = await session()
  for (let i = 0; i < 5; i++) assert.equal((await save(c, i)).code, 200)
  return c
}
function free(r: { body: unknown; code: number }) {
  assert.equal(r.code, 200)
  // A random sessionId can contain the digits "2290". Check JSON values and keys separately.
  function inspect(value: unknown) {
    assert.notEqual(value, 2290)
    assert.notEqual(value, '2290')
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      assert.ok(
        !['dailyKcal', 'curve', 'targetDate', 'reviewDate', 'credentialHash'].includes(key),
        key + ' exposed',
      )
      inspect(child)
    }
  }
  inspect(r.body)
}
async function row(c: Client) {
  return db.user.findUniqueOrThrow({
    where: { sessionId: c.sessionId },
    include: { assessment: { include: { report: true } }, subscription: true },
  })
}
test('conversion counts saved assessments once and excludes samples, empty and expired drafts', async () => {
  // The isolated database starts with the two public fixtures only.
  await session()
  assert.ok((await readFunnel()).every(r => r.count === 0 && r.fromStart === '—'))
  const partial = await session()
  await save(partial, 0)
  await save(partial, 1)
  await save(partial, 0, 2, { goal: 'hold' })
  const paid = await draft()
  await submit(paid)
  const { proof } = (await issue(paid)).body
  await pay(proof)
  await pay(proof)
  await draft()
  const rows = await readFunnel()
  assert.deepEqual(rows.map(r => r.count), [3, 3, 2, 2, 2, 1, 1])
  assert.equal(rows[2].fromPrevious, '66.7%')
  assert.equal(rows[5].fromStart, '33.3%')
  assert.equal(rows[6].fromPrevious, '100.0%')
  await db.user.update({ where: { sessionId: paid.sessionId }, data: { expiresAt: new Date(0) } })
  assert.deepEqual((await readFunnel()).map(r => r.count), [2, 2, 1, 1, 1, 0, 0])
})
test('anonymous recovery, malformed inputs and out of order writes', async () => {
  const c = await session()
  assert.equal((await send(null, '/api/assessment')).code, 401)
  assert.equal((await issue(c)).code, 409)
  assert.equal((await submit(c, 0)).code, 422)
  assert.equal((await save(c, 2, 0)).code, 409)
  assert.equal((await send(c, '/api/assessment/steps/1', 'PUT', '{bad')).code, 400)
  assert.equal((await send(c, '/api/assessment/steps/1', 'PUT', ' '.repeat(8200))).code, 413)
  assert.equal((await send(c, '/api/sessions', 'POST', {}, { origin: 'https://outside.invalid' })).code, 403)
  assert.equal((await save(c, 0, 0, { goal: 'lose', subscriptionStatus: 'ACTIVE' })).code, 422)
  assert.equal((await save(c, 0)).code, 200)
  assert.equal((await save(c, 0)).code, 409)
  for (const age of ['25', null, {}, false, 19, 100, -10, 10.1])
    assert.equal((await save(c, 1, 1, { sex: 'f', age })).code, 422)
  assert.equal((await save(c, 1)).code, 200)
  for (const weightKg of ['68', 0, -1, [], {}, 250.1])
    assert.equal((await save(c, 2, 2, { heightCm: 168, weightKg })).code, 422)
  const p = await send(c, '/api/assessment')
  assert.equal(p.body.nextStep, 2)
  assert.equal(p.body.answers.age, 28)
  assert.equal((await row(c)).assessment?.version, 2)
})
test('an impossible body or target leaves the draft unchanged; switching goal recovers', async () => {
  const c = await session()
  await save(c, 0)
  await save(c, 1)
  const body = { heightCm: 120, weightKg: 30 }
  const denied = await save(c, 2, 2, body)
  assert.equal(denied.code, 422)
  assert.equal(denied.body.error.code, 'INVALID_TARGET')
  assert.equal((await save(c, 2, 2, { heightCm: 160, weightKg: 47.4 })).code, 422)
  assert.equal((await row(c)).assessment?.version, 2)
  assert.equal((await save(c, 0, 2, { goal: 'gain' })).code, 200)
  assert.equal((await save(c, 2, 3, { heightCm: 160, weightKg: 76.7 })).code, 422)
  assert.equal((await save(c, 0, 3, { goal: 'hold' })).code, 200)
  assert.equal((await save(c, 2, 4, body)).code, 200)
  assert.equal((await save(c, 3, 5, { targetWeightKg: 30.1 })).code, 422)
  assert.equal((await save(c, 3, 5, { targetWeightKg: 30 })).code, 200)
  assert.equal((await save(c, 4, 6)).code, 200)
  assert.equal((await save(c, 0, 7, { goal: 'lose' })).body.nextStep, 2)
  assert.equal((await submit(c, 8)).code, 422)
  assert.equal((await save(c, 0, 8, { goal: 'hold' })).code, 200)
  assert.equal((await submit(c, 9)).code, 201)
})
test('conditional writes reject conflicting tabs; a completed assessment remains frozen', async () => {
  const c = await draft()
  const pair = await Promise.all([
    save(c, 3, 5, { targetWeightKg: 61 }),
    save(c, 3, 5, { targetWeightKg: 62 }),
  ])
  assert.deepEqual(pair.map((r) => r.code).sort(), [200, 409])
  assert.equal((await submit(c)).code, 409)
  assert.equal((await row(c)).assessment?.report, null)
  const done = await Promise.all([submit(c, 6), submit(c, 6)])
  assert.deepEqual(done.map((r) => r.code).sort(), [200, 201])
  assert.deepEqual(done[0].body, done[1].body)
  assert.equal((await submit(c, 6)).code, 200)
  for (const version of [5, 7]) {
    const stale = await submit(c, version)
    assert.equal(stale.code, 409)
    assert.equal(stale.body.error.code, 'STALE')
  }
  assert.equal((await save(c, 0, 7)).code, 409)
  assert.ok((await row(c)).assessment?.report)
})
test('change goal without a dead end; race a late edit against submit', async () => {
  const c = await draft()
  assert.equal((await save(c, 0, 5, { goal: 'gain' })).code, 200)
  assert.equal((await submit(c, 6)).code, 422)
  assert.equal((await save(c, 3, 6, { targetWeightKg: 72 })).code, 200)
  const [a, b] = await Promise.all([save(c, 3, 7, { targetWeightKg: 75 }), submit(c, 7)])
  assert.ok((a.code === 200 && b.code === 409) || (a.code === 409 && b.code === 201))
  const record = (await row(c)).assessment!
  assert.equal(record.targetWeightG, a.code === 200 ? 75000 : 72000)
  assert.equal(!!record.report, b.code === 201)
})
test('report insert failure rolls back status and version', async () => {
  const c = await draft(),
    a = (await row(c)).assessment!
  // Inject a uniqueness failure in this isolated test DB only.
  const result = assess(Object.assign({}, ...steps))
  await db.report.create({ data: { assessmentId: a.id, ...result } })
  try {
    assert.equal((await submit(c)).code, 503)
    const unchanged = (await row(c)).assessment!
    assert.equal(unchanged.status, 'DRAFT')
    assert.equal(unchanged.version, 5)
  } finally {
    await db.report.delete({ where: { assessmentId: a.id } })
  }
  assert.equal((await submit(c)).code, 201)
})
test('free response, owner isolation, payment authentication, replay and deletion', async () => {
  const c = await draft(),
    other = await session()
  const created = await submit(c)
  assert.equal(created.code, 201)
  assert.deepEqual(Object.keys(created.body), ['reportUrl'])
  assert.equal((await report(null, c.sessionId)).code, 404)
  assert.equal((await report(other, c.sessionId)).code, 404)
  free(await report(c, c.sessionId))
  free(await send(c, '/api/assessment'))
  const r = await issue(c)
  assert.equal(r.code, 200)
  const proof = r.body.proof
  assert.equal((await pay('bad')).code, 403)
  assert.equal((await pay(proof.slice(0, -1) + (proof.endsWith('a') ? 'b' : 'a'))).code, 403)
  const old = proof.split('.')[0] + '.' + (Date.now() - 500)
  const expired =
    old +
    '.' +
    createHmac('sha256', process.env.PAY_SECRET!)
      .update('forma:mock-pay:v1:' + old)
      .digest('base64url')
  assert.equal((await pay(expired)).code, 403)
  free(await report(c, c.sessionId))
  const second = await issue(c)
  const receipts = await Promise.all([pay(proof), pay(proof), pay(second.body.proof)])
  for (const receipt of receipts) {
    assert.equal(receipt.code, 200)
    assert.deepEqual(receipt.body, receipts[0].body)
  }
  const owner = await row(c)
  assert.equal(await db.subscription.count({ where: { userId: owner.id } }), 1)
  assert.equal((await report(c, c.sessionId)).body.dailyKcal, 2290)
  assert.equal((await report(other, c.sessionId)).code, 404)
  assert.equal(
    (await send(other, '/api/sessions/current', 'DELETE', {}, { 'x-forma-session': c.sessionId })).code,
    401,
  )
  assert.equal((await send(c, '/api/sessions/current', 'DELETE', {})).code, 200)
  assert.equal((await pay(proof)).code, 403)
  assert.equal((await report(c, c.sessionId)).code, 404)
  assert.equal(await db.report.count({ where: { assessmentId: owner.assessment!.id } }), 0)
})
test('public fixtures use actual entitlements and cannot stand in for a session', async () => {
  const a = await report(null, demoIds[0]),
    b = await report(null, demoIds[1])
  free(a)
  assert.equal(b.body.curve.length, 141)
  assert.equal(b.body.bmi, a.body.bmi)
  assert.equal((await issue({ cookie: 'forma=' + demoIds[1], sessionId: demoIds[1] })).code, 401)
})
