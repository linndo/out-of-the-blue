// Lesen und Ändern von Ideen und Vorlieben, immer über visibleTo().
import type { CreateIdeaBody, Idea, MemberIdeas, UpdateIdeaBody, VetoBody } from '@psst/contract'
import { and, count, desc, eq, inArray, isNotNull, isNull, notExists, sql } from 'drizzle-orm'
import { claims, ideaContributors, ideaRecipients, ideas, vetoes } from '#db/secret'
import { assertWritable, type Viewer } from '../access.ts'
import type { Db, Tx } from '../db/client.ts'
import { members } from '../db/core.ts'
import { conflict, forbidden, notFound, unprocessable } from '../lib/problem.ts'
import { isClaimAnonymous } from './draws.ts'
import { hydrateIdeas } from './hydrate.ts'
import { assertImageUsable } from './images.ts'
import { assertOccasionUsable } from './occasions.ts'
import { addContributor, type IdeaRow, loadIdeaForUser, visibleTo } from './scope.ts'

// ---------- Lesen ----------

/** Ideen und Vorlieben für eine Person. Eigenes Profil: 404. */
export async function listMemberIdeas(
  db: Tx,
  viewer: Viewer,
  memberId: string,
): Promise<Omit<MemberIdeas, 'member'>> {
  if (memberId === viewer.memberId) throw notFound()
  const rows = await db
    .select()
    .from(ideas)
    .where(
      and(
        visibleTo(db, viewer),
        isNull(ideas.deletedAt),
        inArray(
          ideas.id,
          db
            .select({ id: ideaRecipients.ideaId })
            .from(ideaRecipients)
            .where(eq(ideaRecipients.memberId, memberId)),
        ),
      ),
    )
    .orderBy(desc(ideas.createdAt), desc(ideas.id))
  const all = await hydrateIdeas(db, viewer, rows)
  const preferences = all.filter((i) => i.kind === 'preference')
  const open = all.filter((i) => i.kind === 'idea' && i.givenAt === null)
  const given = all
    .filter((i) => i.kind === 'idea' && i.givenAt !== null)
    .sort((a, b) => (b.givenAt ?? '').localeCompare(a.givenAt ?? ''))
  // Ideen mit Veto rutschen ans Ende.
  const ideasSorted = [
    ...open.filter((i) => i.vetoes.length === 0),
    ...open.filter((i) => i.vetoes.length > 0),
  ]
  return { preferences, ideas: ideasSorted, given }
}

/** Offene Ideen (nicht verschenkt, ohne Veto) je Person, wie das Profil sie sieht. */
export async function openIdeaCounts(db: Tx, viewer: Viewer): Promise<Map<string, number>> {
  const rows = await db
    .select({ memberId: ideaRecipients.memberId, n: count() })
    .from(ideas)
    .innerJoin(ideaRecipients, eq(ideaRecipients.ideaId, ideas.id))
    .where(
      and(
        visibleTo(db, viewer),
        eq(ideas.kind, 'idea'),
        isNull(ideas.deletedAt),
        isNull(ideas.givenAt),
        notExists(db.select({ one: sql`1` }).from(vetoes).where(eq(vetoes.ideaId, ideas.id))),
      ),
    )
    .groupBy(ideaRecipients.memberId)
  return new Map(rows.map((r) => [r.memberId, Number(r.n)]))
}

export async function getIdea(db: Tx, userId: string, ideaId: string): Promise<Idea> {
  const { viewer, row } = await loadIdeaForUser(db, userId, ideaId)
  return one(await hydrateIdeas(db, viewer, [row]))
}

/** Papierkorb: gelöschte, sichtbare Einträge der letzten 30 Tage. */
export async function listTrash(db: Tx, viewer: Viewer): Promise<Idea[]> {
  const rows = await db
    .select()
    .from(ideas)
    .where(and(visibleTo(db, viewer), isNotNull(ideas.deletedAt)))
    .orderBy(desc(ideas.deletedAt), desc(ideas.id))
  return hydrateIdeas(db, viewer, rows)
}

// ---------- Ändern ----------

async function validateRecipients(
  tx: Tx,
  viewer: Viewer,
  recipientIds: string[],
  ideaId?: string,
): Promise<string[]> {
  const unique = [...new Set(recipientIds)]
  if (unique.includes(viewer.memberId)) throw unprocessable('recipient_is_self')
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
  if (found.length !== unique.length) throw unprocessable('invalid_recipients')
  if (ideaId) {
    const contributors = await tx
      .select({ memberId: ideaContributors.memberId })
      .from(ideaContributors)
      .where(and(eq(ideaContributors.ideaId, ideaId), inArray(ideaContributors.memberId, unique)))
    if (contributors.length > 0) throw unprocessable('recipient_is_contributor')
  }
  return unique
}

