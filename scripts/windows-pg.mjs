// Non-ASCII executable paths can cause initdb to treat the Windows code page as UTF-8.
import { cpSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export async function windowsPg(root, databaseDir, pass, port) {
  const bin = root + '/postgres-17.12'
  if (!existsSync(bin + '/bin/postgres.exe'))
    cpSync('node_modules/@embedded-postgres/windows-x64/native', bin, { recursive: true })
  const run = (name, ...args) =>
    execFileSync(bin + '/bin/' + name + '.exe', ['-D', databaseDir, ...args], {
      cwd: root,
      windowsHide: true,
      stdio: 'ignore',
    })
  return {
    initialise: () =>
      run(
        'initdb',
        '-U',
        'postgres',
        '--auth=scram-sha-256',
        '--pwfile=' + pass,
        '--locale=C',
        '--encoding=UTF8',
      ),
    start: () =>
      run('pg_ctl', 'start', '-l', databaseDir + '/forma.log', '-o', '-h 127.0.0.1 -p ' + port, '-w'),
    stop: () => run('pg_ctl', 'stop', '-m', 'fast', '-w'),
  }
}
