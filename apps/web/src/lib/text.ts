import { LIMITS } from '@psst/contract'

/** Erste Zeile wird Titel, der Rest Notiz. Zu lange Titel laufen in die Notiz über. */
export function splitText(text: string): { title: string; note: string | null } {
  const trimmed = text.trim()
  const [first = '', ...rest] = trimmed.split(/\r?\n/)
  let title = first.trim()
  let overflow = ''
  if (title.length > LIMITS.title) {
    const cut = title.lastIndexOf(' ', LIMITS.title)
    const at = cut > 40 ? cut : LIMITS.title
    overflow = title.slice(at).trim()
    title = title.slice(0, at).trim()
  }
  const note = [overflow, rest.join('\n').trim()].filter(Boolean).join('\n')
  return { title, note: note || null }
}

/** „25“, „25,50“ oder „25.5“ in Cent; leer = kein Preis. */
export function parsePrice(text: string): number | null | 'invalid' {
  const t = text.trim().replace(/\s|€/g, '').replace(',', '.')
  if (!t) return null
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return 'invalid'
  return Math.round(Number(t) * 100)
}

/** Cent als Eingabetext: 2000 → „20“, 1250 → „12,50“. */
export function priceInput(cents: number | null): string {
  if (cents === null) return ''
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace('.', ',')
}
