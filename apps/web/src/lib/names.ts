// Anfangsbuchstabe für den Anhänger. Wörter wie „Oma“ am Anfang werden
// übersprungen: „Oma Käthe“ wird zu „K“ (Entscheidung 13).
const PREFIXES = new Set(['oma', 'opa', 'tante', 'onkel', 'uroma', 'uropa', 'baby'])

export function tagLetter(name: string): string {
  const words = name.trim().split(/\s+/)
  const word = words.find((w, i) => i === words.length - 1 || !PREFIXES.has(w.toLowerCase()))
  return (word ?? name).charAt(0).toLocaleUpperCase('de-DE')
}
