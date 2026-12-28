// Anlässe (Spezifikation 7). Wer bei einem Anlass gefeiert wird, sieht ihn
// nicht: nicht in der Terminliste, nicht als nächsten Anlass, nicht an
// zugeordneten Ideen. Abrufen antwortet mit demselben 404 wie „gibt es nicht“.
// Geburtstage berechnet das Backend aus den Profilen; der eigene fehlt.
import type {
  CreateOccasionBody,
  DrawInfo,
  MemberRef,
  Occasion,
  OccasionList,
  OccasionRef,
  OccasionSummary,
  OccasionType,
  Pair,
  RoundInfo,
  UpdateOccasionBody,
} from '@psst/contract'
import { addDays, canDraw, daysBetween, nextBirthday, normalizePair } from '@psst/contract'
import {
  type AnyColumn,
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm'
import { drawExclusions, drawParticipants, ideas, occasionPeople, occasions } from '#db/secret'
import { assertOrganizer, assertWritable, resolveViewer, type Viewer } from '../access.ts'
import type { Db, Tx } from '../db/client.ts'
import { groups, memberAccess, members } from '../db/core.ts'
import { conflict, notFound, unprocessable } from '../lib/problem.ts'
import { memberRefs, refOf, refsInOrder } from './refs.ts'

export type OccasionRow = typeof occasions.$inferSelect

// ---------- Sichtbarkeit ----------

/** Das Profil wird bei diesem Anlass nicht gefeiert. */
function notCelebrating(db: Tx, memberId: string | AnyColumn): SQL {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(occasionPeople)
      .where(
        and(eq(occasionPeople.occasionId, occasions.id), eq(occasionPeople.memberId, memberId)),
      ),
  )
}

/** Alle Anlässe der Gruppe, die das anfragende Profil sehen darf. */
export function occasionVisibleTo(db: Tx, viewer: Viewer): SQL {
  return and(eq(occasions.groupId, viewer.groupId), notCelebrating(db, viewer.memberId)) as SQL
}

/**
 * Lädt einen Anlass über die Zugänge des Geräts. Verborgen und nicht
 * vorhanden enden beide im selben 404.
 */
export async function loadOccasionForUser(
  db: Tx,
  userId: string,
  occasionId: string,
  opts: { forUpdate?: boolean } = {},
): Promise<{ viewer: Viewer; row: OccasionRow }> {
  const [hit] = await db
    .select({ groupId: occasions.groupId })
    .from(occasions)
    .innerJoin(
      memberAccess,
      and(eq(memberAccess.groupId, occasions.groupId), eq(memberAccess.userId, userId)),
    )
    .innerJoin(members, and(eq(members.id, memberAccess.memberId), isNull(members.removedAt)))
    .where(and(eq(occasions.id, occasionId), notCelebrating(db, memberAccess.memberId)))
  if (!hit) throw notFound()
  const viewer = await resolveViewer(db, userId, hit.groupId)
  const query = db
    .select()
    .from(occasions)
    .where(and(eq(occasions.id, occasionId), occasionVisibleTo(db, viewer)))
  const [row] = opts.forUpdate ? await query.for('update') : await query
  if (!row) throw notFound()
  return { viewer, row }
}

// ---------- Lesen ----------

const TYPE_ORDER: Record<OccasionType, number> = {
  birthday: 0,
  christmas: 1,
  wedding: 2,
  secret_santa: 3,
  other: 4,
}

/** Nach Datum, dann Art, dann Titel bzw. Name: immer dieselbe Reihenfolge. */
function byDate(a: OccasionSummary, b: OccasionSummary): number {
  return (
    a.date.localeCompare(b.date) ||
    TYPE_ORDER[a.type] - TYPE_ORDER[b.type] ||
    (a.title ?? a.people[0]?.name ?? '').localeCompare(b.title ?? b.people[0]?.name ?? '', 'de') ||
    (a.id ?? a.people[0]?.id ?? '').localeCompare(b.id ?? b.people[0]?.id ?? '')
  )
}

async function peopleByOccasion(db: Tx, ids: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (ids.length === 0) return map
  const rows = await db
    .select({ occasionId: occasionPeople.occasionId, memberId: occasionPeople.memberId })
    .from(occasionPeople)
    .where(inArray(occasionPeople.occasionId, ids))
  for (const r of rows) map.set(r.occasionId, [...(map.get(r.occasionId) ?? []), r.memberId])
  return map
}

