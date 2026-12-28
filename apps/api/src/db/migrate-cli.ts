import { loadEnv } from '../env.ts'
import { createDb } from './client.ts'
import { runMigrations } from './migrate.ts'

const env = loadEnv()
const { db, pool } = createDb(env.databaseUrl)
await runMigrations(db)
await pool.end()
console.log('Migrationen angewendet.')
