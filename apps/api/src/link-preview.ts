// Link-Vorschau: Titel und Bild aus den Open-Graph-Angaben. Sperrt ein Shop
// den Abruf, bleibt der Link mit dem Namen der Website stehen, ohne Fehler.
// Nur interne oder sonst unzulässige Adressen lehnt das Backend ab.
import type { LinkPreview } from '@psst/contract'
import { eq, lt } from 'drizzle-orm'
import type { Viewer } from './access.ts'
import type { Db } from './db/client.ts'
import { linkPreviews } from './db/core.ts'
import { processImage } from './lib/images.ts'
import { decodeHtml, hostLabel, parsePreview } from './lib/open-graph.ts'
import { unprocessable } from './lib/problem.ts'
import { FetchBlocked, type FetchPolicy, safeFetch } from './lib/safe-fetch.ts'
import type { BlobStorage } from './storage.ts'
import { storeImage } from './visibility/index.ts'

const MAX_PAGE_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const FRESH_OK_MS = 7 * 24 * 60 * 60_000
const FRESH_FAILED_MS = 24 * 60 * 60_000

type Cached = typeof linkPreviews.$inferSelect

async function fetchPage(url: string, policy: FetchPolicy): Promise<Omit<Cached, 'fetchedAt'>> {
  try {
    const page = await safeFetch(
      url,
      { maxBytes: MAX_PAGE_BYTES, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
      policy,
    )
    if (page.contentType.startsWith('image/')) {
      return { url, title: null, siteName: null, imageUrl: page.url, status: 'ok' }
    }
    if (!/html/i.test(page.contentType)) {
      return { url, title: null, siteName: null, imageUrl: null, status: 'ok' }
    }
    const preview = parsePreview(decodeHtml(page.body, page.contentType), page.url)
    return { url, ...preview, status: 'ok' }
  } catch (err) {
    if (err instanceof FetchBlocked) throw unprocessable('url_not_allowed')
    return { url, title: null, siteName: null, imageUrl: null, status: 'blocked' }
  }
}

async function cachedPage(db: Db, url: string, policy: FetchPolicy): Promise<Cached> {
  const [hit] = await db.select().from(linkPreviews).where(eq(linkPreviews.url, url))
  if (hit) {
    const age = Date.now() - hit.fetchedAt.getTime()
    if (age < (hit.status === 'ok' ? FRESH_OK_MS : FRESH_FAILED_MS)) return hit
  }
  const fresh = { ...(await fetchPage(url, policy)), fetchedAt: new Date() }
  await db
    .insert(linkPreviews)
    .values(fresh)
    .onConflictDoUpdate({ target: linkPreviews.url, set: fresh })
  return fresh
}

/** Vorschauen, die zu alt sind, um noch zu gelten, nicht länger aufheben. */
export async function purgeLinkPreviews(db: Db) {
  await db
    .delete(linkPreviews)
    .where(lt(linkPreviews.fetchedAt, new Date(Date.now() - FRESH_OK_MS)))
}

export async function linkPreview(
  deps: { db: Db; storage: BlobStorage; fetchPolicy: FetchPolicy },
  viewer: Viewer,
  rawUrl: string,
): Promise<LinkPreview> {
  const url = new URL(rawUrl).href
  const page = await cachedPage(deps.db, url, deps.fetchPolicy)
  let image: LinkPreview['image'] = null
  if (page.imageUrl) {
    try {
      const file = await safeFetch(
        page.imageUrl,
        { maxBytes: MAX_IMAGE_BYTES, accept: 'image/avif,image/webp,image/*;q=0.8' },
        deps.fetchPolicy,
      )
      image = await storeImage(deps.db, deps.storage, viewer, await processImage(file.body))
    } catch {
      // Ohne Bild weiter: Die Vorschau zeigt dann nur Titel und Website.
      image = null
    }
  }
  return { url, title: page.title, siteName: page.siteName ?? hostLabel(url), image }
}