function summary(row: OccasionRow, people: MemberRef[], today: string): OccasionSummary {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    date: row.date,
    daysUntil: daysBetween(today, row.date),
    people,
    budgetCents: row.budgetCents,
  }
}

/** Geburtstage aller aktiven Personen außer dem anfragenden Profil. */
async function birthdays(
  db: Tx,
  viewer: Viewer,
  today: string,
  refs: Map<string, MemberRef>,
): Promise<OccasionSummary[]> {
  const rows = await db
    .select({ id: members.id, day: members.birthDay, month: members.birthMonth })
    .from(members)
    .where(
      and(
        eq(members.groupId, viewer.groupId),
        isNull(members.removedAt),
        ne(members.id, viewer.memberId),
      ),
    )
  return rows.flatMap((m) => {
    if (m.day === null || m.month === null) return []
    const date = nextBirthday(m.day, m.month, today)
    return [
      {
        id: null,
        type: 'birthday' as const,
        title: null,
        date,
        daysUntil: daysBetween(today, date),
        people: [refOf(refs, m.id)],
        budgetCents: null,
      },
    ]
  })
}

/** Terminliste: kommende Anlässe und Geburtstage, dazu Vergangenes der letzten zwölf Monate. */
export async function listOccasions(db: Tx, viewer: Viewer, today: string): Promise<OccasionList> {
  const rows = await db
    .select()
    .from(occasions)
    .where(and(occasionVisibleTo(db, viewer), gte(occasions.date, addDays(today, -365))))
  const refs = await memberRefs(db, viewer.groupId)
  const people = await peopleByOccasion(
    db,
    rows.map((r) => r.id),
  )
  const stored = rows.map((r) => summary(r, refsInOrder(refs, people.get(r.id) ?? []), today))
  const upcoming = [
    ...stored.filter((s) => s.date >= today),
    ...(await birthdays(db, viewer, today, refs)),
  ].sort(byDate)
  const past = stored.filter((s) => s.date < today).sort((a, b) => byDate(b, a))
  return { upcoming, past }
}

export async function nextOccasion(
  db: Tx,
  viewer: Viewer,
  today: string,
): Promise<OccasionSummary | null> {
  return (await listOccasions(db, viewer, today)).upcoming[0] ?? null
}

async function participantIds(db: Tx, occasionId: string): Promise<string[]> {
  const rows = await db
    .select({ memberId: drawParticipants.memberId })
    .from(drawParticipants)
    .where(eq(drawParticipants.occasionId, occasionId))
  return rows.map((r) => r.memberId)
}

/** Teilnehmende, die noch in der Gruppe sind. Nur sie werden ausgelost. */
export async function activeParticipantIds(db: Tx, occasionId: string): Promise<string[]> {
  const rows = await db
    .select({ memberId: drawParticipants.memberId })
    .from(drawParticipants)
    .innerJoin(members, eq(members.id, drawParticipants.memberId))
    .where(and(eq(drawParticipants.occasionId, occasionId), isNull(members.removedAt)))
    .orderBy(asc(members.createdAt), asc(members.id))
  return rows.map((r) => r.memberId)
}

export async function exclusionPairs(db: Tx, occasionId: string): Promise<[string, string][]> {
  const rows = await db
    .select({ a: drawExclusions.memberA, b: drawExclusions.memberB })
    .from(drawExclusions)
    .where(eq(drawExclusions.occasionId, occasionId))
    .orderBy(asc(drawExclusions.memberA), asc(drawExclusions.memberB))
  return rows.map((r) => [r.a, r.b])
}

async function drawInfo(
  db: Tx,
  viewer: Viewer,
  row: OccasionRow,
  refs: Map<string, MemberRef>,
): Promise<DrawInfo> {
  const ids = await participantIds(db, row.id)
  return {
    participants: refsInOrder(refs, ids),
    exclusions: await exclusionPairs(db, row.id),
    drawnAt: row.drawnAt ? row.drawnAt.toISOString() : null,
    drawCount: row.drawCount,
    isParticipant: ids.includes(viewer.memberId),
  }
}

export async function toOccasion(
  db: Tx,
  viewer: Viewer,
  row: OccasionRow,
  today: string,
): Promise<Occasion> {
  if (row.type === 'birthday') throw notFound()
  const refs = await memberRefs(db, viewer.groupId)
  const people = (await peopleByOccasion(db, [row.id])).get(row.id) ?? []
  return {
    id: row.id,
    groupId: row.groupId,
    type: row.type,
    title: row.title,
    date: row.date,
    daysUntil: daysBetween(today, row.date),
    isPast: row.date < today,
    budgetCents: row.budgetCents,
    people: refsInOrder(refs, people),
    createdBy: refOf(refs, row.createdBy),
    createdAt: row.createdAt.toISOString(),
    draw: row.type === 'secret_santa' ? await drawInfo(db, viewer, row, refs) : null,
  }
}

