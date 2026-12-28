// Bausteine der Sichtbarkeit. Jede Abfrage auf Ideen nutzt visibleTo().
import { LIMITS } from '@psst/contract'
import {
  type AnyColumn,
  and,
  eq,
  exists,
  gt,
  isNull,
  notExists,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { ideaContributors, ideaRecipients, ideas } from '#db/secret'
import { resolveViewer, type Viewer } from '../access.ts'
import type { Tx } from '../db/client.ts'
import { memberAccess, members } from '../db/core.ts'
import { notFound } from '../lib/problem.ts'

/** Merkt sich, dass das Profil am Eintrag mitgewirkt hat (es kann ihn dann nie bekommen). */
export async function addContributor(tx: Tx, viewer: Viewer, ideaId: string) {
  await tx
    .insert(ideaContributors)
    .values({ ideaId, groupId: viewer.groupId, memberId: viewer.memberId })
    .onConflictDoNothing()
}

/** Das Profil ist nicht Empfänger der Idee. */
export function notRecipient(db: Tx, memberId: string | AnyColumn): SQL {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(ideaRecipients)
      .where(and(eq(ideaRecipients.ideaId, ideas.id), eq(ideaRecipients.memberId, memberId))),
  )
}

/**
 * Mindestens ein Empfänger ist noch in der Gruppe. Einträge nur für
 * entfernte Personen verschwinden (und werden nach 30 Tagen gelöscht).
 */
export function hasActiveRecipient(db: Tx): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(ideaRecipients)
      .innerJoin(members, eq(members.id, ideaRecipients.memberId))
      .where(and(eq(ideaRecipients.ideaId, ideas.id), isNull(members.removedAt))),
  )
}

/** Noch nicht endgültig gelöscht: aktiv oder höchstens 30 Tage im Papierkorb. */
export function notPurged(): SQL {
  return or(
    isNull(ideas.deletedAt),
    gt(ideas.deletedAt, sql`now() - make_interval(days => ${LIMITS.trashDays})`),
  ) as SQL
}

/** Alle Ideen der Gruppe, die das anfragende Profil sehen darf. */
export function visibleTo(db: Tx, viewer: Viewer): SQL {
  return and(
    eq(ideas.groupId, viewer.groupId),
    notRecipient(db, viewer.memberId),
    hasActiveRecipient(db),
    notPurged(),
  ) as SQL
}

export type IdeaRow = typeof ideas.$inferSelect

/**
 * Lädt eine Idee über die Zugänge des Geräts. Verborgen und nicht vorhanden
 * enden beide im selben 404.
 */
export async function loadIdeaForUser(
  db: Tx,
  userId: string,
  ideaId: string,
  opts: { forUpdate?: boolean } = {},
): Promise<{ viewer: Viewer; row: IdeaRow }> {
  const [hit] = await db
    .select({ groupId: ideas.groupId })
    .from(ideas)
    .innerJoin(
      memberAccess,
      and(eq(memberAccess.groupId, ideas.groupId), eq(memberAccess.userId, userId)),
    )
    .innerJoin(members, and(eq(members.id, memberAccess.memberId), isNull(members.removedAt)))
    .where(
      and(
        eq(ideas.id, ideaId),
        notRecipient(db, memberAccess.memberId),
        hasActiveRecipient(db),
        notPurged(),
      ),
    )
  if (!hit) throw notFound()
  const viewer = await resolveViewer(db, userId, hit.groupId)
  const query = db
    .select()
    .from(ideas)
    .where(and(eq(ideas.id, ideaId), visibleTo(db, viewer)))
  const [row] = opts.forUpdate ? await query.for('update') : await query
  if (!row) throw notFound()
  return { viewer, row }
}
