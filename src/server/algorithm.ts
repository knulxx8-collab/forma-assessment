import { full, steps, conflict, activityCodes } from '../model'
export class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export function assess(data: unknown, now = new Date()) {
  const input = full.safeParse(data)
  if (!input.success) throw new Problem(422, 'INCOMPLETE', '请检查是否完整填写五步数据。')
  const d = input.data
  const message = conflict(d)
  if (!steps[2].safeParse({ heightCm: d.heightCm, weightKg: d.weightKg }).success || message)
    throw new Problem(422, 'INCONSISTENT', message || '当前数据超出演示范围。')
  const { heightCm: h, weightKg: w, targetWeightKg: t, age, sex, activity } = d
  // Keep the numerator integral up to the final division so exact half-ties round up.
  const heightMm = Math.round(h * 10)
  const startTenths = Math.round(w * 10)
  const endTenths = Math.round(t * 10)
  const bmi = Math.round((startTenths * 1_000_000) / (heightMm * heightMm)) / 10
  const factorTenths = [14, 15, 16, 17][activityCodes.indexOf(activity)]
  // 6.25 kcal per cm = 5/8 kcal per mm. Scale the entire expression by 8.
  const restingEighths = 8 * (startTenths - 5 * age + (sex === 'f' ? -161 : 5)) + 5 * heightMm
  const dailyKcal = Math.round((restingEighths * factorTenths) / (8 * 10 * 10)) * 10
  const baseDate = new Date(now.getTime() + 8 * 3600000)
  baseDate.setUTCHours(0, 0, 0, 0)
  const length = Math.ceil((Math.abs(startTenths - endTenths) * 28) / 10) || 28
  const end = new Date(baseDate.getTime() + length * 86400000)
  const curve = Array.from({ length: length + 1 }, (_, day) => ({
    day,
    kg: Math.round((startTenths * (length - day) + endTenths * day) / length) / 10,
  }))
  return {
    baseDate,
    bmi,
    dailyKcal,
    curve,
    targetDate: t === w ? null : end,
    reviewDate: t === w ? end : null,
    algoVersion: 'forma-v1.1',
  }
}
