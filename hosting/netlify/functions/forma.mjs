// Only the application routes below can reach the fixed service origin.
const upstream = 'https://forma-one-silk.vercel.app'
const routes = [
  ['GET', /^\/api\/assessment$/],
  ['GET', /^\/api\/reports\/[0-9a-f-]{36}$/i],
  ['POST', /^\/(?:api\/(?:sessions|assessment\/submit|payment-intents)|pay)$/],
  ['PUT', /^\/api\/assessment\/steps\/[1-5]$/],
  ['DELETE', /^\/api\/sessions\/current$/],
]
const reject = (status, code, message) =>
  Response.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'private, no-store' } })

export const config = { path: ['/api/*', '/pay'] }

export default async function handle(request) {
  const { pathname, origin } = new URL(request.url)
  const { method, headers } = request
  if (!routes.some(([verb, path]) => verb === method && path.test(pathname)))
    return reject(404, 'NOT_FOUND', '未找到此接口。')
  // Check the browser's real origin before translating the origin for the backend.
  if (
    method !== 'GET' &&
    ((headers.has('origin') && headers.get('origin') !== origin) ||
      headers.get('sec-fetch-site') === 'cross-site')
  )
    return reject(403, 'ORIGIN', '仅支持本站操作。')
  if (Number(headers.get('content-length')) > 8192) return reject(413, 'TOO_LARGE', '请求内容过长。')
  const out = new Headers({ Accept: 'application/json' })
  if (method !== 'GET') {
    out.set('Origin', upstream)
    out.set('Content-Type', headers.get('content-type') || 'application/octet-stream')
  }
  if (pathname === '/pay') {
    if (headers.has('authorization')) out.set('Authorization', headers.get('authorization'))
  } else {
    const token = headers.get('cookie')?.match(/(?:^|;\s*)forma=([0-9a-f]{64})(?:;|$)/)?.[1]
    if (token) out.set('Cookie', 'forma=' + token)
    if (headers.has('x-forma-session')) out.set('X-Forma-Session', headers.get('x-forma-session'))
  }
  try {
    const body = method === 'GET' ? undefined : await request.arrayBuffer()
    if (body && body.byteLength > 8192) return reject(413, 'TOO_LARGE', '请求内容过长。')
    const r = await fetch(upstream + pathname, {
      headers: out,
      method,
      body,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(16000),
    })
    if (!r.headers.get('content-type')?.startsWith('application/json'))
      throw Error('unexpected upstream content')
    const result = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Cookie',
    })
    const cookie = r.headers.get('set-cookie')
    if (cookie?.startsWith('forma=') && ['/api/sessions', '/api/sessions/current'].includes(pathname))
      result.set('Set-Cookie', cookie)
    return new Response(await r.arrayBuffer(), { status: r.status, headers: result })
  } catch {
    return reject(503, 'UPSTREAM', '服务连接中断，请刷新核实最新进度。')
  }
}
