import { z } from 'zod'

export const demoIds = [
  '9a6772c9-a2be-4335-96c9-683986514c11',
  '9a6772c9-a2be-4335-96c9-683986514c12',
] as const
export const activityCodes = ['none', 'oneTwo', 'threeFour', 'fiveSeven'] as const
export const goals = { lose: '减轻体重', hold: '维持体重', gain: '增加体重' }
export const days = ['几乎不运动', '每周 1–2 天', '每周 3–4 天', '每周 5–7 天']
const weight = z
  .number()
  .min(30)
  .max(250)
  .refine((n) => Number.isInteger(n * 10))
export const steps = [
  z.strictObject({ goal: z.enum(['lose', 'hold', 'gain']) }),
  z.strictObject({ sex: z.enum(['f', 'm']), age: z.number().int().min(20).max(78) }),
  z
    .strictObject({
      heightCm: z
        .number()
        .min(120)
        .max(220)
        .refine((n) => Number.isInteger(n * 10)),
      weightKg: weight,
    })
    .refine(({ heightCm: h, weightKg: w }) => w * 10 >= bmiFloor(h, 185) && w * 10 < bmiFloor(h, 400)),
  z.strictObject({ targetWeightKg: weight }),
  z.strictObject({ activity: z.enum(activityCodes) }),
] as const
export const full = z.strictObject({
  ...steps[0].shape,
  ...steps[1].shape,
  ...steps[2].shape,
  ...steps[3].shape,
  ...steps[4].shape,
})
export type Answers = z.infer<typeof full>
export type Draft = Partial<Answers>
export const version = z.strictObject({ baseVersion: z.number().int().min(0).max(2147483646) })
export type Progress = {
  sessionId: string
  answers: Draft
  version: number
  status: 'DRAFT' | 'COMPLETED'
  nextStep: number
}
export type View = {
  sessionId: string
  goal: Answers['goal']
  weightKg: number
  targetWeightKg: number
  activity: Answers['activity']
  bmi: number
  baseDate: string
} & (
  | { subscriptionStatus: 'INACTIVE'; lockedFeatures: string[] }
  | {
      subscriptionStatus: 'ACTIVE'
      dailyKcal: number
      targetDate: string | null
      reviewDate: string | null
      curve: Array<{ day: number; kg: number }>
    }
)
// First weight in 0.1 kg units at or above the BMI threshold (in tenths).
function bmiFloor(h: number, threshold: number) {
  const mm = Math.round(h * 10)
  return Math.ceil((threshold * mm * mm) / 1_000_000)
}
export function targetRange({ goal, heightCm: h, weightKg: w }: Draft) {
  if (!goal || !h || !w) return null
  const current = Math.round(w * 10)
  let lo = Math.max(300, current - 200, bmiFloor(h, 185))
  let hi = Math.min(2500, current + 200)
  if (goal === 'lose') hi = Math.min(hi, current - 1)
  if (goal === 'gain') {
    lo = Math.max(lo, current + 1)
    hi = Math.min(hi, bmiFloor(h, 300) - 1)
  }
  if (goal === 'hold') lo = hi = current
  if (lo > hi) return null
  return { min: lo / 10, max: hi / 10 }
}
export function unavailable(d: Draft) {
  if (!d.goal || !d.weightKg || !d.heightCm || targetRange(d)) return ''
  if (d.goal === 'gain')
    return '按当前身高和体重，即使只增加 0.1 kg，目标 BMI 也会达到或超过演示上限 30。请核对数据或更换目标。'
  return d.weightKg === 30
    ? '当前体重已是演示下限 30 kg，无法再设更低的目标。请核对数据或更换目标。'
    : '按当前身高和体重，即使只减少 0.1 kg，目标 BMI 也会低于演示下限 18.5。请核对数据或更换目标。'
}
export function conflict(d: Draft) {
  const { goal: g, weightKg: w, targetWeightKg: t, heightCm: h } = d
  const problem = unavailable(d)
  if (problem) return problem
  if (!w || !t || !h) return ''
  if (g === 'lose' && t >= w) return '减重目标需低于当前体重。请修改目标或体重。'
  if (g === 'gain' && t <= w) return '增重目标需高于当前体重。请修改目标或体重。'
  if (g === 'hold' && t !== w) return '请重新确认维持目标与当前体重相同。'
  if (t * 10 < bmiFloor(h, 185) || (g === 'gain' && t * 10 >= bmiFloor(h, 300)))
    return '目标超出演示范围，请核对身高与目标体重。'
  if (Math.abs(Math.round(t * 10) - Math.round(w * 10)) > 200) return '仅演示体重差在 20 kg 以内的目标。'
  return ''
}
export function nextStep(d: Draft) {
  // Reopen older drafts that cannot possibly finish at the body step.
  if (unavailable(d)) return 2
  const i = steps.findIndex((schema) =>
    Object.keys(schema.shape).some((k) => d[k as keyof Answers] === undefined),
  )
  return i < 0 ? 5 : i
}
