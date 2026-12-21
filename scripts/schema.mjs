import { execFileSync } from 'node:child_process'
if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL before applying schema')
execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
  stdio: 'inherit',
})
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/seed.ts'], { stdio: 'inherit' })
