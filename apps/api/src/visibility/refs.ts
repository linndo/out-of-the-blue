// Kurzverweise auf Personen (ID, Name, entfernt), für alle Antworten.
import type { MemberRef } from '@psst/contract'
import { asc, eq } from 'drizzle-orm'
import type { Tx } from '../db/client.ts'
import { members } from '../db/core.ts'

/** Alle Personen der Gruppe in Anlage-Reihenfolge, entfernte eingeschlossen. */
export async function memberRefs(db: Tx, groupId: string): Promise<Map<string, MemberRef>> {
  const rows = await db
    .select({ id: members.id, name: members.name, removedAt: members.removedAt })
    .from(members)
    .where(eq(members.groupId, groupId))
    .orderBy(asc(members.createdAt), asc(members.id))
  return new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, removed: r.removedAt !== null }]))
}

export function refOf(refs: Map<string, MemberRef>, id: string): MemberRef {
  return refs.get(id) ?? { id, name: '?', removed: true }
}

/** Verweise in Anlage-Reihenfolge der Personen (stabil für Vergleiche). */
export function refsInOrder(refs: Map<string, MemberRef>, ids: Iterable<string>): MemberRef[] {
  const wanted = new Set(ids)
  const known = [...refs.values()].filter((r) => wanted.has(r.id))
  const unknown = [...wanted].filter((id) => !refs.has(id)).map((id) => refOf(refs, id))
  return [...known, ...unknown]
}
