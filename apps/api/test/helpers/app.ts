import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { createApp } from '../../src/app.ts'
import { createAuth } from '../../src/auth.ts'
import { createDb, type Db } from '../../src/db/client.ts'
import { loadEnv } from '../../src/env.ts'
import { defaultPolicy, type FetchPolicy } from '../../src/lib/safe-fetch.ts'
import type { Mail } from '../../src/mailer.ts'
import { LocalStorage } from '../../src/storage.ts'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://psst:psst@localhost:5433/psst_test'
export const ORIGIN = 'http://localhost:5173'

export function createTestContext(opts: { rateLimits?: boolean } = {}) {
  const env = loadEnv({
    nodeEnv: 'test',
    databaseUrl: TEST_DATABASE_URL,
    publicUrl: ORIGIN,
    trustedOrigins: [ORIGIN],
    rateLimits: opts.rateLimits ?? false,
    accessLog: false,
  })
  const { db, pool } = createDb(env.databaseUrl)
  const auth = createAuth(db, env)
  const storage = new LocalStorage(mkdtempSync(join(tmpdir(), 'psst-test-')))
  const fetchPolicy: FetchPolicy = { ...defaultPolicy }
  // Gestellte Uhr: Tests setzen `clock.now`, sonst gilt die echte Zeit.
  const clock: { now: Date | null } = { now: null }
  // Verschickte E-Mails; `mailState.error` lässt den Versand scheitern.
  const mails: Mail[] = []
  const mailState: { error: Error | null } = { error: null }
  const app = createApp({
    db,
    auth,
    env,
    storage,
    mailer: {
      async send(mail) {
        if (mailState.error) throw mailState.error
        mails.push(mail)
      },
    },
    fetchPolicy,
    clock: () => clock.now ?? new Date(),
  })
  return { app, db, pool, env, storage, fetchPolicy, clock, mails, mailState }
}

export type TestApp = ReturnType<typeof createTestContext>['app']

export async function resetDb(db: Db) {
  await db.execute(sql`
    truncate table "user", "session", "account", "verification",
      groups, members, member_access, ideas, idea_recipients, idea_contributors,
      vetoes, claims, comments, images, link_previews, occasions, occasion_people,
      draw_participants, draw_exclusions, draw_assignments
    restart identity cascade
  `)
}
