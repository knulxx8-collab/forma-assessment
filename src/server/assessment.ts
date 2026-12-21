import { db } from './db'
import { assess, Problem } from './algorithm'
import { type Assessment } from '../generated/prisma/client'
import {
  type Draft,
  type Progress,
  type View,
  steps,
  version,
  nextStep,
  demoIds,
  unavailable,
  conflict,
} from '../model'

export function columns(d: Draft) {
  return {
    goal: d.goal,
    sex: d.sex,
    age: d.age,
    activity: d.activity,
    heightMm: d.heightCm === undefined ? undefined : Math.round(d.heightCm * 10),
    weightG: d.weightKg === undefined ? undefined : Math.round(d.weightKg * 1000),
    targetWeightG: d.targetWeightKg === undefined ? undefined : Math.round(d.targetWeightKg * 1000),
  }
}
function answers(a: Assessment): Draft {
  return {
    goal: a.goal ?? undefined,
    sex: a.sex ?? undefined,
    age: a.age ?? undefined,
    activity: a.activity ?? undefined,
    heightCm: a.heightMm ? a.heightMm / 10 : undefined,
    weightKg: a.weightG ? a.weightG / 1000 : undefined,
    targetWeightKg: a.targetWeightG ? a.targetWeightG / 1000 : undefined,
  }
}
type Owner = { id: string; sessionId: string }
export function progress(o: Owner, a: Assessment): Progress {
  const d = answers(a)
  return { sessionId: o.sessionId, status: a.status, version: a.version, answers: d, nextStep: nextStep(d) }
}
export const stale = () => new Problem(409, 'STALE', '记录已更新，请先核对最新进度。')
export function parse<T>(
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false } },
  body: unknown,
): T {
  const r = schema.safeParse(body)
  if (!r.success) throw new Problem(422, 'INVALID_FIELDS', '字段缺失、格式不正确或数据超出演示范围。')
  return r.data
}
export async function save(o: Owner, i: number, body: unknown) {
  const { baseVersion, answers: patch } = parse(version.extend({ answers: steps[i] }), body)
  const a = await db.assessment.findUniqueOrThrow({ where: { userId: o.id } })
  if (a.version !== baseVersion || a.status !== 'DRAFT') throw stale()
  const draft = answers(a)
  if (i > nextStep(draft)) throw new Problem(409, 'OUT_OF_ORDER', '请先完成前面的步骤。')
  const merged = { ...draft, ...patch }
  // A goal edit may temporarily disagree with the old target. Check the step being saved.
  const problem = i === 2 ? unavailable(merged) : i === 3 ? conflict(merged) : ''
  if (problem) throw new Problem(422, 'INVALID_TARGET', problem)
  const rows = await db.assessment.updateManyAndReturn({
    where: { userId: o.id, status: 'DRAFT', version: baseVersion },
    data: { ...columns(patch), version: { increment: 1 } },
  })
  if (!rows.length) throw stale()
  return progress(o, rows[0])
}
export async function submit(o: Owner, body: unknown) {
  const { baseVersion } = parse(version, body)
  return db.$transaction(
    async (tx) => {
      const a = await tx.assessment.findUniqueOrThrow({ where: { userId: o.id } })
      // A successful submission advances the draft version once and then freezes it.
      // Only a retry of that exact draft can reuse the existing report.
      if (a.status === 'COMPLETED') {
        if (a.version !== baseVersion + 1) throw stale()
        return false
      }
      if (a.version !== baseVersion) throw stale()
      const now = new Date()
      const result = assess(answers(a), now)
      const { count } = await tx.assessment.updateMany({
        where: { userId: o.id, status: 'DRAFT', version: baseVersion },
        data: { version: { increment: 1 }, status: 'COMPLETED', submittedAt: now },
      })
      if (!count) {
        const winner = await tx.assessment.findFirst({
          where: { userId: o.id, status: 'COMPLETED', version: baseVersion + 1 },
          select: { id: true },
        })
        if (winner) return false
        throw stale()
      }
      await tx.report.create({ data: { ...result, assessmentId: a.id } })
      return true
    },
    { timeout: 12000 },
  )
}
export const missing = () => new Problem(404, 'NOT_FOUND', '没有找到这份报告。')
export const notReady = () => new Problem(409, 'NOT_READY', '请先完成测评。')
export async function view(id: string, owner?: Owner): Promise<View> {
  const isDemo = demoIds.some((x) => x === id)
  if (!isDemo && owner?.sessionId !== id) throw missing()
  const user = await db.user.findFirst({
    where: { sessionId: id, isDemo, ...(isDemo ? {} : { id: owner!.id }) },
    select: {
      subscription: { select: { status: true } },
      assessment: {
        select: {
          id: true,
          goal: true,
          weightG: true,
          targetWeightG: true,
          activity: true,
          report: { select: { bmi: true, baseDate: true } },
        },
      },
    },
  })
  const a = user?.assessment
  if (!a?.report) throw notReady()
  const base = {
    sessionId: id,
    goal: a.goal!,
    weightKg: a.weightG! / 1000,
    targetWeightKg: a.targetWeightG! / 1000,
    activity: a.activity!,
    bmi: Number(a.report.bmi),
    baseDate: a.report.baseDate.toISOString().slice(0, 10),
  }
  if (user?.subscription?.status !== 'ACTIVE')
    return { ...base, subscriptionStatus: 'INACTIVE', lockedFeatures: ['energy', 'timeline'] }
  const r = await db.report.findUniqueOrThrow({ where: { assessmentId: a.id } })
  return {
    ...base,
    subscriptionStatus: 'ACTIVE',
    dailyKcal: r.dailyKcal,
    targetDate: r.targetDate?.toISOString().slice(0, 10) ?? null,
    reviewDate: r.reviewDate?.toISOString().slice(0, 10) ?? null,
    curve: r.curve as { day: number; kg: number }[],
  }
}
