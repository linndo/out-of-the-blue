// Einstellungen des eigenen Servers. Sie liegen mit Bildern und Backups in einem
// Ordner außerhalb des Projekts: Nichts davon kann ins Repository geraten oder
// beim Aufräumen des Projekts verschwinden.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

export type Settings = {
  /** Ordner mit Einstellungen, Bildern und (ohne BACKUP_DIR) Backups. */
  dir: string
  file: string
  imagesDir: string
  backupDir: string
  port: number
  dbPort: number
  dbPassword: string
  authSecret: string
  /** Öffentliche Adresse mit HTTPS; null = nur im eigenen WLAN. */
  publicUrl: string | null
}

const newKey = () => randomBytes(32).toString('hex')

const template = () => `# Einstellungen für „pnpm server“. Nicht weitergeben: enthält Schlüssel.

# Unterschreibt die Anmeldungen. Geht er verloren, sind alle Geräte abgemeldet.
BETTER_AUTH_SECRET=${newKey()}
DB_PASSWORD=${newKey()}

# Backups auf ein anderes Laufwerk legen, z. B. E:\\psst-backups
# BACKUP_DIR=

# Adresse im Internet, sobald es eine gibt (docs/betrieb.md), mit https://
# PUBLIC_URL=

# PORT=4300
# DB_PORT=5434
`

export const defaultDir = () => process.env.PSST_SERVER_DIR || join(homedir(), 'psst-server')

/** Liest die Einstellungen; beim ersten Mal entstehen sie mit neuen Schlüsseln. */
export function loadSettings(dir = defaultDir()): Settings {
  const file = join(dir, 'server.env')
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, template(), { mode: 0o600 })
  }
  const values = parseEnv(readFileSync(file, 'utf8'))
  const { BETTER_AUTH_SECRET: authSecret, DB_PASSWORD: dbPassword } = values
  if (!authSecret || !dbPassword) {
    throw new Error(`In ${file} fehlt BETTER_AUTH_SECRET oder DB_PASSWORD.`)
  }
  if (!/^[\w-]+$/.test(dbPassword)) {
    throw new Error(`DB_PASSWORD in ${file} darf nur Buchstaben, Ziffern, - und _ enthalten.`)
  }
  const publicUrl = values.PUBLIC_URL ? new URL(values.PUBLIC_URL) : null
  if (publicUrl && publicUrl.protocol !== 'https:') {
    throw new Error(`PUBLIC_URL in ${file} muss mit https:// beginnen.`)
  }
  return {
    dir,
    file,
    imagesDir: join(dir, 'images'),
    backupDir: values.BACKUP_DIR || join(dir, 'backups'),
    port: Number(values.PORT || 4300),
    dbPort: Number(values.DB_PORT || 5434),
    dbPassword,
    authSecret,
    publicUrl: publicUrl?.origin ?? null,
  }
}

/** Übernimmt den Schlüssel aus einem Backup, damit die Geräte angemeldet bleiben. */
export function adoptAuthSecret(settings: Settings, backupFile: string): void {
  const secret = parseEnv(readFileSync(backupFile, 'utf8')).BETTER_AUTH_SECRET
  if (!secret || secret === settings.authSecret) return
  const text = readFileSync(settings.file, 'utf8')
  writeFileSync(
    settings.file,
    text.replace(/^BETTER_AUTH_SECRET=.*$/m, () => `BETTER_AUTH_SECRET=${secret}`),
  )
}
