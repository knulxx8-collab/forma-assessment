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
    .refine(({ heightCm: h, weightKg: w }) => w * 10000 >= 18.5 * h * h && w * 10000 < 40 * h * h),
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
export function conflict(d: Draft) {
  const { goal: g, weightKg: w, targetWeightKg: t, heightCm: h } = d
  if (!w || !t || !h) return ''
  if (g === 'lose' && t >= w) return '减重目标需低于当前体重。请修改目标或体重。'
  if (g === 'gain' && t <= w) return '增重目标需高于当前体重。请修改目标或体重。'
  if (g === 'hold' && t !== w) return '请重新确认维持目标与当前体重相同。'
  if (t * 10000 < 18.5 * h * h || (g === 'gain' && t * 10000 >= 30 * h * h))
    return '目标超出演示范围，请核对身高与目标体重。'
  if (Math.abs(Math.round(t * 10) - Math.round(w * 10)) > 200) return '仅演示体重差在 20 kg 以内的目标。'
  return ''
}
export function nextStep(d: Draft) {
  const i = steps.findIndex((schema) =>
    Object.keys(schema.shape).some((k) => d[k as keyof Answers] === undefined),
  )
  return i < 0 ? 5 : i
}
