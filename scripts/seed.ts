import { demoIds, type Answers } from '../src/model'
import { db } from '../src/server/db'
import { columns } from '../src/server/assessment'
import { assess } from '../src/server/algorithm'

async function seed() {
  const d: Answers = {
    goal: 'lose',
    age: 28,
    sex: 'f',
    heightCm: 168,
    weightKg: 68,
    targetWeightKg: 63,
    activity: 'threeFour',
  }
  const submittedAt = new Date('2026-12-21T00:00:00Z')
  await db.$transaction(
    async (tx) => {
      for (const [i, sessionId] of demoIds.entries()) {
        const existing = await tx.user.findUnique({ where: { sessionId } })
        if (existing) {
          if (!existing.isDemo) throw Error('Reserved ID conflict')
          continue
        }
        const user = await tx.user.create({
          data: {
            sessionId,
            isDemo: true,
            assessment: {
              create: {
                ...columns(d),
                version: 6,
                status: 'COMPLETED',
                submittedAt,
                report: { create: assess(d, submittedAt) },
              },
            },
          },
          include: { assessment: true },
        })
        if (i) await tx.subscription.create({ data: { userId: user.id, sourceId: user.assessment!.id } })
      }
    },
    { maxWait: 30000, timeout: 90000 },
  )
}
seed()
  .then(() => console.log('Two read-only examples ready'))
  .catch((e) => {
    console.error('Seed failed', e.code || e.name)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
