import type { Auth } from './auth.ts'
import type { Db } from './db/client.ts'
import type { Env } from './env.ts'
import type { FetchPolicy } from './lib/safe-fetch.ts'
import type { Mailer } from './mailer.ts'
import type { BlobStorage } from './storage.ts'

export type Deps = {
  db: Db
  auth: Auth
  env: Env
  storage: BlobStorage
  /** Versand der Anmeldecodes; null, solange kein Anbieter eingerichtet ist. */
  mailer: Mailer | null
  /** Regeln für den Abruf fremder Seiten; Tests ersetzen sie. */
  fetchPolicy: FetchPolicy
  /** Jetzt. Termine und Geburtstage rechnen damit; Tests stellen die Uhr. */
  clock: () => Date
}

export type AppEnv = {
  Variables: {
    deps: Deps
    /** Better-Auth-Nutzer des Geräts (Gast oder Konto). */
    userId: string
    sessionId: string
  }
}
