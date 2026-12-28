import { LIMITS } from '@psst/contract'
import { describe, expect, it } from 'vitest'
import { splitText } from './text.ts'

describe('splitText', () => {
  it('macht die erste Zeile zum Titel und den Rest zur Notiz', () => {
    expect(splitText('  Blaue Teekanne \nmit Sieb\n\n')).toEqual({
      title: 'Blaue Teekanne',
      note: 'mit Sieb',
    })
  })

  it('lässt die Notiz weg, wenn es nur eine Zeile gibt', () => {
    expect(splitText('Kletterkurs')).toEqual({ title: 'Kletterkurs', note: null })
  })

  it('lässt einen zu langen Titel am Wortende in die Notiz überlaufen', () => {
    const words = Array.from({ length: 60 }, (_, i) => `Wort${i}`).join(' ')
    const { title, note } = splitText(words)
    expect(title.length).toBeLessThanOrEqual(LIMITS.title)
    expect(title.endsWith(' ')).toBe(false)
    expect(`${title} ${note}`).toBe(words)
  })
})
