// „Eine Adresse im Textfeld erkennt die App von selbst als Link.“

// Mit http(s):// oder ab „www.“ (dann gilt https).
const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"']+/i

/**
 * Erste Adresse im Text und der Text ohne sie. `complete`: Nach der Adresse
 * geht der Text weiter; wer gerade noch an der Adresse tippt, ist nicht fertig.
 */
export function extractUrl(text: string): { url: string | null; rest: string; complete: boolean } {
  const match = URL_IN_TEXT.exec(text)
  if (!match) return { url: null, rest: text, complete: false }
  const complete = match.index + match[0].length < text.length
  // Satzzeichen am Ende gehören meist nicht zur Adresse.
  const found = match[0].replace(/[.,;:!?)\]]+$/, '')
  const url = /^www\./i.test(found) ? `https://${found}` : found
  try {
    if (!new URL(url).hostname.includes('.')) return { url: null, rest: text, complete: false }
  } catch {
    return { url: null, rest: text, complete: false }
  }
  const rest = (text.slice(0, match.index) + text.slice(match.index + found.length))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s+|\s+$/g, '')
  return { url, rest, complete }
}

/** „www.zalando.de/…“ → „zalando.de“ */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
