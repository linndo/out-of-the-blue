// Link-Vorschau: Titel und Bild aus Open Graph, gesperrte Shops ohne Fehler,
// und vor allem: keine Abrufe interner Adressen (Abnahme Etappe 2).
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gzipSync } from 'node:zlib'
import type { LinkPreview } from '@psst/contract'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { linkPreviews } from '../src/db/core.ts'
import { decodeHtml, parsePreview } from '../src/lib/open-graph.ts'
import { defaultPolicy, isPublicAddress } from '../src/lib/safe-fetch.ts'
import { purgeLinkPreviews } from '../src/link-preview.ts'
import { createTestContext, resetDb } from './helpers/app.ts'
import { type Family, family } from './helpers/scenario.ts'

const ctx = createTestContext()

// ---------- Ein Testserver als „Shop im Internet“ ----------

let server: Server
let port = 0
const seen: { host: string | undefined; path: string | undefined }[] = []
let png: Buffer

const routes: Record<
  string,
  (req: IncomingMessage) => {
    status?: number
    headers?: Record<string, string>
    body?: string | Buffer
    delay?: number
  }
> = {
  '/produkt': () => ({
    headers: { 'content-type': 'text/html; charset=utf-8' },
    body: `<!doctype html><html><head>
      <title>Fallback-Titel</title>
      <meta property="og:title" content="Teekanne &bdquo;Blau&ldquo; &amp; Sieb">
      <meta property="og:site_name" content="Teeladen">
      <meta property="og:image" content="/bild.png">
      </head><body>Hallo</body></html>`,
  }),
  '/latin1': () => ({
    headers: { 'content-type': 'text/html; charset=iso-8859-1' },
    body: Buffer.from(
      '<html><head><title>Gr\xfcner Tee f\xfcr 5 \x80</title></head></html>',
      'latin1',
    ),
  }),
  '/gzip': () => ({
    headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' },
    body: gzipSync('<html><head><meta property="og:title" content="Gepackt"></head></html>'),
  }),
  '/bild.png': () => ({ headers: { 'content-type': 'image/png' }, body: png }),
  '/gesperrt': () => ({ status: 403, body: 'Zugriff verweigert' }),
  '/langsam': () => ({
    delay: 2_000,
    headers: { 'content-type': 'text/html' },
    body: '<title>Spät</title>',
  }),
  '/riesig': () => ({
    headers: { 'content-type': 'text/html' },
    body: Buffer.alloc(3 * 1024 * 1024, 'a'),
  }),
  '/zu-metadaten': () => ({
    status: 302,
    headers: { location: 'http://169.254.169.254/latest/meta-data/' },
  }),
  '/zu-intern': () => ({
    status: 301,
    headers: { location: `http://intern.test:${port}/produkt` },
  }),
  '/zu-loopback': () => ({ status: 307, headers: { location: 'http://[::1]/' } }),
  '/bild-intern': () => ({
    headers: { 'content-type': 'text/html' },
    body: `<head><meta property="og:title" content="Mit internem Bild"><meta property="og:image" content="http://intern.test:${port}/bild.png"></head>`,
  }),
  '/kette': () => ({ status: 302, headers: { location: '/kette1' } }),
  '/kette1': () => ({ status: 302, headers: { location: '/kette2' } }),
  '/kette2': () => ({ status: 302, headers: { location: '/kette3' } }),
  '/kette3': () => ({ status: 302, headers: { location: '/produkt' } }),
}

