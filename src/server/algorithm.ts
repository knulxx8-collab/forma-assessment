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
  const bmi = Number(((w * 10000) / (h * h)).toFixed(1))
  const factor = [1.4, 1.5, 1.6, 1.7][activityCodes.indexOf(activity)]
  const dailyKcal = Math.round(((10 * w + 6.25 * h - 5 * age + (sex === 'f' ? -161 : 5)) * factor) / 10) * 10
  const baseDate = new Date(now.getTime() + 8 * 3600000)
  baseDate.setUTCHours(0, 0, 0, 0)
  const length = Math.ceil((Math.abs(Math.round(w * 10) - Math.round(t * 10)) * 28) / 10) || 28
  const end = new Date(baseDate.getTime() + length * 86400000)
  const curve = Array.from({ length: length + 1 }, (_, day) => ({
    day,
    kg: Math.round((w + ((t - w) * day) / length) * 10) / 10,
  }))
  return {
    baseDate,
    bmi,
    dailyKcal,
    curve,
    targetDate: t === w ? null : end,
    reviewDate: t === w ? end : null,
    algoVersion: 'forma-v1',
  }
}
