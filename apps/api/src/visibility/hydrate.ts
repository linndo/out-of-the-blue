// Baut aus sichtbaren Zeilen die Antwortobjekte. Bekommt nur Zeilen, die
// visibleTo() schon gefiltert hat.
import type { Claim, Idea, Veto } from '@psst/contract'
import { asc, count, inArray } from 'drizzle-orm'
import { claims, comments, ideaRecipients, vetoes } from '#db/secret'
import type { Viewer } from '../access.ts'
import type { Tx } from '../db/client.ts'
import { imageInfos } from './images.ts'
import { occasionRefs } from './occasions.ts'
import { memberRefs, refOf as ref } from './refs.ts'
import type { IdeaRow } from './scope.ts'

const iso = (d: Date) => d.toISOString()
const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null)

export async function hydrateIdeas(db: Tx, viewer: Viewer, rows: IdeaRow[]): Promise<Idea[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const refs = await memberRefs(db, viewer.groupId)
  const recipientRows = await db
    .select()
    .from(ideaRecipients)
    .where(inArray(ideaRecipients.ideaId, ids))
  const vetoRows = await db
    .select()
    .from(vetoes)
    .where(inArray(vetoes.ideaId, ids))
    .orderBy(asc(vetoes.createdAt))
  const claimRows = await db.select().from(claims).where(inArray(claims.ideaId, ids))
  const commentCounts = await db
    .select({ ideaId: comments.ideaId, n: count() })
    .from(comments)
    .where(inArray(comments.ideaId, ids))
    .groupBy(comments.ideaId)

  const imagesBy = await imageInfos(
    db,
    rows.flatMap((r) => (r.imageId ? [r.imageId] : [])),
  )
  // Nur Anlässe, die das Profil sehen darf; sonst bleibt das Feld leer.
  const occasionsBy = await occasionRefs(
    db,
    viewer,
    rows.flatMap((r) => (r.occasionId ? [r.occasionId] : [])),
  )

  const recipientsBy = groupBy(recipientRows, (r) => r.ideaId)
  const vetoesBy = groupBy(vetoRows, (v) => v.ideaId)
  const claimBy = new Map(claimRows.map((c) => [c.ideaId, c]))
  const commentsBy = new Map(commentCounts.map((c) => [c.ideaId, Number(c.n)]))

  return rows.map((row) => {
    const recipients = (recipientsBy.get(row.id) ?? [])
      .map((r) => ref(refs, r.memberId))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    const ideaVetoes: Veto[] = (vetoesBy.get(row.id) ?? []).map((v) => ({
      member: ref(refs, v.memberId),
      reason: v.reason,
      note: v.note,
      isMine: v.memberId === viewer.memberId,
      createdAt: iso(v.createdAt),
    }))
    const claimRow = claimBy.get(row.id)
    let claim: Claim | null = null
    if (claimRow) {
      const isMine = claimRow.memberId === viewer.memberId
      // Anonym: weder Name noch ID, nur das Kennzeichen für den eigenen Vermerk.
      claim = claimRow.isAnonymous
        ? { isAnonymous: true, isMine }
        : {
            isAnonymous: false,
            isMine,
            member: ref(refs, claimRow.memberId),
            createdAt: iso(claimRow.createdAt),
          }
    }
    return {
      id: row.id,
      groupId: row.groupId,
      kind: row.kind,
      title: row.title,
      note: row.note,
      url: row.url,
      priceCents: row.priceCents,
      image: row.imageId ? (imagesBy.get(row.imageId) ?? null) : null,
      occasion: row.occasionId ? (occasionsBy.get(row.occasionId) ?? null) : null,
      recipients,
      createdBy: ref(refs, row.createdBy),
      updatedBy: ref(refs, row.updatedBy),
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      version: row.version,
      givenAt: isoOrNull(row.givenAt),
      deletedAt: isoOrNull(row.deletedAt),
      vetoes: ideaVetoes,
      claim,
      commentCount: commentsBy.get(row.id) ?? 0,
    }
  })
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = map.get(k)
    if (list) list.push(item)
    else map.set(k, [item])
  }
  return map
}
