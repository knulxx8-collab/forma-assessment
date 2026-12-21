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
export const measurements = z.strictObject({
  heightCm: z.number().min(120).max(220).refine((n) => Number.isInteger(n * 10)),
  weightKg: weight,
})
export const steps = [
  z.strictObject({ goal: z.enum(['lose', 'hold', 'gain']) }),
  z.strictObject({ sex: z.enum(['f', 'm']), age: z.number().int().min(20).max(78) }),
  measurements.refine(({ heightCm: h, weightKg: w }) => w * 10 >= bmiFloor(h, 185) && w * 10 < bmiFloor(h, 400)),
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
// BMI 25 is only a cue for a voluntary check-in. It never changes the allowed range.
export function bodyNotice(body: z.infer<typeof measurements>, goal: Draft['goal']) {
  if (!measurements.safeParse(body).success) return null
  const { heightCm: h, weightKg: w } = body
  const low = w * 10 < bmiFloor(h, 185)
  // Use raw thresholds for guidance. Round only the number shown to the user.
  const mm = Math.round(h * 10)
  const bmi = Math.round((Math.round(w * 10) * 1_000_000) / (mm * mm)) / 10
  if (low || w * 10 >= bmiFloor(h, 400)) {
    return {
      blocked: true,
      low,
      bmiLabel: low && bmi === 18.5 ? '<18.5' : bmi.toFixed(1),
      title: '可以直接看基础评估了',
      message: '按你填写的身高和体重算，BMI ' + (low ? '低于 18.5' : '达到或超过 40') +
        '。这次只做免费的基础评估，不用再填目标体重和运动频率。',
    } as const
  }
  const above = w * 10 >= bmiFloor(h, 250)
  if (goal === 'hold') {
    // A rounded 25.0 or 40.0 can otherwise contradict the advice right beside it.
    const limit = above ? 40 : 25
    const label = bmi === limit ? '< ' + limit : bmi.toFixed(1)
    return {
      blocked: false as const,
      inRange: !above,
      title: 'BMI ' + label + ' · ' + (above ? '高于成人参考区间' : '在成人参考区间内'),
      message: above
        ? `你可以按 ${w} kg 继续测算。单看 BMI 很难判断这个体重是否适合你，建议带上近期的体检结果，和医生聊聊。`
        : '想看看体重稳不稳，可以每周在固定时间称一次，顺手记下饮食和运动有什么变化。',
    }
  }
  if (goal === 'gain' && above && targetRange({ ...body, goal }))
    return {
      blocked: false as const,
      inRange: false,
      title: '增重前，先看看这个数字',
      message: '你的 BMI 已达到或超过 25。它分不清肌肉和脂肪。你可以继续测评，如果不确定是否适合增重，建议先问问医生。',
    }
  return null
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
// Use the selected bounds themselves so the labels and the slider cannot diverge.
export function targetGuide(d: Draft) {
  const range = targetRange(d)
  if (!range || !d.weightKg || d.goal === 'hold') return null
  const w = Math.round(d.weightKg * 10)
  const lower = d.goal === 'gain'
    ? '你选了增重，目标至少要比现在重 0.1 kg。'
    : range.min === 30
      ? '这次测评能选的最低体重是 30 kg。'
      : Math.round(range.min * 10) === w - 200
        ? '这次测评最多模拟减重 20 kg。'
        : '按你的身高，再轻 0.1 kg，BMI 就会低于 18.5。'
  const upper = d.goal === 'lose'
    ? '你选了减重，目标至少要比现在轻 0.1 kg。'
    : range.max === 250
      ? '这次测评能选的最高体重是 250 kg。'
      : Math.round(range.max * 10) === w + 200
        ? '这次测评最多模拟增重 20 kg。'
        : '再重 0.1 kg，BMI 就会达到或超过 30，超出这次增重测评的范围。'
  return { ...range, lower, upper }
}
export function unavailable(d: Draft) {
  if (!d.goal || !d.weightKg || !d.heightCm || targetRange(d)) return ''
  if (d.goal === 'gain')
    return '增重目标会超出这次测评的范围。你可以先换个目标，已填的信息会保留。如果想增重，建议先和医生聊聊。'
  return d.weightKg === 30
    ? '当前体重已是演示下限 30 kg，无法再设更低的目标。请核对数据或更换目标。'
    : '继续减重会让目标 BMI 低于 18.5。建议先和医生聊聊。你可以保留数据，换个目标。'
}
export function conflict(d: Draft) {
  const { goal: g, weightKg: w, targetWeightKg: t, heightCm: h } = d
  const problem = unavailable(d)
  if (problem) return problem
  if (!w || !t || !h) return ''
  if (g === 'lose' && t >= w) return '减重目标需低于当前体重。请修改目标或体重。'
  if (g === 'gain' && t <= w) return '增重目标需高于当前体重。请修改目标或体重。'
  if (g === 'hold' && t !== w) return '请重新确认维持目标与当前体重相同。'
  if (t * 10 < bmiFloor(h, 185))
    return '这个目标会让 BMI 低于 18.5。请在可选范围内重新选择，或返回调整目标。'
  if (g === 'gain' && t * 10 >= bmiFloor(h, 300))
    return '这个增重目标会让 BMI 达到或超过本测评的增重上限 30。请调整目标，或先咨询医生。'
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
