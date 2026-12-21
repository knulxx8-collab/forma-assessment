import { readFile, writeFile, copyFile, mkdir, cp, access, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
await mkdir(join(root, '.runtime'), { recursive: true })
const bundle = await mkdtemp(join(root, '.runtime', 'web-'))
const site = join(bundle, 'public')
const index = join(root, '.next/server/app/index.html')
const contents = await readFile(index, 'utf8')
if (
  !contents.includes('Forma') ||
  /DATABASE_URL|postgres(?:ql)?:\/\/|PAY_SECRET|https:\/\/forma-one-silk/.test(contents)
)
  throw new Error('Unexpected homepage. Check the production build.')
await mkdir(join(site, '_next'), { recursive: true })
await cp(join(root, '.next/static'), join(site, '_next/static'), {
  recursive: true,
  filter: (src) => !src.endsWith('.map'),
})
for (const f of ['mobile.svg', 'forma.svg']) await copyFile(join(root, 'public', f), join(site, f))
for (const [, file] of contents.matchAll(/(?:src|href)="(\/[^"]+)"/g))
  await access(join(site, file.split('?')[0]))
await copyFile(index, join(site, 'index.html'))
await cp(join(root, 'hosting/netlify/functions'), join(bundle, 'functions'), { recursive: true })
await writeFile(
  join(site, '_headers'),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: DENY
  X-Robots-Tag: noindex, nofollow
/
  Cache-Control: no-cache
/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
`,
)
await writeFile(join(bundle, 'netlify.toml'), '[build]\n  publish = "public"\n  functions = "functions"\n')
console.log(bundle)
