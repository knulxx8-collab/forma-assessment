import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  realpathSync,
} from 'node:fs'
import net from 'node:net'
import EmbeddedPostgres from 'embedded-postgres'
const testing = process.argv[2] === 'test'
const env = process.env
env.NEXT_TELEMETRY_DISABLED = '1'
const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' })
async function freePort() {
  const server = net.createServer()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address()
  await new Promise((r) => server.close(r))
  return port
}
const httpPort = testing ? await freePort() : Number(env.PORT || 3000)
env.APP_ORIGIN = 'http://127.0.0.1:' + httpPort
const next = 'node_modules/next/dist/bin/next'
const prisma = 'node_modules/prisma/build/index.js'
const temp = () => randomBytes(32).toString('hex')
let pg, web, ending, testRoot, testDir
async function cleanup() {
  if (ending) return ending
  ending = (async () => {
    if (web && web.exitCode === null && !web.signalCode) {
      const closed = new Promise((r) => web.once('exit', r))
      web.kill('SIGTERM')
      await closed
    }
    if (pg) await pg.stop()
    if (testing && testDir && existsSync(testDir)) {
      const target = realpathSync(testDir)
      if (
        path.dirname(target) !== realpathSync(testRoot) ||
        !/^test-[a-zA-Z0-9]{6}$/.test(path.basename(target))
      )
        throw Error('Test path mismatch')
      rmSync(target, { recursive: true, maxRetries: 3 })
    }
  })()
  return ending
}
for (const sig of ['SIGTERM', 'SIGINT'])
  process.on(sig, async () => {
    await cleanup()
    process.exit(0)
  })
try {
  mkdirSync('.runtime', { recursive: true })
  // Use an ASCII absolute cluster path on Windows with a non-UTF-8 system code page.
  let root = '.runtime'
  if (process.platform === 'win32' && /[^\x00-\x7f]/.test(process.cwd())) {
    const { tmpdir } = await import('node:os')
    const { createHash } = await import('node:crypto')
    const tag = createHash('sha256').update(process.cwd()).digest('hex').slice(0, 16)
    root = tmpdir() + '/forma-local-' + tag
    mkdirSync(root, { recursive: true })
  }
  const dir = testing ? mkdtempSync(root + '/test-') : root + '/demo'
  if (testing) {
    testDir = dir
    testRoot = root
  }
  mkdirSync(dir, { recursive: true })
  const pass = dir + '/password'
  if (!existsSync(pass)) writeFileSync(pass, temp(), { mode: 0o600, flag: 'wx' })
  const password = readFileSync(pass, 'utf8')
  const port = await freePort()
  const databaseDir = dir + '/pg'
  const server =
    process.platform === 'win32'
      ? await (
          await import('./windows-pg.mjs')
        ).windowsPg(path.resolve(root), path.resolve(databaseDir), path.resolve(pass), port)
      : new EmbeddedPostgres({
          databaseDir,
          port,
          user: 'postgres',
          password,
          authMethod: 'scram-sha-256',
          persistent: !testing,
          autoRehydrateSymlinks: true,
          initdbFlags: ['--locale=C', '--encoding=UTF8'],
          postgresFlags: ['-h', '127.0.0.1', '-c', 'lc_messages=C'],
          onLog: (message) => {
            if (/error|fatal/i.test(String(message))) console.error(message)
          },
        })
  if (!existsSync(databaseDir + '/PG_VERSION')) await server.initialise()
  await server.start()
  pg = server
  env.DATABASE_URL = 'postgresql://postgres:' + password + '@127.0.0.1:' + port + '/postgres'
  delete env.DIRECT_URL
  env.PAY_SECRET = temp()
  console.log('Isolated PostgreSQL is ready')
  run(prisma, 'generate')
  run('scripts/schema.mjs')
  if (process.argv[2] !== 'setup') {
    if (testing) {
      run('--import', 'tsx', '--test', 'tests/unit.test.ts')
      run('--test', 'tests/entry.test.mjs')
    }
    if (testing || !existsSync('.next/BUILD_ID') || env.REBUILD === '1') run(next, 'build', '--webpack')
    web = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', String(httpPort)], {
      stdio: 'inherit',
    })
    const closed = new Promise((r) => web.once('exit', r))
    let ready = false
    for (let i = 0; i < 80 && web.exitCode === null; i++) {
      try {
        if ((await fetch(env.APP_ORIGIN)).ok) {
          ready = true
          break
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 250))
    }
    if (!ready) throw Error('Server not ready')
    if (testing) {
      run('--import', 'tsx', '--test', 'tests/http.test.ts')
      run('tests/browser.mjs')
    } else {
      console.log('Forma ready at ' + env.APP_ORIGIN)
      if (await closed) throw Error('Next exited')
    }
  }
} catch (e) {
  console.error(String(e.message || e).replaceAll(env.DATABASE_URL || '__URL__', '[private]'))
  process.exitCode = 1
} finally {
  await cleanup()
}
