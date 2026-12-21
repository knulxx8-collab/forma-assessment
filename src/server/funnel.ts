import { db } from './db'

const stages = ['选择目标', '基本信息', '身体数据', '目标体重', '运动频率', '生成报告', '模拟解锁']
const rate = (n: number, base: number) => base ? (100 * n / base).toFixed(1) + '%' : '—'

export async function readFunnel() {
  // Count each assessment once, up to its first missing step. Edits can change the resume page.
  const [{ counts }] = await db.$queryRaw<{ counts: number[] }[]>`
    WITH progress AS (
      SELECT CASE
        WHEN a.sex IS NULL OR a.age IS NULL THEN 1
        WHEN a."heightMm" IS NULL OR a."weightG" IS NULL THEN 2
        WHEN a."targetWeightG" IS NULL THEN 3
        WHEN a.activity IS NULL THEN 4
        WHEN a.status <> 'COMPLETED' OR r."assessmentId" IS NULL THEN 5
        WHEN s.status = 'ACTIVE' THEN 7
        ELSE 6
      END AS stage
      FROM "Assessment" a
      JOIN "User" u ON u.id = a."userId"
      LEFT JOIN "Report" r ON r."assessmentId" = a.id
      LEFT JOIN "Subscription" s ON s."sourceId" = a.id
      WHERE NOT u."isDemo" AND u."expiresAt" > now() AND a.goal IS NOT NULL
    )
    SELECT ARRAY[
      count(*), count(*) FILTER (WHERE stage >= 2), count(*) FILTER (WHERE stage >= 3),
      count(*) FILTER (WHERE stage >= 4), count(*) FILTER (WHERE stage >= 5),
      count(*) FILTER (WHERE stage >= 6), count(*) FILTER (WHERE stage >= 7)
    ]::int[] AS counts FROM progress
  `
  return stages.map((stage, i) => ({
    stage, count: counts[i],
    fromPrevious: i ? rate(counts[i], counts[i - 1]) : '—',
    fromStart: rate(counts[i], counts[0]),
  }))
}
