import { serve } from '@hono/node-server'
import { purgeExpiredCodes } from './accounts.ts'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import { createDb } from './db/client.ts'
import { runMigrations } from './db/migrate.ts'
import { loadEnv } from './env.ts'
import { defaultPolicy } from './lib/safe-fetch.ts'
import { purgeLinkPreviews } from './link-preview.ts'
import { createMailer } from './mailer.ts'
import { LocalStorage } from './storage.ts'
import { purgeExpired, purgeUnattachedImages } from './visibility/index.ts'
import { withWeb } from './web.ts'

const env = loadEnv()
const { db, pool } = createDb(env.databaseUrl)
await runMigrations(db)

const auth = createAuth(db, env)
const storage = new LocalStorage(env.storageDir)
const mailer = createMailer(env)
if (!mailer) console.warn('Kein E-Mail-Versand eingerichtet: Anmelden mit Konto geht nicht.')
const app = createApp({
  db,
  auth,
  env,
  storage,
  mailer,
  fetchPolicy: defaultPolicy,
  clock: () => new Date(),
})

const { fetch } = env.webDir ? withWeb(app, { dir: env.webDir, trustProxy: env.trustProxy }) : app
const server = serve({ fetch, port: env.port, hostname: env.host ?? undefined }, (info) => {
  console.log(`Psst-API läuft auf http://localhost:${info.port}`)
})

// Alle 6 Stunden endgültig löschen: was länger als 30 Tage im Papierkorb liegt,
// Bilder, die seit einem Tag an keiner Idee hängen, abgelaufene Anmeldecodes
// und veraltete Link-Vorschauen.
async function purge() {
  try {
    const result = await purgeExpired(db)
    await purgeExpiredCodes(db)
    await purgeLinkPreviews(db)
    const images = await purgeUnattachedImages(db, storage)
    if (result.trashed + result.orphaned + images > 0) {
      console.log(
        `Aufgeräumt: ${result.trashed} aus dem Papierkorb, ${result.orphaned} verwaist, ${images} Bilder`,
      )
    }
  } catch (err) {
    console.error(`Aufräumen fehlgeschlagen: ${(err as Error).name}`)
  }
}
await purge()
const timer = setInterval(purge, 6 * 60 * 60_000)

function shutdown() {
  clearInterval(timer)
  server.close(() => {
    void pool.end().then(() => process.exit(0))
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