beforeAll(async () => {
  png = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#19a' } })
    .png()
    .toBuffer()
  server = createServer((req, res) => {
    seen.push({ host: req.headers.host, path: req.url })
    const route = routes[req.url ?? '']
    const answer = route ? route(req) : { status: 404 }
    setTimeout(() => {
      res.writeHead(answer.status ?? 200, answer.headers)
      res.end(answer.body)
    }, answer.delay ?? 0)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  await ctx.pool.end()
})

/** Für die Tests: shop.test liegt „im Internet“ (auf 127.0.0.1), intern.test im Firmennetz. */
function useTestInternet() {
  Object.assign(ctx.fetchPolicy, {
    ports: null,
    timeoutMs: 1_000,
    lookup: async (host: string) => {
      if (host === 'shop.test') return [{ address: '127.0.0.1', family: 4 }]
      if (host === 'intern.test') return [{ address: '10.1.2.3', family: 4 }]
      if (host === 'gemischt.test')
        return [
          { address: '93.184.216.34', family: 4 },
          { address: '192.168.0.10', family: 4 },
        ]
      throw new Error('unbekannt')
    },
    isPublicAddress: (address: string) => address === '127.0.0.1' || isPublicAddress(address),
  })
}

let f: Family
beforeEach(async () => {
  await resetDb(ctx.db)
  f = await family(ctx.app)
  seen.length = 0
})
afterEach(() => {
  Object.assign(ctx.fetchPolicy, defaultPolicy)
})

const preview = (url: string) =>
  f.devices.anna.post<LinkPreview>('/api/link-previews', { groupId: f.group.id, url })

describe('interne Adressen werden abgelehnt', () => {
  it.each([
    'http://127.0.0.1/',
    'http://127.1.2.3:8080/',
    'http://localhost/',
    'http://LOCALHOST./admin',
    'http://0x7f000001/',
    'http://2130706433/',
    'http://0.0.0.0/',
    'http://10.0.0.1/',
    'http://172.16.5.4/',
    'http://192.168.178.1/',
    'http://100.64.1.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:a9fe:a9fe]/',
    'http://[fd00::1]/',
    'http://[fe80::1]/',
    'https://example.com:22/',
    'http://user:pass@example.com/',
  ])('%s', async (url) => {
    const res = await preview(url)
    expect(res.status, res.text).toBe(422)
    expect(res.body).toMatchObject({ code: 'url_not_allowed' })
  })

  it('andere Protokolle lehnt schon die Eingabeprüfung ab', async () => {
    for (const url of ['file:///etc/passwd', 'ftp://example.com/', 'gopher://example.com/']) {
      expect((await preview(url)).status).toBe(400)
    }
  })

  it('auch wenn der Name intern auflöst (oder nur eine von mehreren Adressen)', async () => {
    useTestInternet()
    expect((await preview(`http://intern.test:${port}/produkt`)).status).toBe(422)
    expect((await preview(`http://gemischt.test:${port}/produkt`)).status).toBe(422)
    expect(seen).toHaveLength(0)
  })

  it('auch nach einer Weiterleitung', async () => {
    useTestInternet()
    for (const path of ['/zu-metadaten', '/zu-intern', '/zu-loopback']) {
      const res = await preview(`http://shop.test:${port}${path}`)
      expect(res.status, path).toBe(422)
    }
    // Der Testserver sah nur die ersten Anfragen, nie das Ziel der Weiterleitung.
    expect(seen.map((s) => s.path)).toEqual(['/zu-metadaten', '/zu-intern', '/zu-loopback'])
  })

  it('isPublicAddress kennt die Sonderbereiche', () => {
    for (const ip of ['8.8.8.8', '93.184.216.34', '2a00:1450:4001:82a::200e']) {
      expect(isPublicAddress(ip), ip).toBe(true)
    }
    for (const ip of [
      '127.0.0.1',
      '10.255.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.0.1',
      '100.127.0.1',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      '::ffff:8.8.8.8',
      '64:ff9b::808:808',
      'fc00::1',
      'fe80::1',
      'ff02::1',
      '2001:db8::1',
      '2002:7f00:1::',
      '2001:0:4136:e378::1',
      'kein-ip',
    ]) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
  })
})

describe('Vorschau', () => {
  it('liest Titel, Website und Bild; verbindet zur geprüften Adresse mit dem echten Hostnamen', async () => {
    useTestInternet()
    const res = await preview(`http://shop.test:${port}/produkt`)
    expect(res.status, res.text).toBe(200)
    expect(res.body).toMatchObject({
      title: 'Teekanne „Blau“ & Sieb',
      siteName: 'Teeladen',
      image: { width: 1200, height: 630 },
    })
    expect(seen).toEqual([
      { host: `shop.test:${port}`, path: '/produkt' },
      { host: `shop.test:${port}`, path: '/bild.png' },
    ])
    // Das gespeicherte Vorschaubild sieht, wer gefragt hat.
    const image = await f.devices.anna.get(`/api/images/${res.body.image?.id}`)
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/webp')
  })

  it('merkt sich Seiten: zweiter Abruf holt nur noch das Bild', async () => {
    useTestInternet()
    await preview(`http://shop.test:${port}/produkt`)
    await preview(`http://shop.test:${port}/produkt`)
    expect(seen.filter((s) => s.path === '/produkt')).toHaveLength(1)
  })

  it('das Aufräumen löscht nur Vorschauen, die älter als eine Woche sind', async () => {
    useTestInternet()
    await preview(`http://shop.test:${port}/produkt`)
    await ctx.db
      .update(linkPreviews)
      .set({ fetchedAt: new Date(Date.now() - 8 * 24 * 60 * 60_000) })
    await preview(`http://shop.test:${port}/gzip`)
    expect(await ctx.db.select().from(linkPreviews)).toHaveLength(2)

    await purgeLinkPreviews(ctx.db)
    const left = await ctx.db.select().from(linkPreviews)
    expect(left.map((p) => p.title)).toEqual(['Gepackt'])
  })

  it('gesperrter Shop: nur der Name der Website, ohne Fehlermeldung', async () => {
    useTestInternet()
    for (const path of ['/gesperrt', '/langsam', '/riesig', '/kette', '/gibt-es-nicht']) {
      const res = await preview(`http://shop.test:${port}${path}`)
      expect(res.status, path).toBe(200)
      expect(res.body, path).toMatchObject({ title: null, siteName: 'shop.test', image: null })
    }
  })

  it('ein internes Vorschaubild wird nicht abgerufen; der Titel bleibt', async () => {
    useTestInternet()
    const res = await preview(`http://shop.test:${port}/bild-intern`)
    expect(res.body).toMatchObject({ title: 'Mit internem Bild', image: null })
    expect(seen.map((s) => s.path)).toEqual(['/bild-intern'])
  })

  it('versteht gepackte Seiten und alte Zeichensätze', async () => {
    useTestInternet()
    expect((await preview(`http://shop.test:${port}/gzip`)).body.title).toBe('Gepackt')
    expect((await preview(`http://shop.test:${port}/latin1`)).body.title).toBe('Grüner Tee für 5 €')
  })
})

describe('Open-Graph-Leser', () => {
  it('nimmt og:title vor <title>, löst relative Bilder auf und kürzt lange Titel', () => {
    const html = `<head><title>Alt</title>
      <meta content="Neu &#8211; jetzt" property="og:title">
      <meta name="twitter:image" content="//cdn.example.com/a.jpg">
      </head><body><meta property="og:title" content="Im Body"></body>`
    expect(parsePreview(html, 'https://shop.example/p/1')).toEqual({
      title: 'Neu – jetzt',
      siteName: null,
      imageUrl: 'https://cdn.example.com/a.jpg',
    })
    const long = parsePreview(`<title>${'x'.repeat(500)}</title>`, 'https://a.example/')
    expect(long.title?.length).toBe(200)
  })

  it('ignoriert Bildadressen mit anderen Protokollen', () => {
    const html = '<meta property="og:image" content="javascript:alert(1)">'
    expect(parsePreview(html, 'https://a.example/').imageUrl).toBeNull()
  })

  it('erkennt den Zeichensatz aus <meta charset>', () => {
    const body = Buffer.from('<meta charset="windows-1252"><title>K\xe4se</title>', 'latin1')
    expect(parsePreview(decodeHtml(body, 'text/html'), 'https://a.example/').title).toBe('Käse')
  })
})
