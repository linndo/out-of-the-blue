import { describe, expect, it } from 'vitest'
import { normalize, similar, words } from './similar.ts'

const items = [
  { title: 'Teekanne aus Gusseisen' },
  { title: 'Kaffeemühle' },
  { title: 'Buch: Der Report der Magd' },
  { title: 'Wollsocken' },
  { title: 'Mühlespiel aus Holz' },
]

describe('normalize und words', () => {
  it('Umlaute, ß und Großschreibung sind egal', () => {
    expect(normalize('Größe Müsli Café')).toBe('groesse muesli cafe')
  })
  it('kurze Wörter und Füllwörter zählen nicht', () => {
    expect(words('Ein Buch für die Oma, 2 Teile')).toEqual(['buch', 'oma', 'teile'])
  })
})

describe('similar', () => {
  it('Wortanfang reicht („Teekan“ ~ „Teekanne“)', () => {
    expect(similar('Teekan', items)).toEqual([{ title: 'Teekanne aus Gusseisen' }])
  })

  it('Teil eines zusammengesetzten Worts ab vier Buchstaben', () => {
    expect(similar('Mühle', items).map((i) => i.title)).toEqual([
      'Kaffeemühle',
      'Mühlespiel aus Holz',
    ])
    expect(similar('Kaffee', items).map((i) => i.title)).toEqual(['Kaffeemühle'])
  })

  it('mehr gemeinsame Wörter zuerst', () => {
    expect(similar('Holz Mühle', items)[0]?.title).toBe('Mühlespiel aus Holz')
  })

  it('nichts Gemeinsames, nichts getippt oder nur Füllwörter: leer', () => {
    expect(similar('Fahrrad', items)).toEqual([])
    expect(similar('', items)).toEqual([])
    expect(similar('der die das', items)).toEqual([])
  })

  it('höchstens max Treffer', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ title: `Socken ${i}` }))
    expect(similar('Socken', many, 3)).toHaveLength(3)
  })
})
