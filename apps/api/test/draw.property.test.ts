// Abnahme Etappe 3 (Spezifikation 8): 1.000 zufällige Runden mit 3 bis 40
// Personen verletzen keine Regel, unlösbare Fälle meldet die App vorab.
//
// Der Test rechnet unabhängig vom Code der App nach: Die Regeln prüft er
// selbst, und ob eine Runde aufgeht, bestimmt er mit einem anderen Verfahren
// (Breitensuche statt Tiefensuche) und bei kleinen Runden durch Ausprobieren.
import { canDraw, type Pair } from '@psst/contract'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { cryptoRandom, drawAssignment, RANDOM_ATTEMPTS, type Random } from '../src/lib/draw.ts'

/** Reproduzierbare Zufallsquelle (mulberry32); den Startwert liefert fast-check. */
function seeded(seed: number): Random {
  let state = seed >>> 0
  return (max) => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max)
  }
}

function excludedSet(exclusions: readonly Pair[]): Set<string> {
  return new Set(exclusions.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))
}

/** Alle Regeln der Auslosung, nachgeprüft ohne den Code der App. */
function violations(
  participants: readonly string[],
  exclusions: readonly Pair[],
  assignment: ReadonlyMap<string, string>,
): string[] {
  const problems: string[] = []
  const everyone = JSON.stringify([...participants].sort())
  if (JSON.stringify([...assignment.keys()].sort()) !== everyone) {
    problems.push('nicht jede Person zieht genau ein Los')
  }
  if (JSON.stringify([...assignment.values()].sort()) !== everyone) {
    problems.push('nicht jede Person wird genau einmal gezogen')
  }
  const excluded = excludedSet(exclusions)
  for (const [giver, recipient] of assignment) {
    if (giver === recipient) problems.push(`${giver} zieht sich selbst`)
    if (excluded.has(`${giver}|${recipient}`)) problems.push(`${giver} zieht ${recipient}`)
  }
  return problems
}

/** Größte Zuordnung per Breitensuche über abwechselnde Pfade. */
function maxMatching(participants: readonly string[], exclusions: readonly Pair[]): number {
  const n = participants.length
  const excluded = excludedSet(exclusions)
  const allowed = (g: number, r: number) =>
    g !== r && !excluded.has(`${participants[g]}|${participants[r]}`)
  const giverOf = new Array<number>(n).fill(-1)
  const recipientOf = new Array<number>(n).fill(-1)
  let size = 0
  for (let start = 0; start < n; start++) {
    const reachedFrom = new Array<number>(n).fill(-1)
    const queue = [start]
    let free = -1
    for (let head = 0; head < queue.length && free < 0; head++) {
      const g = queue[head] as number
      for (let r = 0; r < n; r++) {
        if (!allowed(g, r) || reachedFrom[r] !== -1) continue
        reachedFrom[r] = g
        if (giverOf[r] === -1) {
          free = r
          break
        }
        queue.push(giverOf[r] as number)
      }
    }
    // Den gefundenen Pfad umdrehen.
    for (let r = free; r !== -1; ) {
      const g = reachedFrom[r] as number
      const previous = recipientOf[g] as number
      recipientOf[g] = r
      giverOf[r] = g
      r = previous
    }
    if (free >= 0) size++
  }
  return size
}

/** Ausprobieren aller Zuordnungen (nur für kleine Runden). */
function solvableByTrying(participants: readonly string[], exclusions: readonly Pair[]): boolean {
  if (participants.length < 3) return false
  const excluded = excludedSet(exclusions)
  const taken = new Set<string>()
  const tryFrom = (i: number): boolean => {
    const giver = participants[i]
    if (giver === undefined) return true
    for (const recipient of participants) {
      if (recipient === giver || taken.has(recipient) || excluded.has(`${giver}|${recipient}`)) {
        continue
      }
      taken.add(recipient)
      if (tryFrom(i + 1)) return true
      taken.delete(recipient)
    }
    return false
  }
  return tryFrom(0)
}

/** Anteil der Paare, die sich nicht ziehen dürfen: von keinem bis fast alle. */
const DENSITIES = [0, 5, 20, 50, 80, 95]

type Round = { participants: string[]; exclusions: Pair[]; seed: number }

function rounds(minPeople: number, maxPeople: number): fc.Arbitrary<Round> {
  return fc
    .integer({ min: minPeople, max: maxPeople })
    .chain((n) => {
      const pairs = (n * (n - 1)) / 2
      return fc.record({
        participants: fc.uniqueArray(fc.uuid(), { minLength: n, maxLength: n }),
        density: fc.constantFrom(...DENSITIES),
        dice: fc.array(fc.nat({ max: 99 }), { minLength: pairs, maxLength: pairs }),
        seed: fc.integer(),
      })
    })
    .map(({ participants, density, dice, seed }) => {
      const exclusions: Pair[] = []
      let k = 0
      for (let i = 0; i < participants.length; i++) {
        for (let j = i + 1; j < participants.length; j++) {
          if ((dice[k++] as number) < density) {
            exclusions.push([participants[i] as string, participants[j] as string])
          }
        }
      }
      return { participants, exclusions, seed }
    })
}