export async function createIdea(
  db: Db,
  viewer: Viewer,
  body: CreateIdeaBody,
): Promise<{ idea: Idea; created: boolean }> {
  assertWritable(viewer)
  return db.transaction(async (tx) => {
    const recipients = await validateRecipients(tx, viewer, body.recipientIds)
    if (body.imageId) await assertImageUsable(tx, viewer, body.imageId, body.id)
    if (body.occasionId) await assertOccasionUsable(tx, viewer, body.occasionId)
    const [row] = await tx
      .insert(ideas)
      .values({
        ...(body.id ? { id: body.id } : {}),
        groupId: viewer.groupId,
        kind: body.kind,
        title: body.title,
        note: body.note || null,
        url: body.url ?? null,
        priceCents: body.priceCents ?? null,
        imageId: body.imageId ?? null,
        occasionId: body.occasionId ?? null,
        createdBy: viewer.memberId,
        updatedBy: viewer.memberId,
      })
      .onConflictDoNothing({ target: ideas.id })
      .returning()
    if (!row) {
      // Dieselbe Geräte-ID kam schon einmal an: den vorhandenen Eintrag liefern.
      const [existing] = await tx
        .select()
        .from(ideas)
        .where(
          and(
            eq(ideas.id, body.id ?? ''),
            eq(ideas.groupId, viewer.groupId),
            eq(ideas.createdBy, viewer.memberId),
          ),
        )
      if (!existing) throw conflict('bad_request')
      return { idea: one(await hydrateIdeas(tx, viewer, [existing])), created: false }
    }
    await tx
      .insert(ideaRecipients)
      .values(recipients.map((memberId) => ({ ideaId: row.id, groupId: viewer.groupId, memberId })))
    await addContributor(tx, viewer, row.id)
    return { idea: one(await hydrateIdeas(tx, viewer, [row])), created: true }
  })
}

export async function updateIdea(
  db: Db,
  userId: string,
  ideaId: string,
  body: UpdateIdeaBody,
): Promise<Idea> {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    if (row.deletedAt) throw notFound()
    if (body.version !== row.version) {
      const current = one(await hydrateIdeas(tx, viewer, [row]))
      throw conflict('version_conflict', { current })
    }
    const kindChanges = body.kind !== undefined && body.kind !== row.kind
    if (kindChanges && body.kind === 'preference') {
      const [claim] = await tx.select().from(claims).where(eq(claims.ideaId, row.id))
      if (claim || row.givenAt) throw conflict('already_claimed')
    }
    if (body.imageId) await assertImageUsable(tx, viewer, body.imageId, row.id, row.imageId)
    if (body.occasionId) await assertOccasionUsable(tx, viewer, body.occasionId)
    let recipients: string[] | undefined
    if (body.recipientIds) {
      recipients = await validateRecipients(tx, viewer, body.recipientIds, row.id)
    }
    const [updated] = await tx
      .update(ideas)
      .set({
        ...(body.kind !== undefined ? { kind: body.kind } : {}),
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.note !== undefined ? { note: body.note || null } : {}),
        ...(body.url !== undefined ? { url: body.url } : {}),
        ...(body.priceCents !== undefined ? { priceCents: body.priceCents } : {}),
        ...(body.imageId !== undefined ? { imageId: body.imageId } : {}),
        ...(body.occasionId !== undefined ? { occasionId: body.occasionId } : {}),
        version: sql`${ideas.version} + 1`,
        updatedBy: viewer.memberId,
        updatedAt: sql`now()`,
      })
      .where(eq(ideas.id, row.id))
      .returning()
    if (recipients) {
      await tx.delete(ideaRecipients).where(eq(ideaRecipients.ideaId, row.id))
      await tx
        .insert(ideaRecipients)
        .values(
          recipients.map((memberId) => ({ ideaId: row.id, groupId: viewer.groupId, memberId })),
        )
    }
    await addContributor(tx, viewer, row.id)
    return one(await hydrateIdeas(tx, viewer, [updated as IdeaRow]))
  })
}

/** Löschen (Papierkorb) und Wiederherstellen zählen als Änderung. */
async function setDeleted(db: Db, userId: string, ideaId: string, deleted: boolean) {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    if ((row.deletedAt !== null) === deleted) {
      if (deleted) throw notFound()
      return one(await hydrateIdeas(tx, viewer, [row]))
    }
    const [updated] = await tx
      .update(ideas)
      .set({
        deletedAt: deleted ? sql`now()` : null,
        version: sql`${ideas.version} + 1`,
        updatedBy: viewer.memberId,
        updatedAt: sql`now()`,
      })
      .where(eq(ideas.id, row.id))
      .returning()
    await addContributor(tx, viewer, row.id)
    return one(await hydrateIdeas(tx, viewer, [updated as IdeaRow]))
  })
}

