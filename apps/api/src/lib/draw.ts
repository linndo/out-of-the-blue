// Zufällige Auslosung (Spezifikation 8): mit crypto.randomInt mischen, bis alle
// Regeln passen, höchstens 1.000 Versuche. Danach entscheidet das bipartite
// Matching (Kuhn), ob es eine Lösung gibt, und liefert sie. Auch das Matching
// bekommt gemischte Reihenfolgen, damit das Ergebnis zufällig bleibt.
import { randomInt } from 'node:crypto'
import { assignmentChecker, findAssignment, type Pair } from '@psst/contract'

export const RANDOM_ATTEMPTS = 1000

/** Zufallszahl von 0 bis max − 1. */
export type Random = (max: number) => number

export const cryptoRandom: Random = (max) => randomInt(max)

/** Fisher-Yates mit der übergebenen Zufallsquelle. */
export function shuffled<T>(items: readonly T[], random: Random = cryptoRandom): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1)
    const a = result[i] as T
    result[i] = result[j] as T
    result[j] = a
  }
  return result
}

export type DrawResult = {
  assignment: Map<string, string> | null
  /** Wie die Lösung gefunden wurde (für Tests). */
  via: 'shuffle' | 'matching'
}

export function drawAssignment(
  participants: readonly string[],
  exclusions: readonly Pair[],
  random: Random = cryptoRandom,
): DrawResult {
  const isValid = assignmentChecker(participants, exclusions)
  for (let attempt = 0; attempt < RANDOM_ATTEMPTS; attempt++) {
    const recipients = shuffled(participants, random)
    const candidate = new Map(participants.map((giver, i) => [giver, recipients[i] as string]))
    if (isValid(candidate)) {
      return { assignment: candidate, via: 'shuffle' }
    }
  }
  return {
    assignment: findAssignment(participants, exclusions, (items) => shuffled(items, random)),
    via: 'matching',
  }
}
