import { db } from '../src/server/db'
import { readFunnel } from '../src/server/funnel'

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('请先设置 DATABASE_URL，建议使用只读连接。')
    process.exitCode = 1
    return
  }
  const rows = await readFunnel()
  console.log('有效测评快照 · 以首次保存目标为起点，排除固定样例')
  console.table(rows.map(({ stage, count, fromPrevious, fromStart }) => ({
    阶段: stage, 份数: count, 上一步转化率: fromPrevious, 累计转化率: fromStart,
  })))
}

main().catch(() => {
  console.error('统计失败，请检查数据库连接、读取权限和表结构。')
  process.exitCode = 1
}).finally(() => db.$disconnect())
