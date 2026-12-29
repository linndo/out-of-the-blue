// Konfiguration aus Umgebungsvariablen. Standardwerte gelten für die Entwicklung.
import { fileURLToPath } from 'node:url'

function list(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}

export type Env = {
  nodeEnv: 'development' | 'production' | 'test'
  port: number
  /** Nur auf dieser Adresse lauschen; null = auf allen. */
  host: string | null
  databaseUrl: string
  /** Öffentliche Adresse der App, z. B. https://psst.example. */
  publicUrl: string
  /** Herkünfte, die schreiben dürfen (Web-App, später native App). */
  trustedOrigins: string[]
  authSecret: string
  rateLimits: boolean
  /** Eine Zeile pro Anfrage: Methode, Pfadmuster, Status, Dauer. */
  accessLog: boolean
  /** Ordner für Bilder (im Betrieb ein Docker-Volume). */
  storageDir: string
  /** Nur Entwicklung: E-Mails zusätzlich als JSON-Zeilen in diese Datei. */
  mailFile: string | null
  /** Ordner der gebauten App, wenn die API sie mit ausliefert (web.ts). */
  webDir: string | null
  /** Steht ein Proxy davor, der X-Forwarded-For selbst setzt? */
  trustProxy: boolean
}

export function loadEnv(overrides: Partial<Env> = {}): Env {
  const nodeEnv = (process.env.NODE_ENV ?? 'development') as Env['nodeEnv']
  const publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:5173'
  const authSecret =
    process.env.BETTER_AUTH_SECRET ??
    'nur-fuer-die-entwicklung-bitte-im-betrieb-ersetzen-0123456789'
  if (nodeEnv === 'production' && !process.env.BETTER_AUTH_SECRET) {
    throw new Error('BETTER_AUTH_SECRET fehlt')
  }
  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST || null,
    databaseUrl: process.env.DATABASE_URL ?? 'postgres://psst:psst@localhost:5433/psst',
    publicUrl,
    trustedOrigins: list(process.env.TRUSTED_ORIGINS, [new URL(publicUrl).origin]),
    authSecret,
    rateLimits: process.env.RATE_LIMITS !== 'off',
    accessLog: nodeEnv !== 'test',
    storageDir: process.env.STORAGE_DIR ?? fileURLToPath(new URL('../storage', import.meta.url)),
    mailFile: process.env.MAIL_FILE || null,
    webDir: process.env.WEB_DIR || null,
    trustProxy: process.env.TRUST_PROXY === 'on',
    ...overrides,
  }
}
