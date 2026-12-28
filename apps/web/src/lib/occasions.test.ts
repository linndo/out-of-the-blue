import { describe, expect, it } from 'vitest'
import { occasionTitle, occasionWhen } from './occasions.ts'

const ben = { id: '00000000-0000-4000-8000-000000000001', name: 'Ben', removed: false }
const hans = { id: '00000000-0000-4000-8000-000000000002', name: 'Hans', removed: false }

describe('Anzeige von Anlässen', () => {
  it('nennt Geburtstage nach der Person, sonst den Titel', () => {
    expect(occasionTitle({ type: 'birthday', title: null, people: [ben] })).toBe('Bens Geburtstag')
    expect(occasionTitle({ type: 'birthday', title: null, people: [hans] })).toBe(
      'Hans’ Geburtstag',
    )
    expect(occasionTitle({ type: 'christmas', title: 'Weihnachten', people: [] })).toBe(
      'Weihnachten',
    )
    expect(occasionTitle({ type: 'other', title: 'Abschied', people: [ben] })).toBe('Abschied')
  })

  it('zeigt Datum und Abstand', () => {
    expect(occasionWhen('2026-12-24', 2, '2026-12-22')).toBe('24. Dezember · übermorgen')
    expect(occasionWhen('2027-01-12', 21, '2026-12-22')).toBe('12. Januar 2027 · in 3 Wochen')
    expect(occasionWhen('2026-12-20', -2, '2026-12-22')).toBe('20. Dezember · vorgestern')
  })
})
