// Wichtelrunden (Spezifikation 8). Ein Los sieht nur, wer es gezogen hat.
// Das gilt auch für die Person, die auslost, und für die Gründung der Gruppe.
// Es gibt keine Abfrage, die fremde Lose oder alle Lose liefert.
import type { DrawBody, MyDraw, Occasion, Pair } from '@psst/contract'
import { and, eq, gte, isNotNull, sql } from 'drizzle-orm'
import { drawAssignments, drawParticipants, ideaRecipients, occasions } from '#db/secret'
import { assertOrganizer, assertWritable, type Viewer } from '../access.ts'
import type { Db, Tx } from '../db/client.ts'
import { drawAssignment, type Random } from '../lib/draw.ts'
import { conflict, notFound, unprocessable } from '../lib/problem.ts'
import {
  activeParticipantIds,
  assertNoOtherRound,
  assertSolvable,
  exclusionPairs,
  loadOccasionForUser,
  normalizeExclusions,
  type OccasionRow,
  replaceExclusions,
  toOccasion,
} from './occasions.ts'
import { memberRefs, refOf } from './refs.ts'

function assertRound(row: OccasionRow) {
  if (row.type !== 'secret_santa') throw conflict('not_a_round')
}

/** Ausschlüsse festlegen. Geht es so nicht auf, antwortet das Backend sofort mit 422. */
export async function setExclusions(
  db: Db,
  userId: string,
  occasionId: string,
  pairs: readonly Pair[],
  today: string,
): Promise<Occasion> {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadOccasionForUser(tx, userId, occasionId, { forUpdate: true })
    assertWritable(viewer)
    assertRound(row)
    if (row.drawnAt) throw conflict('already_drawn')
    const participants = await activeParticipantIds(tx, row.id)
    const exclusions = normalizeExclusions(pairs, participants)
    assertSolvable(participants, exclusions)
    await replaceExclusions(tx, row, exclusions)
    return toOccasion(tx, viewer, row, today)
  })
}

/**
 * Auslosen. Das erste Mal darf jedes Profil, neu auslosen nur die Gründung:
 * Dann verfallen alle Lose. Die Antwort enthält kein einziges Los.
 */
export async function drawRound(
  db: Db,
  userId: string,
  occasionId: string,
  body: DrawBody,
  today: string,
  random?: Random,
): Promise<Occasion> {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadOccasionForUser(tx, userId, occasionId, { forUpdate: true })
    assertWritable(viewer)
    assertRound(row)
    if (row.date < today) throw conflict('round_over')
    if (row.drawnAt) assertOrganizer(viewer)
    await assertNoOtherRound(tx, viewer.groupId, today, row.id)

    const active = await activeParticipantIds(tx, row.id)
    const participants = body.participantIds
      ? await activeMembersOf(tx, viewer, body.participantIds)
      : active
    if (participants.length < 3) throw unprocessable('too_few_participants')
    const exclusions = body.exclusions
      ? normalizeExclusions(body.exclusions, participants)
      : (await exclusionPairs(tx, row.id)).filter(
          ([a, b]) => participants.includes(a) && participants.includes(b),
        )
    const { assignment } = drawAssignment(participants, exclusions, random)
    if (!assignment) throw unprocessable('draw_impossible')

    // Alles ersetzen: alte Lose verfallen, Teilnehmende und Ausschlüsse wie ausgelost.
    await tx.delete(drawAssignments).where(eq(drawAssignments.occasionId, row.id))
    await replaceExclusions(tx, row, [])
    await tx.delete(drawParticipants).where(eq(drawParticipants.occasionId, row.id))
    await tx
      .insert(drawParticipants)
      .values(
        participants.map((memberId) => ({ occasionId: row.id, groupId: row.groupId, memberId })),
      )
    await replaceExclusions(tx, row, exclusions)
    await tx.insert(drawAssignments).values(
      [...assignment].map(([giverId, recipientId]) => ({
        occasionId: row.id,
        groupId: row.groupId,
        giverId,
        recipientId,
      })),
    )
    const [updated] = await tx
      .update(occasions)
      .set({ drawnAt: sql`now()`, drawCount: sql`${occasions.drawCount} + 1` })
      .where(eq(occasions.id, row.id))
      .returning()
    return toOccasion(tx, viewer, updated ?? row, today)
  })
}