export async function getOccasion(
  db: Tx,
  userId: string,
  occasionId: string,
  today: string,
): Promise<Occasion> {
  const { viewer, row } = await loadOccasionForUser(db, userId, occasionId)
  return toOccasion(db, viewer, row, today)
}

/**
 * Die Wichtelrunde der Gruppe: die kommende bzw. laufende, sonst die zuletzt
 * vergangene. Runden haben keine gefeierten Personen, alle sehen sie.
 */
export async function currentRound(
  db: Tx,
  viewer: Viewer,
  today: string,
): Promise<RoundInfo | null> {
  const base = and(occasionVisibleTo(db, viewer), eq(occasions.type, 'secret_santa'))
  const [upcoming] = await db
    .select()
    .from(occasions)
    .where(and(base, gte(occasions.date, today)))
    .orderBy(asc(occasions.date), asc(occasions.id))
    .limit(1)
  const [past] = upcoming
    ? []
    : await db
        .select()
        .from(occasions)
        .where(and(base, lt(occasions.date, today)))
        .orderBy(desc(occasions.date), desc(occasions.id))
        .limit(1)
  const row = upcoming ?? past
  if (!row) return null
  const ids = await participantIds(db, row.id)
  return {
    occasionId: row.id,
    title: row.title,
    date: row.date,
    daysUntil: daysBetween(today, row.date),
    isPast: row.date < today,
    drawnAt: row.drawnAt ? row.drawnAt.toISOString() : null,
    drawCount: row.drawCount,
    isParticipant: ids.includes(viewer.memberId),
  }
}

/** Kurzform der Anlässe zu Ideen, nur die sichtbaren. */
export async function occasionRefs(
  db: Tx,
  viewer: Viewer,
  ids: string[],
): Promise<Map<string, OccasionRef>> {
  const map = new Map<string, OccasionRef>()
  if (ids.length === 0) return map
  const rows = await db
    .select()
    .from(occasions)
    .where(and(occasionVisibleTo(db, viewer), inArray(occasions.id, [...new Set(ids)])))
  for (const r of rows) {
    if (r.type === 'birthday') continue
    map.set(r.id, { id: r.id, type: r.type, title: r.title, date: r.date })
  }
  return map
}

/** Eine Idee darf nur einem Anlass zugeordnet werden, den das Profil sieht. */
export async function assertOccasionUsable(tx: Tx, viewer: Viewer, occasionId: string) {
  const [row] = await tx
    .select({ id: occasions.id })
    .from(occasions)
    .where(and(eq(occasions.id, occasionId), occasionVisibleTo(tx, viewer)))
  if (!row) throw unprocessable('invalid_occasion')
}

// ---------- Prüfen ----------

/** Aktive Personen der Gruppe; sonst 422. */
async function assertActiveMembers(tx: Tx, viewer: Viewer, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return []
  const found = await tx
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.groupId, viewer.groupId),
        inArray(members.id, unique),
        isNull(members.removedAt),
      ),
    )
  if (found.length !== unique.length) throw unprocessable('invalid_people')
  return unique
}

/** Gefeierte Personen: nicht man selbst, nicht wer den Anlass angelegt hat. */
async function validatePeople(
  tx: Tx,
  viewer: Viewer,
  ids: string[],
  createdBy: string,
): Promise<string[]> {
  const unique = await assertActiveMembers(tx, viewer, ids)
  if (unique.includes(viewer.memberId)) throw unprocessable('celebrated_is_self')
  if (unique.includes(createdBy)) throw unprocessable('celebrated_is_creator')
  return unique
}

/** Ausschlüsse: zwei verschiedene Teilnehmende, geordnet und ohne Doppelte. */
export function normalizeExclusions(
  pairs: readonly Pair[],
  participants: readonly string[],
): [string, string][] {
  const allowed = new Set(participants)
  const seen = new Map<string, [string, string]>()
  for (const [a, b] of pairs) {
    if (a === b || !allowed.has(a) || !allowed.has(b)) throw unprocessable('invalid_exclusions')
    const pair = normalizePair(a, b)
    seen.set(pair.join('|'), pair)
  }
  return [...seen.values()].sort((x, y) => x.join('|').localeCompare(y.join('|')))
}