export const deleteIdea = (db: Db, userId: string, ideaId: string) =>
  setDeleted(db, userId, ideaId, true)
export const restoreIdea = (db: Db, userId: string, ideaId: string) =>
  setDeleted(db, userId, ideaId, false)

/** Veto setzen oder ändern. Ändert weder Version noch „zuletzt geändert“. */
export async function setVeto(db: Db, userId: string, ideaId: string, body: VetoBody) {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    if (row.deletedAt) throw notFound()
    await tx
      .insert(vetoes)
      .values({
        ideaId: row.id,
        groupId: viewer.groupId,
        memberId: viewer.memberId,
        reason: body.reason,
        note: body.note || null,
      })
      .onConflictDoUpdate({
        target: [vetoes.ideaId, vetoes.memberId],
        set: { reason: body.reason, note: body.note || null },
      })
    await addContributor(tx, viewer, row.id)
    return one(await hydrateIdeas(tx, viewer, [row]))
  })
}

/** Veto zurücknehmen: nur das eigene. */
export async function removeVeto(db: Db, userId: string, ideaId: string) {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    const removed = await tx
      .delete(vetoes)
      .where(and(eq(vetoes.ideaId, row.id), eq(vetoes.memberId, viewer.memberId)))
      .returning()
    if (removed.length === 0) throw notFound()
    return one(await hydrateIdeas(tx, viewer, [row]))
  })
}

/**
 * Kaufvermerk. Höchstens einer je Idee: Der Primärschlüssel auf idea_id
 * entscheidet, wer zuerst kam. Ändert weder Version noch „zuletzt geändert“.
 */
export async function claimIdea(
  db: Db,
  userId: string,
  ideaId: string,
  opts: { confirmVeto?: boolean | undefined; today: string },
) {
  return db.transaction(async (tx) => {
    // Gesperrt, damit die Idee nicht im selben Moment gelöscht oder zur Vorliebe wird.
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    if (row.deletedAt) throw notFound()
    if (row.kind !== 'idea' || row.givenAt) throw conflict('already_claimed')
    if (!opts.confirmVeto) {
      const [veto] = await tx.select().from(vetoes).where(eq(vetoes.ideaId, row.id)).limit(1)
      if (veto) throw conflict('idea_vetoed')
    }
    const anonymous = await isClaimAnonymous(tx, viewer, row.id, opts.today)
    const inserted = await tx
      .insert(claims)
      .values({
        ideaId: row.id,
        groupId: viewer.groupId,
        memberId: viewer.memberId,
        isAnonymous: anonymous,
      })
      .onConflictDoNothing({ target: claims.ideaId })
      .returning()
    if (inserted.length === 0) throw conflict('already_claimed')
    // Anonym bleibt anonym, auch für die Regel „wer mitgewirkt hat, kann den
    // Eintrag nicht bekommen“: deren Fehlermeldung würde sonst verraten, wer kauft.
    if (!anonymous) await addContributor(tx, viewer, row.id)
    return one(await hydrateIdeas(tx, viewer, [row]))
  })
}

/** Kaufvermerk zurücknehmen: nur der eigene. Hebt auch „verschenkt“ auf. */
export async function unclaimIdea(db: Db, userId: string, ideaId: string) {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    const [claim] = await tx.select().from(claims).where(eq(claims.ideaId, row.id))
    if (!claim) throw conflict('not_claimed')
    if (claim.memberId !== viewer.memberId) throw forbidden('not_claimer')
    await tx.delete(claims).where(eq(claims.ideaId, row.id))
    let current = row
    if (row.givenAt) {
      const [updated] = await tx
        .update(ideas)
        .set({ givenAt: null })
        .where(eq(ideas.id, row.id))
        .returning()
      current = updated as IdeaRow
    }
    return one(await hydrateIdeas(tx, viewer, [current]))
  })
}

/** Verschenkt: nur wer gekauft hat. Wandert in „Schon verschenkt“. */
export async function markGiven(db: Db, userId: string, ideaId: string) {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    if (row.deletedAt) throw notFound()
    const [claim] = await tx.select().from(claims).where(eq(claims.ideaId, row.id))
    if (!claim) throw conflict('not_claimed')
    if (claim.memberId !== viewer.memberId) throw forbidden('not_claimer')
    if (row.givenAt) return one(await hydrateIdeas(tx, viewer, [row]))
    const [updated] = await tx
      .update(ideas)
      .set({ givenAt: sql`now()` })
      .where(eq(ideas.id, row.id))
      .returning()
    return one(await hydrateIdeas(tx, viewer, [updated as IdeaRow]))
  })
}

function one<T>(items: T[]): T {
  const [first] = items
  if (first === undefined) throw notFound()
  return first
}
