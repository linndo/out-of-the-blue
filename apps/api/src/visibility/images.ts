// Bilder (Fotos, Vorschaubilder). Sichtbar ist ein Bild nur
// - über eine Idee, die das anfragende Profil sehen darf, oder
// - solange es an keiner Idee hängt, für das Profil, das es hochgeladen hat.
// Alles andere ist 404, gleich wie ein Bild, das es nicht gibt.
import type { ImageInfo } from '@psst/contract'
import { and, eq, inArray, lt, ne, notExists, or, sql } from 'drizzle-orm'
import { ideas, images } from '#db/secret'
import { resolveViewer, type Viewer } from '../access.ts'
import type { Db, Tx } from '../db/client.ts'
import { memberAccess } from '../db/core.ts'
import type { ProcessedImage } from '../lib/images.ts'
import { conflict, notFound, unprocessable } from '../lib/problem.ts'
import type { BlobStorage } from '../storage.ts'
import { loadIdeaForUser, visibleTo } from './scope.ts'

type ImageRow = typeof images.$inferSelect

export type ImageFile = { id: string; data: Uint8Array }

const info = (row: ImageRow): ImageInfo => ({ id: row.id, width: row.width, height: row.height })

const keyFor = (groupId: string, imageId: string) => `${groupId}/${imageId}.webp`

/** Kein Eintrag verweist auf das Bild. */
function unattached(db: Tx, exceptIdeaId?: string) {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(ideas)
      .where(
        and(eq(ideas.imageId, images.id), exceptIdeaId ? ne(ideas.id, exceptIdeaId) : undefined),
      ),
  )
}

/**
 * Speichert ein schon neu kodiertes Bild. Kommt dieselbe Geräte-ID noch einmal
 * vom selben Profil, gilt das vorhandene Bild.
 */
export async function storeImage(
  db: Db,
  storage: BlobStorage,
  viewer: Viewer,
  image: ProcessedImage,
  id?: string,
): Promise<ImageInfo> {
  if (id) {
    const [existing] = await db.select().from(images).where(eq(images.id, id))
    if (existing) {
      if (existing.groupId === viewer.groupId && existing.createdBy === viewer.memberId) {
        return info(existing)
      }
      throw conflict('bad_request')
    }
  }
  const imageId = id ?? crypto.randomUUID()
  const storageKey = keyFor(viewer.groupId, imageId)
  const [row] = await db
    .insert(images)
    .values({
      id: imageId,
      groupId: viewer.groupId,
      storageKey,
      width: image.width,
      height: image.height,
      createdBy: viewer.memberId,
    })
    .onConflictDoNothing({ target: images.id })
    .returning()
  if (!row) throw conflict('bad_request')
  try {
    await storage.put(storageKey, image.data)
  } catch (err) {
    await db.delete(images).where(eq(images.id, imageId))
    throw err
  }
  return info(row)
}

async function readFile(storage: BlobStorage, row: ImageRow): Promise<ImageFile> {
  const data = await storage.get(row.storageKey)
  if (!data) throw notFound()
  return { id: row.id, data }
}

/** Bild einer Idee; verborgene Idee oder Idee ohne Bild = 404. */
export async function loadIdeaImage(
  db: Db,
  storage: BlobStorage,
  userId: string,
  ideaId: string,
): Promise<ImageFile> {
  const { row } = await loadIdeaForUser(db, userId, ideaId)
  if (!row.imageId) throw notFound()
  const [image] = await db.select().from(images).where(eq(images.id, row.imageId))
  if (!image) throw notFound()
  return readFile(storage, image)
}

/** Ein Bild direkt (für die Vorschau vor dem Speichern). */
export async function loadImage(
  db: Db,
  storage: BlobStorage,
  userId: string,
  imageId: string,
): Promise<ImageFile> {
  const [hit] = await db
    .select({ groupId: images.groupId })
    .from(images)
    .innerJoin(
      memberAccess,
      and(eq(memberAccess.groupId, images.groupId), eq(memberAccess.userId, userId)),
    )
    .where(eq(images.id, imageId))
  if (!hit) throw notFound()
  const viewer = await resolveViewer(db, userId, hit.groupId)
  const [image] = await db
    .select()
    .from(images)
    .where(
      and(
        eq(images.id, imageId),
        eq(images.groupId, viewer.groupId),
        or(
          and(eq(images.createdBy, viewer.memberId), unattached(db)),
          sql`exists (${db
            .select({ one: sql`1` })
            .from(ideas)
            .where(and(eq(ideas.imageId, images.id), visibleTo(db, viewer)))})`,
        ),
      ),
    )
  if (!image) throw notFound()
  return readFile(storage, image)
}

/**
 * Darf das Profil dieses Bild an eine Idee hängen? Nur eigene Bilder, die an
 * keiner anderen Idee hängen, oder das Bild, das die Idee schon hat.
 */
export async function assertImageUsable(
  tx: Tx,
  viewer: Viewer,
  imageId: string,
  ideaId?: string,
  currentImageId?: string | null,
) {
  if (imageId === currentImageId) return
  const [image] = await tx
    .select({ id: images.id })
    .from(images)
    .where(
      and(
        eq(images.id, imageId),
        eq(images.groupId, viewer.groupId),
        eq(images.createdBy, viewer.memberId),
        unattached(tx, ideaId),
      ),
    )
  if (!image) throw unprocessable('invalid_image')
}

export async function imageInfos(tx: Tx, imageIds: string[]): Promise<Map<string, ImageInfo>> {
  if (imageIds.length === 0) return new Map()
  const rows = await tx.select().from(images).where(inArray(images.id, imageIds))
  return new Map(rows.map((r) => [r.id, info(r)]))
}

/** Bilder ohne Idee, älter als einen Tag, samt Datei löschen. */
export async function purgeUnattachedImages(db: Db, storage: BlobStorage): Promise<number> {
  const rows = await db
    .delete(images)
    .where(and(lt(images.createdAt, sql`now() - interval '1 day'`), unattached(db)))
    .returning({ storageKey: images.storageKey })
  for (const row of rows) await storage.delete(row.storageKey)
  return rows.length
}

/** Speicherpräfix aller Bilder einer Gruppe (zum Löschen der Gruppe). */
export const groupStoragePrefix = (groupId: string) => `${groupId}/`