/** Geht es mit diesen Ausschlüssen auf? Erst ab drei Teilnehmenden prüfbar. */
export function assertSolvable(participants: readonly string[], exclusions: readonly Pair[]) {
  if (participants.length >= 3 && !canDraw(participants, exclusions)) {
    throw unprocessable('draw_impossible')
  }
}

/**
 * Je Gruppe höchstens eine kommende Wichtelrunde (Spezifikation 8: eine Runde
 * läuft von der Auslosung bis zum Ende des Termins). Sperrt die Gruppe, damit
 * zwei gleichzeitige Anfragen nicht beide durchkommen.
 */
export async function assertNoOtherRound(
  tx: Tx,
  groupId: string,
  today: string,
  exceptId: string | null,
) {
  await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for('update')
  const [other] = await tx
    .select({ id: occasions.id })
    .from(occasions)
    .where(
      and(
        eq(occasions.groupId, groupId),
        eq(occasions.type, 'secret_santa'),
        gte(occasions.date, today),
        exceptId ? ne(occasions.id, exceptId) : undefined,
      ),
    )
    .limit(1)
  if (other) throw conflict('round_exists')
}

async function replaceParticipants(tx: Tx, row: OccasionRow, ids: string[]) {
  // Wer wegfällt, verliert auch seine Ausschlüsse (Fremdschlüssel mit cascade).
  await tx
    .delete(drawParticipants)
    .where(
      and(
        eq(drawParticipants.occasionId, row.id),
        ids.length > 0 ? notInArray(drawParticipants.memberId, ids) : undefined,
      ),
    )
  if (ids.length > 0) {
    await tx
      .insert(drawParticipants)
      .values(ids.map((memberId) => ({ occasionId: row.id, groupId: row.groupId, memberId })))
      .onConflictDoNothing()
  }
}

export async function replaceExclusions(tx: Tx, row: OccasionRow, pairs: [string, string][]) {
  await tx.delete(drawExclusions).where(eq(drawExclusions.occasionId, row.id))
  if (pairs.length > 0) {
    await tx.insert(drawExclusions).values(
      pairs.map(([memberA, memberB]) => ({
        occasionId: row.id,
        groupId: row.groupId,
        memberA,
        memberB,
      })),
    )
  }
}

// ---------- Ändern ----------

/** Neuer Anlass. Wichtelrunden: Teilnehmende (Standard: alle) und Ausschlüsse. */
export async function createOccasion(
  db: Db,
  viewer: Viewer,
  body: CreateOccasionBody,
  today: string,
): Promise<Occasion> {
  assertWritable(viewer)
  return db.transaction(async (tx) => {
    const isRound = body.type === 'secret_santa'
    if (isRound && (body.peopleIds?.length ?? 0) > 0) throw unprocessable('invalid_people')
    if (!isRound && (body.participantIds !== undefined || body.exclusions !== undefined)) {
      throw conflict('not_a_round')
    }
    const people = isRound
      ? []
      : await validatePeople(tx, viewer, body.peopleIds ?? [], viewer.memberId)
    let participants: string[] = []
    let exclusions: [string, string][] = []
    if (isRound) {
      if (body.date < today) throw conflict('round_over')
      await assertNoOtherRound(tx, viewer.groupId, today, null)
      participants = body.participantIds
        ? await assertActiveMembers(tx, viewer, body.participantIds)
        : await allActiveMembers(tx, viewer.groupId)
      exclusions = normalizeExclusions(body.exclusions ?? [], participants)
      assertSolvable(participants, exclusions)
    }
    const [row] = await tx
      .insert(occasions)
      .values({
        groupId: viewer.groupId,
        type: body.type,
        title: body.title,
        date: body.date,
        budgetCents: body.budgetCents ?? null,
        createdBy: viewer.memberId,
      })
      .returning()
    if (!row) throw new Error('Anlass nicht angelegt')
    if (people.length > 0) {
      await tx
        .insert(occasionPeople)
        .values(people.map((memberId) => ({ occasionId: row.id, groupId: row.groupId, memberId })))
    }
    if (isRound) {
      await replaceParticipants(tx, row, participants)
      await replaceExclusions(tx, row, exclusions)
    }
    return toOccasion(tx, viewer, row, today)
  })
}

async function allActiveMembers(tx: Tx, groupId: string): Promise<string[]> {
  const rows = await tx
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.groupId, groupId), isNull(members.removedAt)))
    .orderBy(asc(members.createdAt), asc(members.id))
  return rows.map((r) => r.id)
}

