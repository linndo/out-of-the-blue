import type { Idea, ImageInfo } from '@psst/contract'
import { sql } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestContext, resetDb } from './helpers/app.ts'
import { addIdea, family } from './helpers/scenario.ts'

const ctx = createTestContext()
afterAll(() => ctx.pool.end())
beforeEach(() => resetDb(ctx.db))

/** Ein Foto wie vom Handy: groß, mit Aufnahmeort, Kamera und Ausrichtung. */
async function photoWithLocation(): Promise<Uint8Array> {
  return sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#c2255c' } })
    .jpeg()
    .withExif({
      IFD0: { Make: 'Psst-Testkamera', Model: 'Handy 1', Copyright: 'Ben' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '52/1 31/1 1200/100',
        GPSLongitudeRef: 'E',
        GPSLongitude: '13/1 24/1 3600/100',
      },
    })
    .toBuffer()
    .then((b) => new Uint8Array(b))
}

async function storedFile(imageId: string): Promise<Uint8Array> {
  const rows = await ctx.db.execute<{ storage_key: string }>(
    sql`select storage_key from images where id = ${imageId}`,
  )
  const key = rows.rows[0]?.storage_key as string
  return (await ctx.storage.get(key)) as Uint8Array
}

describe('Fotos', () => {
  it('ein Foto mit Standortdaten liegt ohne Metadaten auf dem Server', async () => {
    const f = await family(ctx.app)
    const input = await photoWithLocation()
    const before = await sharp(input).metadata()
    expect(before.exif?.toString('latin1')).toContain('Psst-Testkamera')
    expect(before.exif?.length).toBeGreaterThan(100)

    const res = await f.devices.anna.upload<ImageInfo>(`/api/images?groupId=${f.group.id}`, input)
    expect(res.status, res.text).toBe(201)
    expect(res.body).toMatchObject({ width: 1600, height: 800 })

    const stored = await storedFile(res.body.id)
    const after = await sharp(stored).metadata()
    expect(after.format).toBe('webp')
    expect(after.exif).toBeUndefined()
    expect(after.xmp).toBeUndefined()
    expect(after.iptc).toBeUndefined()
    const raw = Buffer.from(stored).toString('latin1')
    expect(raw).not.toContain('Exif')
    expect(raw).not.toContain('Psst-Testkamera')
  })

  it('dreht das Bild nach der EXIF-Ausrichtung, bevor die Angabe wegfällt', async () => {
    const f = await family(ctx.app)
    const portraitShotSideways = await sharp({
      create: { width: 400, height: 200, channels: 3, background: '#33a' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer()
    const res = await f.devices.anna.upload<ImageInfo>(
      `/api/images?groupId=${f.group.id}`,
      new Uint8Array(portraitShotSideways),
    )
    expect(res.body).toMatchObject({ width: 200, height: 400 })
  })

  it('dieselbe Geräte-ID legt das Bild nur einmal an', async () => {
    const f = await family(ctx.app)
    const id = '0193f0a8-7c1e-7d2a-9b3c-4d5e6f708192'
    const input = await photoWithLocation()
    const a = await f.devices.anna.upload<ImageInfo>(
      `/api/images?groupId=${f.group.id}&id=${id}`,
      input,
    )
    const b = await f.devices.anna.upload<ImageInfo>(
      `/api/images?groupId=${f.group.id}&id=${id}`,
      input,
    )
    expect(a.status).toBe(201)
    expect(b.body).toEqual(a.body)
    const count = await ctx.db.execute(sql`select count(*)::int as n from images`)
    expect(count.rows[0]).toEqual({ n: 1 })

    // Fremde Geräte können die ID nicht übernehmen.
    const c = await f.devices.ben.upload(`/api/images?groupId=${f.group.id}&id=${id}`, input)
    expect(c.status).toBe(409)
  })

  it('lehnt Unlesbares und zu Großes ab', async () => {
    const f = await family(ctx.app)
    const junk = await f.devices.anna.upload(
      `/api/images?groupId=${f.group.id}`,
      new TextEncoder().encode('kein Bild'),
    )
    expect(junk.status).toBe(422)
    expect(junk.text).toContain('image_unreadable')

    const huge = await f.devices.anna.upload(
      `/api/images?groupId=${f.group.id}`,
      new Uint8Array(11 * 1024 * 1024),
    )
    expect(huge.status).toBe(413)
  })

  it('niemand lädt in eine fremde Gruppe hoch', async () => {
    const f = await family(ctx.app)
    const other = await family(ctx.app)
    const res = await f.devices.anna.upload(
      `/api/images?groupId=${other.group.id}`,
      await photoWithLocation(),
    )
    expect(res.status).toBe(404)
  })
})

describe('Bilder an Ideen', () => {
  async function ideaWithPhoto() {
    const f = await family(ctx.app)
    const image = await f.devices.anna.upload<ImageInfo>(
      `/api/images?groupId=${f.group.id}`,
      await photoWithLocation(),
    )
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.ben], 'Teekanne', {
      imageId: image.body.id,
    })
    return { f, image: image.body, idea }
  }

  it('die Idee trägt das Bild; abrufbar mit private, no-cache und ETag', async () => {
    const { f, image, idea } = await ideaWithPhoto()
    expect(idea.image).toEqual(image)

    const res = await f.devices.mila.get(`/api/ideas/${idea.id}/image`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toBe('private, no-cache')
    const etag = res.headers.get('etag') as string
    expect(etag).toBe(`"${image.id}"`)
    expect((await sharp(res.bytes).metadata()).width).toBe(1600)

    const again = await f.devices.mila.request('GET', `/api/ideas/${idea.id}/image`, undefined, {
      'if-none-match': etag,
    })
    expect(again.status).toBe(304)
    expect(again.bytes.length).toBe(0)
  })

  it('für den Empfänger ist das Bild 404, byte-gleich mit „gibt es nicht“', async () => {
    const { f, image, idea } = await ideaWithPhoto()
    const missing = '00000000-0000-4000-8000-000000000000'
    const ben = f.devices.ben
    for (const [hidden, none] of [
      [`/api/ideas/${idea.id}/image`, `/api/ideas/${missing}/image`],
      [`/api/images/${image.id}`, `/api/images/${missing}`],
    ] as const) {
      const a = await ben.request('GET', hidden, undefined, { 'if-none-match': `"${image.id}"` })
      const b = await ben.request('GET', none, undefined, { 'if-none-match': `"${image.id}"` })
      expect(a.status).toBe(404)
      expect(`${a.status} ${a.headers.get('cache-control')} ${a.text}`).toBe(
        `${b.status} ${b.headers.get('cache-control')} ${b.text}`,
      )
    }
  })

  it('ein Bild ohne Idee sieht nur, wer es hochgeladen hat', async () => {
    const f = await family(ctx.app)
    const image = await f.devices.anna.upload<ImageInfo>(
      `/api/images?groupId=${f.group.id}`,
      await photoWithLocation(),
    )
    expect((await f.devices.anna.get(`/api/images/${image.body.id}`)).status).toBe(200)
    expect((await f.devices.mila.get(`/api/images/${image.body.id}`)).status).toBe(404)
  })

  it('nur eigene, freie Bilder lassen sich an eine Idee hängen', async () => {
    const { f, image, idea } = await ideaWithPhoto()
    // Fremdes Bild
    const res = await f.devices.mila.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Abgeguckt',
      recipientIds: [f.ids.joerg],
      imageId: image.id,
    })
    expect(res.status).toBe(422)
    expect(res.text).toContain('invalid_image')
    // Eigenes Bild, aber schon an einer anderen Idee
    const twice = await f.devices.anna.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Zweimal',
      recipientIds: [f.ids.joerg],
      imageId: image.id,
    })
    expect(twice.status).toBe(422)
    // Bearbeiten ohne Bildwechsel geht für alle, die die Idee sehen
    const edit = await f.devices.mila.patch<Idea>(`/api/ideas/${idea.id}`, {
      version: idea.version,
      title: 'Blaue Teekanne',
      imageId: image.id,
    })
    expect(edit.status, edit.text).toBe(200)
    expect(edit.body.image?.id).toBe(image.id)
    // Bild entfernen
    const removed = await f.devices.mila.patch<Idea>(`/api/ideas/${idea.id}`, {
      version: edit.body.version,
      imageId: null,
    })
    expect(removed.body.image).toBeNull()
    expect((await f.devices.mila.get(`/api/ideas/${idea.id}/image`)).status).toBe(404)
  })

  it('räumt Bilder ohne Idee nach einem Tag weg, samt Datei', async () => {
    const { f, image } = await ideaWithPhoto()
    const loose = await f.devices.anna.upload<ImageInfo>(
      `/api/images?groupId=${f.group.id}`,
      await photoWithLocation(),
    )
    await ctx.db.execute(sql`update images set created_at = now() - interval '2 days'`)
    const { purgeUnattachedImages } = await import('../src/visibility/index.ts')
    expect(await purgeUnattachedImages(ctx.db, ctx.storage)).toBe(1)
    expect(await storedFile(image.id)).toBeInstanceOf(Uint8Array)
    const rows = await ctx.db.execute(sql`select id from images where id = ${loose.body.id}`)
    expect(rows.rows).toHaveLength(0)
  })

  it('Gruppe löschen entfernt auch die Bilddateien', async () => {
    const { f, image } = await ideaWithPhoto()
    const before = await storedFile(image.id)
    expect(before.length).toBeGreaterThan(0)
    const key = `${f.group.id}/${image.id}.webp`
    expect(await ctx.storage.get(key)).not.toBeNull()
    expect((await f.devices.anna.delete(`/api/groups/${f.group.id}`)).status).toBe(204)
    expect(await ctx.storage.get(key)).toBeNull()
  })
})