async function activeMembersOf(tx: Tx, viewer: Viewer, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)]
  const refs = await memberRefs(tx, viewer.groupId)
  if (unique.some((id) => !refs.has(id) || refs.get(id)?.removed)) {
    throw unprocessable('invalid_people')
  }
  // In Anlage-Reihenfolge, damit nichts von der Reihenfolge der Anfrage abhängt.
  return [...refs.keys()].filter((id) => unique.includes(id))
}

async function myAssignment(tx: Tx, viewer: Viewer, row: OccasionRow) {
  const [mine] = await tx
    .select()
    .from(drawAssignments)
    .where(
      and(eq(drawAssignments.occasionId, row.id), eq(drawAssignments.giverId, viewer.memberId)),
    )
  return mine
}

async function toMyDraw(
  tx: Tx,
  viewer: Viewer,
  row: OccasionRow,
  mine: typeof drawAssignments.$inferSelect,
): Promise<MyDraw> {
  const refs = await memberRefs(tx, viewer.groupId)
  return {
    occasionId: row.id,
    title: row.title,
    date: row.date,
    budgetCents: row.budgetCents,
    recipient: refOf(refs, mine.recipientId),
    openedAt: mine.openedAt ? mine.openedAt.toISOString() : null,
    drawCount: row.drawCount,
  }
}

/** Das eigene Los; ohne Los 404. Die ID des Profils kommt immer aus der Sitzung. */
export async function getMyDraw(db: Tx, userId: string, occasionId: string): Promise<MyDraw> {
  const { viewer, row } = await loadOccasionForUser(db, userId, occasionId)
  assertRound(row)
  const mine = await myAssignment(db, viewer, row)
  if (!mine) throw notFound()
  return toMyDraw(db, viewer, row, mine)
}

/** Päckchen geöffnet: merkt sich das erste Öffnen (für die Animation beim ersten Mal). */
export async function openMyDraw(db: Db, userId: string, occasionId: string): Promise<MyDraw> {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadOccasionForUser(tx, userId, occasionId)
    assertRound(row)
    const [mine] = await tx
      .update(drawAssignments)
      .set({ openedAt: sql`coalesce(${drawAssignments.openedAt}, now())` })
      .where(
        and(eq(drawAssignments.occasionId, row.id), eq(drawAssignments.giverId, viewer.memberId)),
      )
      .returning()
    if (!mine) throw notFound()
    return toMyDraw(tx, viewer, row, mine)
  })
}

/**
 * Kaufvermerk anonym? Ja, wenn die Gruppe wichtelt oder die kaufende Person
 * einen Empfänger der Idee in einer laufenden Runde gezogen hat (sonst
 * verriete der Name das Los). Eine Runde läuft von der Auslosung bis zum Ende
 * des Termins.
 */
export async function isClaimAnonymous(
  tx: Tx,
  viewer: Viewer,
  ideaId: string,
  today: string,
): Promise<boolean> {
  if (viewer.groupMode === 'secret_santa') return true
  const [hit] = await tx
    .select({ one: sql`1` })
    .from(drawAssignments)
    .innerJoin(occasions, eq(occasions.id, drawAssignments.occasionId))
    .innerJoin(
      ideaRecipients,
      and(
        eq(ideaRecipients.ideaId, ideaId),
        eq(ideaRecipients.memberId, drawAssignments.recipientId),
      ),
    )
    .where(
      and(
        eq(drawAssignments.giverId, viewer.memberId),
        eq(occasions.groupId, viewer.groupId),
        isNotNull(occasions.drawnAt),
        gte(occasions.date, today),
      ),
    )
    .limit(1)
  return hit !== undefined
}
