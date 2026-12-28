// Kommentare gehören zur Idee und sind genauso verborgen wie sie.
import type { Comment } from '@psst/contract'
import { asc, eq, sql } from 'drizzle-orm'
import { comments } from '#db/secret'
import { assertWritable, type Viewer } from '../access.ts'
import type { Db, Tx } from '../db/client.ts'
import { forbidden, notFound } from '../lib/problem.ts'
import { memberRefs, refOf } from './refs.ts'
import { addContributor, loadIdeaForUser } from './scope.ts'

type CommentRow = typeof comments.$inferSelect

async function toDto(db: Tx, viewer: Viewer, rows: CommentRow[]): Promise<Comment[]> {
  const refs = await memberRefs(db, viewer.groupId)
  return rows.map((r) => ({
    id: r.id,
    ideaId: r.ideaId,
    member: refOf(refs, r.memberId),
    text: r.text,
    isMine: r.memberId === viewer.memberId,
    createdAt: r.createdAt.toISOString(),
    editedAt: r.editedAt ? r.editedAt.toISOString() : null,
  }))
}

export async function listComments(db: Tx, userId: string, ideaId: string): Promise<Comment[]> {
  const { viewer, row } = await loadIdeaForUser(db, userId, ideaId)
  const rows = await db
    .select()
    .from(comments)
    .where(eq(comments.ideaId, row.id))
    .orderBy(asc(comments.createdAt), asc(comments.id))
  return toDto(db, viewer, rows)
}

export async function addComment(db: Db, userId: string, ideaId: string, text: string) {
  return db.transaction(async (tx) => {
    const { viewer, row } = await loadIdeaForUser(tx, userId, ideaId, { forUpdate: true })
    assertWritable(viewer)
    if (row.deletedAt) throw notFound()
    const [created] = await tx
      .insert(comments)
      .values({ ideaId: row.id, groupId: viewer.groupId, memberId: viewer.memberId, text })
      .returning()
    await addContributor(tx, viewer, row.id)
    const [dto] = await toDto(tx, viewer, [created as CommentRow])
    return dto as Comment
  })
}

/** Lädt einen eigenen Kommentar, dessen Idee das Gerät sehen darf. */
async function loadOwnComment(tx: Tx, userId: string, commentId: string) {
  const [comment] = await tx.select().from(comments).where(eq(comments.id, commentId))
  if (!comment) throw notFound()
  // Sichtbarkeit über die Idee prüfen: verborgen = 404 wie nicht vorhanden.
  const { viewer } = await loadIdeaForUser(tx, userId, comment.ideaId, { forUpdate: true })
  assertWritable(viewer)
  if (comment.memberId !== viewer.memberId) throw forbidden('not_author')
  return { viewer, comment }
}

export async function editComment(db: Db, userId: string, commentId: string, text: string) {
  return db.transaction(async (tx) => {
    const { viewer, comment } = await loadOwnComment(tx, userId, commentId)
    const [updated] = await tx
      .update(comments)
      .set({ text, editedAt: sql`now()` })
      .where(eq(comments.id, comment.id))
      .returning()
    const [dto] = await toDto(tx, viewer, [updated as CommentRow])
    return dto as Comment
  })
}

export async function deleteComment(db: Db, userId: string, commentId: string) {
  await db.transaction(async (tx) => {
    const { comment } = await loadOwnComment(tx, userId, commentId)
    await tx.delete(comments).where(eq(comments.id, comment.id))
  })
}
