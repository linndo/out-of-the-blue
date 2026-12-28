// Aufräumen: entfernte Personen, abgelaufener Papierkorb.
import { LIMITS } from '@psst/contract'
import { and, eq, lt, sql } from 'drizzle-orm'
import { claims, ideas } from '#db/secret'
import type { Db, Tx } from '../db/client.ts'

/** Kaufvermerke einer entfernten Person werden frei (außer schon Verschenktes). */
export async function releaseClaimsOf(tx: Tx, memberId: string) {
  await tx
    .delete(claims)
    .where(
      and(
        eq(claims.memberId, memberId),
        sql`not exists (select 1 from ${ideas} where ${ideas.id} = ${claims.ideaId} and ${ideas.givenAt} is not null)`,
      ),
    )
}

/**
 * Löscht endgültig: Papierkorb älter als 30 Tage und Einträge, deren
 * Empfänger alle seit mehr als 30 Tagen entfernt sind.
 */
export async function purgeExpired(db: Db) {
  const days = LIMITS.trashDays
  const trashed = await db
    .delete(ideas)
    .where(lt(ideas.deletedAt, sql`now() - make_interval(days => ${days})`))
    .returning({ id: ideas.id })
  const orphaned = await db.execute(sql`
    delete from ideas i
    where not exists (
      select 1 from idea_recipients r join members m on m.id = r.member_id
      where r.idea_id = i.id and m.removed_at is null
    )
    and (
      select max(m.removed_at) from idea_recipients r join members m on m.id = r.member_id
      where r.idea_id = i.id
    ) < now() - make_interval(days => ${days})
  `)
  return { trashed: trashed.length, orphaned: orphaned.rowCount ?? 0 }
}
