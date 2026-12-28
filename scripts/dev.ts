// Ein Befehl startet alles: Datenbank (Docker), API und Web.
// Mit --lan (pnpm lan) ist die App auch für andere Geräte im selben Netz
// erreichbar: gebaut, auf eigenen Ports, mit derselben Datenbank.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'

const isWindows = process.platform === 'win32'
const lan = process.argv.includes('--lan')
const LAN_API_PORT = 3200
const LAN_WEB_PORT = 4200

/** Adresse dieses Computers im Netz. „connect“ sendet bei UDP nichts. */
function lanAddress(): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4')
    socket.on('error', reject)
    socket.connect(53, '192.0.2.1', () => {
      resolve(socket.address().address)
      socket.close()
    })
  })
}

/** Antwortet auf diesem Port schon ein Programm? */
async function isTaken(port: number): Promise<boolean> {
  const answers = ['127.0.0.1', '::1'].map(
    (host) =>
      new Promise<boolean>((resolve) => {
        const socket = connect({ port, host })
        socket.once('connect', () => {
          socket.destroy()
          resolve(true)
        })
        socket.once('error', () => resolve(false))
      }),
  )
  return (await Promise.all(answers)).includes(true)
}

if (!lan && existsSync('apps/api/.env')) process.loadEnvFile('apps/api/.env')
const ports = lan
  ? [LAN_WEB_PORT, LAN_API_PORT]
  : [Number(process.env.WEB_PORT ?? 5173), Number(process.env.PORT ?? 3000)]
const url = lan ? `http://${await lanAddress()}:${ports[0]}` : `http://localhost:${ports[0]}`

// Vor allem anderen: Ein zweiter Start würde die laufende App stören.
for (const port of ports) {
  if (await isTaken(port)) {
    console.error(`Port ${port} ist schon belegt.`)
    console.error(`- Läuft Psst schon? Dann öffne einfach ${url}`)
    console.error('- Sonst beende erst das andere Programm, das diesen Port nutzt.')
    process.exit(1)
  }
}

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
function run(name: string, color: number, args: string[], env: Record<string, string> = {}) {
  const child = spawn('pnpm', args, { shell: isWindows, env: { ...process.env, ...env } })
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

if (lan) {
  const web = ['--filter', '@psst/web', 'exec', 'vite']
  console.log('Baue die App …')
  const built = spawnSync('pnpm', [...web, 'build', '--outDir', 'dist-lan', '--logLevel', 'warn'], {
    stdio: 'inherit',
    shell: isWindows,
  })
  if (built.status !== 0) process.exit(1)
  run('api', 36, ['--filter', '@psst/api', 'start'], {
    PORT: String(LAN_API_PORT),
    PUBLIC_URL: url,
    TRUSTED_ORIGINS: `${url},http://localhost:${LAN_WEB_PORT}`,
  })
  run('web', 35, [...web, 'preview', '--outDir', 'dist-lan', '--host', '--bypass-lock'], {
    WEB_PORT: String(LAN_WEB_PORT),
    API_URL: `http://localhost:${LAN_API_PORT}`,
  })
  console.log(`\nAuf dem Handy im selben WLAN öffnen:  ${url}\n`)
} else {
  run('api', 36, ['--filter', '@psst/api', 'dev'])
  run('web', 35, ['--filter', '@psst/web', 'dev'])
}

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
