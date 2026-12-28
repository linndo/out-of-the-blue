// Auslosung (Spezifikation 8): Jede Person zieht genau eine andere, wird genau
// einmal gezogen und nie von jemandem aus einem gemeinsamen Ausschluss.
//
// Hier liegt der reine Teil: die Regeln prüfen und das bipartite Matching
// nach Kuhn. Das Backend lost damit aus (zufällig, mit crypto.randomInt), das
// Frontend prüft damit schon beim Festlegen der Ausschlüsse, ob es aufgeht.

export const MIN_PARTICIPANTS = 3

/** Ein Ausschluss: Diese beiden ziehen sich nicht, in beide Richtungen. */
export type Pair = readonly [string, string]

/** Ausschluss in fester Reihenfolge (kleinere ID zuerst), wie in der Datenbank. */
export function normalizePair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}

function excludedSet(exclusions: readonly Pair[]): Set<string> {
  const set = new Set<string>()
  for (const [a, b] of exclusions) {
    set.add(`${a}|${b}`)
    set.add(`${b}|${a}`)
  }
  return set
}

function mayDraw(giver: string, recipient: string, excluded: Set<string>): boolean {
  return giver !== recipient && !excluded.has(`${giver}|${recipient}`)
}

/**
 * Baut die Regelprüfung für eine Runde einmal und prüft damit beliebig viele
 * fertige Zuordnungen (wer zieht wen).
 */
export function assignmentChecker(
  participants: readonly string[],
  exclusions: readonly Pair[],
): (assignment: ReadonlyMap<string, string>) => boolean {
  const excluded = excludedSet(exclusions)
  const people = new Set(participants)
  const unique = people.size === participants.length
  return (assignment) => {
    if (!unique || assignment.size !== participants.length) return false
    const drawn = new Set<string>()
    for (const giver of participants) {
      const recipient = assignment.get(giver)
      if (recipient === undefined || !people.has(recipient) || drawn.has(recipient)) return false
      if (!mayDraw(giver, recipient, excluded)) return false
      drawn.add(recipient)
    }
    return true
  }
}

/** Prüft eine fertige Zuordnung (wer zieht wen) gegen alle Regeln. */
export function isValidAssignment(
  participants: readonly string[],
  exclusions: readonly Pair[],
  assignment: ReadonlyMap<string, string>,
): boolean {
  return assignmentChecker(participants, exclusions)(assignment)
}

/**
 * Bipartites Matching nach Kuhn: findet eine Zuordnung, wenn es eine gibt,
 * sonst null. `shuffle` mischt die Reihenfolgen, damit das Ergebnis zufällig
 * ist; ohne bleibt es reproduzierbar.
 */
export function findAssignment(
  participants: readonly string[],
  exclusions: readonly Pair[],
  shuffle: <T>(items: T[]) => T[] = (items) => items,
): Map<string, string> | null {
  if (new Set(participants).size !== participants.length) return null
  const excluded = excludedSet(exclusions)
  const givers = shuffle([...participants])
  const options = new Map(
    givers.map((g) => [g, shuffle(participants.filter((r) => mayDraw(g, r, excluded)))]),
  )
  // Wer wurde von wem gezogen?
  const drawnBy = new Map<string, string>()
  const assign = (giver: string, seen: Set<string>): boolean => {
    for (const recipient of options.get(giver) ?? []) {
      if (seen.has(recipient)) continue
      seen.add(recipient)
      const current = drawnBy.get(recipient)
      if (current === undefined || assign(current, seen)) {
        drawnBy.set(recipient, giver)
        return true
      }
    }
    return false
  }
  for (const giver of givers) {
    if (!assign(giver, new Set())) return null
  }
  const result = new Map<string, string>()
  for (const [recipient, giver] of drawnBy) result.set(giver, recipient)
  return result
}

/** Geht die Auslosung mit diesen Personen und Ausschlüssen auf? */
export function canDraw(participants: readonly string[], exclusions: readonly Pair[]): boolean {
  return (
    participants.length >= MIN_PARTICIPANTS && findAssignment(participants, exclusions) !== null
  )
}
