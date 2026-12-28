import { createRoute, z } from '@hono/zod-openapi'
import {
  IMAGE_LIMITS,
  ImageInfo,
  LinkPreview,
  LinkPreviewBody,
  Problem,
  UploadImageQuery,
} from '@psst/contract'
import type { Context } from 'hono'
import { assertWritable, resolveViewer } from '../access.ts'
import type { AppEnv } from '../context.ts'
import { processImage } from '../lib/images.ts'
import { ProblemError, unprocessable } from '../lib/problem.ts'
import { linkPreview } from '../link-preview.ts'
import { type ImageFile, loadIdeaImage, loadImage, storeImage } from '../visibility/index.ts'
import { body, errors, IdParam, json, router } from './common.ts'

const tags = ['Bilder']

const binary = {
  content: { 'image/webp': { schema: z.string().meta({ format: 'binary' }) } },
  description: 'Bild (WebP, ohne Metadaten)',
} as const

/**
 * Bilder ändern sich nie (neues Bild = neue ID). Trotzdem fragt der Browser
 * jedes Mal nach (private, no-cache), damit ein verborgenes Bild nicht aus dem
 * Zwischenspeicher kommt; die ETag-Antwort 304 spart dann die Übertragung.
 */
function sendImage(c: Context<AppEnv>, file: ImageFile) {
  const etag = `"${file.id}"`
  c.header('Cache-Control', 'private, no-cache')
  c.header('ETag', etag)
  if (c.req.header('if-none-match') === etag) return c.body(null, 304)
  c.header('Content-Type', 'image/webp')
  return c.body(file.data.slice().buffer as ArrayBuffer, 200)
}

async function readUpload(c: Context<AppEnv>): Promise<Uint8Array> {
  const length = Number(c.req.header('content-length'))
  if (Number.isFinite(length) && length > IMAGE_LIMITS.maxUploadBytes) {
    throw new ProblemError(413, 'image_too_large')
  }
  const reader = c.req.raw.body?.getReader()
  if (!reader) throw unprocessable('image_unreadable')
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > IMAGE_LIMITS.maxUploadBytes) {
      await reader.cancel()
      throw new ProblemError(413, 'image_too_large')
    }
    chunks.push(value)
  }
  const data = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.byteLength
  }
  return data
}

export const imageRoutes = router()
  .openapi(
    createRoute({
      method: 'post',
      path: '/images',
      tags,
      summary: 'Foto hochladen (Rohdaten im Body; wird verkleinert und ohne Metadaten gespeichert)',
      request: {
        query: UploadImageQuery,
        body: {
          content: {
            'image/jpeg': { schema: z.string().meta({ format: 'binary' }) },
            'image/png': { schema: z.string().meta({ format: 'binary' }) },
            'image/webp': { schema: z.string().meta({ format: 'binary' }) },
          },
          required: true,
        },
      },
      responses: {
        201: json(ImageInfo, 'Gespeichertes Bild'),
        ...errors,
        413: {
          content: { 'application/problem+json': { schema: Problem } },
          description: 'Datei zu groß',
        },
      },
    }),
    async (c) => {
      const { db, storage } = c.var.deps
      const query = c.req.valid('query')
      const viewer = await resolveViewer(db, c.var.userId, query.groupId)
      assertWritable(viewer)
      const processed = await processImage(await readUpload(c))
      return c.json(await storeImage(db, storage, viewer, processed, query.id), 201)
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/images/{id}',
      tags,
      summary: 'Eigenes Bild, das noch an keiner Idee hängt, oder Bild einer sichtbaren Idee',
      request: { params: IdParam },
      responses: { 200: binary, 304: { description: 'Unverändert' }, ...errors },
    }),
    async (c) => {
      const { db, storage } = c.var.deps
      return sendImage(c, await loadImage(db, storage, c.var.userId, c.req.valid('param').id))
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/ideas/{id}/image',
      tags,
      summary: 'Bild einer Idee (verborgene Idee = 404 wie nicht vorhanden)',
      request: { params: IdParam },
      responses: { 200: binary, 304: { description: 'Unverändert' }, ...errors },
    }),
    async (c) => {
      const { db, storage } = c.var.deps
      return sendImage(c, await loadIdeaImage(db, storage, c.var.userId, c.req.valid('param').id))
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/link-previews',
      tags,
      summary: 'Titel und Bild zu einem Link (gesperrte Shops: nur der Name der Website)',
      request: { body: body(LinkPreviewBody) },
      responses: { 200: json(LinkPreview, 'Vorschau'), ...errors },
    }),
    async (c) => {
      const { db, storage, fetchPolicy } = c.var.deps
      const input = c.req.valid('json')
      const viewer = await resolveViewer(db, c.var.userId, input.groupId)
      assertWritable(viewer)
      return c.json(await linkPreview({ db, storage, fetchPolicy }, viewer, input.url), 200)
    },
  )
