// Wer fragt an? Ergibt sich immer aus Sitzung (userId) und Gruppe,
// nie aus einem mitgeschickten Wert (Kernregel).
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm'
import type { Tx } from './db/client.ts'
import { groups, memberAccess, members } from './db/core.ts'
import { forbidden, notFound } from './lib/problem.ts'

export type Viewer = {
  userId: string
  groupId: string
  memberId: string
  role: 'organizer' | 'member'
  groupMode: 'friends' | 'secret_santa'
  archived: boolean
}

/** Gesicherte Profile gelten nur mit dem zugehörigen Konto. */
export const usableBy = (userId: string) =>
  or(isNull(members.accountUserId), eq(members.accountUserId, userId))

export async function resolveViewer(db: Tx, userId: string, groupId: string): Promise<Viewer> {
  const [row] = await db
    .select({
      memberId: memberAccess.memberId,
      role: members.role,
      groupMode: groups.mode,
      archivedAt: groups.archivedAt,
    })
    .from(memberAccess)
    .innerJoin(members, eq(members.id, memberAccess.memberId))
    .innerJoin(groups, eq(groups.id, memberAccess.groupId))
    .where(
      and(
        eq(memberAccess.userId, userId),
        eq(memberAccess.groupId, groupId),
        isNull(members.removedAt),
        usableBy(userId),
      ),
    )
  if (!row) throw notFound()
  // Nutzungszeit höchstens stündlich schreiben.
  await db
    .update(memberAccess)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(memberAccess.userId, userId),
        eq(memberAccess.groupId, groupId),
        lt(memberAccess.lastUsedAt, sql`now() - interval '1 hour'`),
      ),
    )
  return {
    userId,
    groupId,
    memberId: row.memberId,
    role: row.role,
    groupMode: row.groupMode,
    archived: row.archivedAt !== null,
  }
}

export function assertOrganizer(viewer: Viewer) {
  if (viewer.role !== 'organizer') throw forbidden('organizer_only')
}

export function assertWritable(viewer: Viewer) {
  if (viewer.archived) throw forbidden('group_archived')
}

/** Gruppe einer Person, falls das Gerät Zugang zu dieser Gruppe hat. */
export async function resolveViewerForMember(db: Tx, userId: string, memberId: string) {
  const [member] = await db
    .select({ groupId: members.groupId, removedAt: members.removedAt })
    .from(members)
    .where(eq(members.id, memberId))
  if (!member || member.removedAt) throw notFound()
  return resolveViewer(db, userId, member.groupId)
}