describe('Auslosung', () => {
  it('1.000 zufällige Runden mit 3 bis 40 Personen verletzen keine Regel; unlösbare erkennt sie vorab', async () => {
    let solvable = 0
    let unsolvable = 0
    await fc.assert(
      fc.property(rounds(3, 40), ({ participants, exclusions, seed }) => {
        const goesUp = maxMatching(participants, exclusions) === participants.length
        // Vorab (beim Festlegen der Ausschlüsse) meldet canDraw, ob es aufgeht.
        expect(canDraw(participants, exclusions)).toBe(goesUp)

        const { assignment } = drawAssignment(participants, exclusions, seeded(seed))
        if (goesUp) {
          solvable++
          expect(assignment).not.toBeNull()
          expect(violations(participants, exclusions, assignment ?? new Map())).toEqual([])
        } else {
          unsolvable++
          expect(assignment).toBeNull()
        }
      }),
      { numRuns: 1000 },
    )
    // Beide Fälle kamen oft genug vor, damit der Test etwas aussagt.
    expect(solvable).toBeGreaterThan(100)
    expect(unsolvable).toBeGreaterThan(100)
  })

  it('kleine Runden: „geht auf“ stimmt mit dem Ausprobieren aller Zuordnungen überein', async () => {
    await fc.assert(
      fc.property(rounds(3, 7), ({ participants, exclusions }) => {
        expect(canDraw(participants, exclusions)).toBe(solvableByTrying(participants, exclusions))
      }),
      { numRuns: 500 },
    )
  })

  it('weniger als drei Personen gehen nie auf', () => {
    expect(canDraw([], [])).toBe(false)
    expect(canDraw(['a', 'b'], [])).toBe(false)
    expect(canDraw(['a', 'b', 'c'], [])).toBe(true)
  })

  it('bei drei Personen macht schon ein Ausschluss die Runde unlösbar', () => {
    expect(canDraw(['a', 'b', 'c'], [['a', 'b']])).toBe(false)
    expect(drawAssignment(['a', 'b', 'c'], [['a', 'b']]).assignment).toBeNull()
  })

  it('wer mit allen anderen ausgeschlossen ist, macht die Runde unlösbar', () => {
    const people = ['a', 'b', 'c', 'd', 'e']
    const exclusions: Pair[] = people.slice(1).map((p) => ['a', p])
    expect(canDraw(people, exclusions)).toBe(false)
  })

  it('mischt höchstens 1.000-mal und findet dann über das Matching auch seltene Lösungen', () => {
    // 40 Personen im Kreis: Jede darf nur ihre beiden Nachbarn ziehen. Das
    // trifft zufälliges Mischen praktisch nie, das Matching findet es sicher.
    const people = Array.from({ length: 40 }, (_, i) => `p${String(i).padStart(2, '0')}`)
    const neighbours = (i: number, j: number) => Math.abs(i - j) === 1 || Math.abs(i - j) === 39
    const exclusions: Pair[] = []
    for (let i = 0; i < 40; i++) {
      for (let j = i + 1; j < 40; j++) {
        if (!neighbours(i, j)) exclusions.push([people[i] as string, people[j] as string])
      }
    }
    let calls = 0
    const counting: Random = (max) => {
      calls++
      return cryptoRandom(max)
    }
    const result = drawAssignment(people, exclusions, counting)
    expect(result.via).toBe('matching')
    expect(violations(people, exclusions, result.assignment ?? new Map())).toEqual([])
    // Jedes Mischen von 40 Personen braucht 39 Zufallszahlen; dazu kommt das
    // gemischte Matching (40 Reihenfolgen mit je zwei Nachbarn, plus Geber).
    expect(calls).toBe(RANDOM_ATTEMPTS * 39 + 39 + 40)
  })

  it('jede gültige Zuordnung ist gleich wahrscheinlich', () => {
    // Vier Personen ohne Ausschlüsse: 9 mögliche Zuordnungen.
    const people = ['a', 'b', 'c', 'd']
    const random = seeded(2026)
    const counts = new Map<string, number>()
    for (let i = 0; i < 9000; i++) {
      const { assignment } = drawAssignment(people, [], random)
      const key = people.map((p) => assignment?.get(p)).join('')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    expect(counts.size).toBe(9)
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(850)
      expect(count).toBeLessThan(1150)
    }
  })

  it('lost ohne eigene Zufallsquelle mit crypto.randomInt immer wieder anders aus', () => {
    const people = ['a', 'b', 'c', 'd', 'e']
    const results = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const { assignment } = drawAssignment(people, [])
      expect(violations(people, [], assignment ?? new Map())).toEqual([])
      results.add(people.map((p) => assignment?.get(p)).join(''))
    }
    expect(results.size).toBeGreaterThan(1)
  })
})
