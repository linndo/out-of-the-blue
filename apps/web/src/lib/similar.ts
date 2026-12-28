// „Schon notiert für Ben“: ähnliche Einträge beim Tippen, auch mit Veto und
// schon Verschenktes. Einfach gehalten: Wörter ab drei Buchstaben, die sich
// am Anfang decken („Teekan“ ~ „Teekanne“), Groß- und Kleinschreibung und
// Umlaute egal.

export function normalize(text: string): string {
  return text
    .toLocaleLowerCase('de-DE')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

const STOP = new Set([
  'der',
  'die',
  'das',
  'und',
  'mit',
  'fuer',
  'von',
  'ein',
  'eine',
  'hat',
  'ist',
])

export function words(text: string): string[] {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w))
}

function related(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (long.startsWith(short)) return true
  // Zusammengesetzte Wörter: „Kaffee“ in „Kaffeemühle“ oder „Mühle“ in „Kaffeemühle“.
  return short.length >= 4 && long.includes(short)
}

/** Einträge, deren Titel ein Wort mit dem getippten Text teilt; beste zuerst. */
export function similar<T extends { title: string }>(text: string, items: T[], max = 5): T[] {
  const typed = words(text)
  if (typed.length === 0) return []
  return items
    .map((item) => {
      const own = words(item.title)
      const score = typed.filter((t) => own.some((w) => related(t, w))).length
      return { item, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.item)
}
