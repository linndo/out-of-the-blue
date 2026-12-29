// Die Datenbank des eigenen Servers: PostgreSQL im eigenen Docker-Container.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { Settings } from './settings.ts'

const composeFile = fileURLToPath(new URL('../../infra/compose.server.yml', import.meta.url))
/** Der Test nutzt einen anderen Namen und damit eigenen Container und Speicher. */
const project = process.env.PSST_SERVER_PROJECT || 'psst-server'

type Io = { stdin?: number; stdout?: number }

/** Ruft „docker compose“ auf; `io` leitet Dateien ein oder aus. Wirft bei Fehlern. */
export function compose(settings: Settings, args: string[], io: Io = {}): string {
  const result = spawnSync('docker', ['compose', '-p', project, '-f', composeFile, ...args], {
    stdio: [io.stdin ?? 'ignore', io.stdout ?? 'pipe', 'pipe'],
    encoding: 'utf8',
    env: {
      ...process.env,
      DB_PASSWORD: settings.dbPassword,
      DB_PORT: String(settings.dbPort),
    },
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`docker compose ${args.slice(0, 4).join(' ')} …\n${result.stderr.trim()}`)
  }
  return result.stdout ?? ''
}

/** Führt ein Programm im Datenbank-Container aus. */
export const inDatabase = (settings: Settings, args: string[], io?: Io) =>
  compose(settings, ['exec', '-T', 'db', ...args], io)

/** Führt SQL aus und gibt nur die Werte zurück. */
export const sql = (settings: Settings, query: string, database = 'psst') =>
  inDatabase(settings, [
    ...['psql', '-U', 'psst', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qtA', '-c'],
    query,
  ]).trim()

export function startDatabase(settings: Settings): void {
  compose(settings, ['up', '-d', '--wait'])
  // Der Container übernimmt das Passwort nur beim Einrichten. So passt es auch,
  // wenn die Einstellungen neu entstanden sind.
  sql(settings, `ALTER USER psst PASSWORD '${settings.dbPassword}'`)
}

/** Hat die App hier schon einmal ihre Tabellen angelegt? */
export const hasData = (settings: Settings) =>
  sql(settings, "SELECT to_regclass('public.groups') IS NOT NULL") === 't'

export const databaseUrl = (settings: Settings) =>
  `postgres://psst:${settings.dbPassword}@127.0.0.1:${settings.dbPort}/psst`
