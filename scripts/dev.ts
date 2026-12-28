// Ein Befehl startet alles: Datenbank (Docker), API und Web.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'

const isWindows = process.platform === 'win32'

console.log('Starte Datenbank (Docker) …')
const db = spawnSync('docker', ['compose', '-f', 'infra/compose.dev.yml', 'up', '-d', '--wait'], {
  stdio: 'inherit',
  shell: isWindows,
})
if (db.status !== 0) {
  console.error('Die Datenbank startet nicht. Läuft Docker Desktop?')
  process.exit(1)
}

const children: ChildProcess[] = []
function run(name: string, color: number, args: string[]) {
  const child = spawn('pnpm', args, { shell: isWindows, env: process.env })
  const prefix = `\x1b[${color}m[${name}]\x1b[0m `
  const forward = (stream: NodeJS.ReadableStream, out: NodeJS.WriteStream) => {
    let buffer = ''
    stream.on('data', (chunk: Buffer) => {
      buffer += chunk.toString()
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) out.write(`${prefix}${line}\n`)
    })
  }
  if (child.stdout) forward(child.stdout, process.stdout)
  if (child.stderr) forward(child.stderr, process.stderr)
  child.on('exit', (code) => {
    console.log(`${prefix}beendet (${code ?? 0})`)
    shutdown()
  })
  children.push(child)
}

run('api', 36, ['--filter', '@psst/api', 'dev'])
run('web', 35, ['--filter', '@psst/web', 'dev'])

let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.pid && !child.killed) {
      if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'])
      else child.kill('SIGTERM')
    }
  }
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
