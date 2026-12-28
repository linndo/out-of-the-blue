// Liest Titel, Bild und Namen der Website aus dem <head> einer Seite
// (Open Graph, Twitter Cards, <title>). Bewusst ohne HTML-Bibliothek:
// Gesucht werden nur <meta>- und <title>-Tags im Kopfbereich.
import { LIMITS } from '@psst/contract'

export type PagePreview = { title: string | null; siteName: string | null; imageUrl: string | null }

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  euro: '€',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  laquo: '«',
  raquo: '»',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code =
        entity[1] === 'x' || entity[1] === 'X'
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return NAMED[entity] ?? match
  })
}

/** Zeichensatz aus dem Content-Type oder einem <meta charset> am Anfang. */
export function decodeHtml(body: Uint8Array, contentType: string): string {
  let charset = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]
  if (!charset) {
    const start = new TextDecoder('latin1').decode(body.subarray(0, 4096))
    charset =
      /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(start)?.[1] ??
      /<meta[^>]+content\s*=\s*["'][^"']*charset=([\w-]+)/i.exec(start)?.[1]
  }
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(body)
  } catch {
    return new TextDecoder('utf-8').decode(body)
  }
}

function attributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>()
  for (const m of tag.matchAll(/([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attrs.set((m[1] as string).toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '')
  }
  return attrs
}

function clean(text: string | undefined, max: number): string | null {
  if (!text) return null
  const value = decodeEntities(text).replace(/\s+/g, ' ').trim()
  if (!value) return null
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value
}

function absoluteHttpUrl(value: string | undefined, base: string): string | null {
  if (!value) return null
  try {
    const url = new URL(decodeEntities(value.trim()), base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

export function parsePreview(html: string, pageUrl: string): PagePreview {
  const end = html.search(/<\/head\s*>/i)
  const head = html.slice(0, end === -1 ? 512 * 1024 : end)
  const meta = new Map<string, string>()
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(tag)
    const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase()
    const content = attrs.get('content')
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content)
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]
  return {
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? titleTag, LIMITS.title),
    siteName: clean(meta.get('og:site_name') ?? meta.get('application-name'), 80),
    imageUrl:
      absoluteHttpUrl(meta.get('og:image:secure_url'), pageUrl) ??
      absoluteHttpUrl(meta.get('og:image'), pageUrl) ??
      absoluteHttpUrl(meta.get('og:image:url'), pageUrl) ??
      absoluteHttpUrl(meta.get('twitter:image'), pageUrl) ??
      absoluteHttpUrl(meta.get('twitter:image:src'), pageUrl),
  }
}

/** „www.zalando.de“ → „zalando.de“: Name der Website, wenn die Seite keinen nennt. */
export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
