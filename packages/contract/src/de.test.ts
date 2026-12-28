import { describe, expect, it } from 'vitest'
import {
  daysAgo,
  formatBudget,
  formatDay,
  formatPrice,
  inDays,
  nameList,
  possessive,
  relativeTime,
  ui,
} from './de.ts'

const plain = (text: string) => text.replace(/\s/g, ' ')

describe('Anlässe und Wichteln', () => {
  it('bildet den Genitiv von Namen', () => {
    expect(possessive('Ben')).toBe('Bens')
    expect(possessive('Oma Käthe')).toBe('Oma Käthes')
    expect(possessive('Hans')).toBe('Hans’')
    expect(possessive('Felix')).toBe('Felix’')
    expect(possessive('Heinz')).toBe('Heinz’')
    expect(possessive('Grieß')).toBe('Grieß’')
    expect(possessive('Alice')).toBe('Alice’')
    expect(ui.occasions.birthdayOf('Ben')).toBe('Bens Geburtstag')
  })

  it('sagt, wann etwas ist', () => {
    expect([0, 1, 2, 5, 13].map(inDays)).toEqual([
      'heute',
      'morgen',
      'übermorgen',
      'in 5 Tagen',
      'in 13 Tagen',
    ])
    expect([14, 21, 59].map(inDays)).toEqual(['in 2 Wochen', 'in 3 Wochen', 'in 8 Wochen'])
    expect([60, 140, 364].map(inDays)).toEqual(['in 2 Monaten', 'in 5 Monaten', 'in 12 Monaten'])
    expect([1, 2, 6, 30, 200].map(daysAgo)).toEqual([
      'gestern',
      'vorgestern',
      'vor 6 Tagen',
      'vor 4 Wochen',
      'vor 7 Monaten',
    ])
    expect(ui.occasions.when(-1)).toBe('gestern')
    expect(ui.occasions.when(21)).toBe('in 3 Wochen')
    expect(ui.group.nextOccasion('Bens Geburtstag', 21)).toBe('Bens Geburtstag ist in 3 Wochen')
  })

  it('schreibt Kalendertage, im anderen Jahr mit Jahreszahl', () => {
    expect(formatDay('2026-12-18')).toBe('18. Dezember')
    expect(formatDay('2026-12-18', '2026-11-20')).toBe('18. Dezember')
    expect(formatDay('2027-01-02', '2026-12-22')).toBe('2. Januar 2027')
    expect(formatDay('2026-03-14', '2027-02-01')).toBe('14. März 2026')
  })

  it('schreibt Budgets ohne überflüssige Nullen', () => {
    expect(plain(formatBudget(2000))).toBe('20 €')
    expect(plain(formatBudget(2550))).toBe('25,50 €')
    expect(plain(ui.round.budgetAndDate(formatBudget(2000), '18. Dezember'))).toBe(
      'bis 20 €, am 18. Dezember',
    )
    expect(ui.round.budgetAndDate(null, '18. Dezember')).toBe('am 18. Dezember')
  })

  it('zählt Ideen für das Los', () => {
    expect(ui.round.ideasFor(0, 'Mila')).toBe('Ideen für Mila ansehen')
    expect(ui.round.ideasFor(1, 'Mila')).toBe('1 Idee für Mila ansehen')
    expect(ui.round.ideasFor(5, 'Mila')).toBe('5 Ideen für Mila ansehen')
    expect(ui.round.participantCount(3)).toBe('3 Personen machen mit')
    expect(ui.occasions.forPeople(['Jörg', 'Mila'])).toBe('Für Jörg und Mila')
  })
})

describe('Textbausteine', () => {
  it('reiht Namen mit „und“ aneinander', () => {
    expect(nameList(['Ben'])).toBe('Ben')
    expect(nameList(['Ben', 'Mila'])).toBe('Ben und Mila')
    expect(nameList(['Anna', 'Ben', 'Mila'])).toBe('Anna, Ben und Mila')
  })

  it('schreibt Preise in Euro', () => {
    expect(formatPrice(4500).replace(/\s/g, ' ')).toBe('45,00 €')
  })

  it('beschreibt Zeitabstände', () => {
    const now = Date.parse('2026-12-21T12:00:00Z')
    expect(relativeTime('2026-12-21T11:59:30Z', now)).toBe('gerade eben')
    expect(relativeTime('2026-12-21T11:55:00Z', now)).toBe('vor 5 Minuten')
    expect(relativeTime('2026-12-18T12:00:00Z', now)).toBe('vor 3 Tagen')
  })

  it('fasst viele Personen zusammen', () => {
    expect(ui.capture.saveFor(['Ben'])).toBe('Für Ben speichern')
    expect(ui.capture.saveFor(['A', 'B', 'C', 'D'])).toBe('Für 4 Personen speichern')
  })
})
