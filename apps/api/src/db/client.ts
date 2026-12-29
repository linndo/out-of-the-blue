import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'

export function createDb(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 })
  // Ohne diesen Empfänger beendet eine abgerissene Verbindung den ganzen
  // Prozess, z. B. wenn die Datenbank neu startet. Der Pool verbindet sich neu.
  pool.on('error', (err) => console.error(`Verbindung zur Datenbank verloren: ${err.name}`))
  // Ohne schema-Objekt: Es gibt keine db.query.*-Abkürzung an visibility/ vorbei.
  const db = drizzle({ client: pool })
  return { pool, db }
}

export type Db = ReturnType<typeof createDb>['db']
/** Datenbank oder laufende Transaktion. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0] | Db