/**
 * Ändern darf jedes Profil, das den Anlass sieht. Eine ausgeloste Runde
 * ändert nur noch die Gründung der Gruppe, Teilnehmende nur beim Neu-Auslosen.
 */
export async function updateOccasion(
  db: Db,
  userId: string,
  occasionId: string,
  body: UpdateOccasionBody,
  today: string,
): Promise<Occasion> {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadOccasionForUser(tx, userId, occasionId, { forUpdate: true })
    assertWritable(viewer)
    const isRound = row.type === 'secret_santa'
    const drawn = row.drawnAt !== null
    if (drawn) assertOrganizer(viewer)
    if (body.peopleIds !== undefined && isRound && body.peopleIds.length > 0) {
      throw unprocessable('invalid_people')
    }
    if (body.participantIds !== undefined) {
      if (!isRound) throw conflict('not_a_round')
      if (drawn) throw conflict('already_drawn')
    }
    const date = body.date ?? row.date
    if (isRound && body.date !== undefined && date >= today) {
      await assertNoOtherRound(tx, viewer.groupId, today, row.id)
    }
    if (body.peopleIds !== undefined && !isRound) {
      const people = await validatePeople(tx, viewer, body.peopleIds, row.createdBy)
      await tx.delete(occasionPeople).where(eq(occasionPeople.occasionId, row.id))
      if (people.length > 0) {
        await tx
          .insert(occasionPeople)
          .values(
            people.map((memberId) => ({ occasionId: row.id, groupId: row.groupId, memberId })),
          )
      }
    }
    if (body.participantIds !== undefined) {
      const participants = await assertActiveMembers(tx, viewer, body.participantIds)
      await replaceParticipants(tx, row, participants)
      assertSolvable(await activeParticipantIds(tx, row.id), await exclusionPairs(tx, row.id))
    }
    const changes = {
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.date !== undefined ? { date: body.date } : {}),
      ...(body.budgetCents !== undefined ? { budgetCents: body.budgetCents } : {}),
    }
    const [updated] =
      Object.keys(changes).length > 0
        ? await tx.update(occasions).set(changes).where(eq(occasions.id, row.id)).returning()
        : [row]
    return toOccasion(tx, viewer, updated ?? row, today)
  })
}

/** Löschen: Zugeordnete Ideen bleiben, nur ohne Anlass. Ausgeloste Runden: nur die Gründung. */
export async function deleteOccasion(db: Db, userId: string, occasionId: string) {
  await db.transaction(async (tx) => {
    const { viewer, row } = await loadOccasionForUser(tx, userId, occasionId, { forUpdate: true })
    assertWritable(viewer)
    if (row.drawnAt) assertOrganizer(viewer)
    await tx.update(ideas).set({ occasionId: null }).where(eq(ideas.occasionId, row.id))
    await tx.delete(occasions).where(eq(occasions.id, row.id))
  })
}

/** Wichtelgruppe: Sie beginnt mit genau einer Runde; wer gründet, macht mit. */
export async function createFirstRound(
  tx: Tx,
  groupId: string,
  organizerId: string,
  round: { title: string; date: string; budgetCents?: number | null | undefined },
  today: string,
) {
  if (round.date < today) throw conflict('round_over')
  const [row] = await tx
    .insert(occasions)
    .values({
      groupId,
      type: 'secret_santa',
      title: round.title,
      date: round.date,
      budgetCents: round.budgetCents ?? null,
      createdBy: organizerId,
    })
    .returning()
  if (!row) throw new Error('Runde nicht angelegt')
  await replaceParticipants(tx, row, [organizerId])
}

/**
 * Wer einer Wichtelgruppe beitritt oder dort angelegt wird, macht bei der
 * kommenden Runde mit, solange noch nicht ausgelost ist.
 */
export async function joinOpenRound(tx: Tx, groupId: string, memberId: string, today: string) {
  const [group] = await tx.select({ mode: groups.mode }).from(groups).where(eq(groups.id, groupId))
  if (group?.mode !== 'secret_santa') return
  const rounds = await tx
    .select()
    .from(occasions)
    .where(
      and(
        eq(occasions.groupId, groupId),
        eq(occasions.type, 'secret_santa'),
        gte(occasions.date, today),
        isNull(occasions.drawnAt),
      ),
    )
  for (const row of rounds) {
    await tx
      .insert(drawParticipants)
      .values({ occasionId: row.id, groupId, memberId })
      .onConflictDoNothing()
  }
}
