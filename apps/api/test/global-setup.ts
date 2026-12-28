// Legt vor jedem Testlauf die Testdatenbank frisch an und migriert sie.
import pg from 'pg'
import { createDb } from '../src/db/client.ts'
import { runMigrations } from '../src/db/migrate.ts'
import { TEST_DATABASE_URL } from './helpers/app.ts'

export default async function setup() {
  const url = new URL(TEST_DATABASE_URL)
  const dbName = url.pathname.slice(1)
  const admin = new URL(url)
  admin.pathname = '/postgres'
  const client = new pg.Client({ connectionString: admin.toString() })
  try {
    await client.connect()
  } catch {
    throw new Error(
      'Keine Verbindung zur Testdatenbank. Starte sie mit „pnpm db:up“ (Docker Desktop muss laufen).',
    )
  }
  await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
  await client.query(`CREATE DATABASE "${dbName}"`)
  await client.end()
  const { db, pool } = createDb(TEST_DATABASE_URL)
  await runMigrations(db)
  await pool.end()
}
