import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from './db'
import { Problem } from './algorithm'
import { intent, pay } from './payment'
import { view, parse, progress, save, submit, missing } from './assessment'
import { demoIds } from '../model'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  })
}
const hash = (token: string) => createHash('sha256').update(token).digest('hex')
async function findOwner(req: NextRequest) {
  const token = req.cookies.get('forma')?.value
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
  return db.user.findFirst({
    where: { credentialHash: hash(token), expiresAt: { gt: new Date() }, isDemo: false },
    select: { id: true, sessionId: true },
  })
}
function expired() {
  return new Problem(401, 'SESSION_EXPIRED', '会话已失效，请刷新页面重新开始。')
}
async function body(req: NextRequest) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') || ''))
    throw new Problem(415, 'TYPE', '请发送 JSON。')
  const stream = req.body?.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  while (stream) {
    const { value, done } = await stream.read()
    if (done) break
    if ((size += value.length) > 8192) {
      await stream.cancel()
      throw new Problem(413, 'TOO_LARGE', '请求内容过长。')
    }
    parts.push(value)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts))) as unknown
  } catch {
    throw new Problem(400, 'JSON', '无法解析请求。')
  }
}
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin')
  const allowed = process.env.APP_ORIGIN || req.nextUrl.protocol + '//' + req.headers.get('host')
  if ((origin && origin !== allowed) || req.headers.get('sec-fetch-site') === 'cross-site')
    throw new Problem(403, 'ORIGIN', '仅支持本站操作。')
}
async function dispatch(req: NextRequest) {
  const path = req.nextUrl.pathname
  const method = req.method
  const input = method === 'GET' ? null : await body(req)
  if (path === '/pay' && method === 'POST') {
    parse(z.strictObject({}), input)
    return json(await pay(req.headers.get('authorization') || ''))
  }
  if (method !== 'GET') sameOrigin(req)
  const reportId = path.match(/^\/api\/reports\/([^/]+)$/)?.[1]
  if (method === 'GET' && reportId && demoIds.some((id) => id === reportId)) return json(await view(reportId))
  const owner = await findOwner(req)
  if (method === 'GET' && reportId) return json(await view(reportId, owner ?? undefined))
  if (method === 'POST' && path === '/api/sessions') {
    parse(z.strictObject({}), input)
    if (owner) return json({ sessionId: owner.sessionId })
    const token = randomBytes(32).toString('hex')
    const maxAge = 7 * 86400
    // Opportunistic cleanup keeps this demo independent of a separate scheduler.
    await db.user.deleteMany({ where: { isDemo: false, expiresAt: { lt: new Date() } } })
    const user = await db.user.create({
      data: {
        credentialHash: hash(token),
        expiresAt: new Date(Date.now() + maxAge * 1000),
        assessment: { create: {} },
      },
      select: { sessionId: true },
    })
    const res = json(user, 201)
    res.cookies.set('forma', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.nextUrl.protocol === 'https:' || process.env.VERCEL === '1',
      maxAge,
      path: '/',
    })
    return res
  }
  if (!owner) throw expired()
  // Bind each browser tab's write to its original session, even after a cookie change.
  if (method !== 'GET' && req.headers.get('x-forma-session') !== owner.sessionId) throw expired()
  if (path === '/api/sessions/current' && method === 'DELETE') {
    parse(z.strictObject({}), input)
    await db.user.deleteMany({ where: { id: owner.id, isDemo: false } })
    const res = json({ deleted: true })
    res.cookies.delete('forma')
    return res
  }
  if (path === '/api/assessment' && method === 'GET') {
    const a = await db.assessment.findUniqueOrThrow({ where: { userId: owner.id } })
    return json(progress(owner, a))
  }
  const step = path.match(/^\/api\/assessment\/steps\/([1-5])$/)
  if (method === 'PUT' && step) return json(await save(owner, Number(step[1]) - 1, input))
  if (method === 'POST' && path === '/api/assessment/submit') {
    const created = await submit(owner, input)
    return json({ reportUrl: '/api/reports/' + owner.sessionId }, created ? 201 : 200)
  }
  if (method === 'POST' && path === '/api/payment-intents') {
    parse(z.strictObject({}), input)
    return json(await intent(owner.id))
  }
  throw missing()
}
export async function handle(req: NextRequest) {
  try {
    return await dispatch(req)
  } catch (e) {
    if (e instanceof Problem) return json({ error: { code: e.code, message: e.message } }, e.status)
    const reference = randomUUID()
    console.error('Request failed', reference, e instanceof Error ? e.name : 'unknown')
    return json({ error: { code: 'UNAVAILABLE', reference, message: '服务暂时不可用，请稍后重试。' } }, 503)
  }
}
