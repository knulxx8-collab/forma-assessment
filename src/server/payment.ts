import { createHmac, timingSafeEqual } from 'node:crypto'
import { db } from './db'
import { Problem } from './algorithm'
import { notReady } from './assessment'
const invalid = () => new Problem(403, 'INVALID_PROOF', '凭证无效或已过期，请重新打开支付窗口。')
function mac(value: string) {
  const key = process.env.PAY_SECRET
  if (!key || key.length < 32) throw new Problem(503, 'UNAVAILABLE', '模拟支付暂不可用。')
  return createHmac('sha256', key)
    .update('forma:mock-pay:v1:' + value)
    .digest('base64url')
}
export async function intent(userId: string) {
  const a = await db.assessment.findFirst({ where: { userId, status: 'COMPLETED', user: { isDemo: false } } })
  if (!a) throw notReady()
  const expires = Date.now() + 600000
  const value = a.id + '.' + expires
  return { proof: value + '.' + mac(value), expiresAt: new Date(expires) }
}
export async function pay(auth: string) {
  const m = /^Bearer ([a-f0-9-]{36})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(auth)
  if (
    !m ||
    !timingSafeEqual(Buffer.from(m[3]), Buffer.from(mac(m[1] + '.' + m[2]))) ||
    Date.now() >= Number(m[2])
  )
    throw invalid()
  return db.$transaction(
    async (tx) => {
      const a = await tx.assessment.findFirst({
        where: { id: m[1], status: 'COMPLETED', user: { isDemo: false, expiresAt: { gt: new Date() } } },
        select: { userId: true, id: true },
      })
      if (!a) throw invalid()
      await tx.subscription.createMany({ data: [{ userId: a.userId, sourceId: a.id }], skipDuplicates: true })
      const existing = await tx.subscription.findUnique({ where: { userId: a.userId } })
      if (!existing || existing.sourceId !== a.id || existing.status !== 'ACTIVE') throw invalid()
      return { subscriptionStatus: 'ACTIVE', activatedAt: existing.activatedAt }
    },
    { timeout: 12000 },
  )
}
