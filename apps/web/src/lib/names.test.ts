import { describe, expect, it } from 'vitest'
import { tagLetter } from './names.ts'

describe('tagLetter', () => {
  it('nimmt den ersten Buchstaben', () => {
    expect(tagLetter('Ben')).toBe('B')
    expect(tagLetter('jörg')).toBe('J')
  })

  it('überspringt Oma, Opa, Tante und Onkel', () => {
    expect(tagLetter('Oma Käthe')).toBe('K')
    expect(tagLetter('onkel Ömer')).toBe('Ö')
  })

  it('nimmt das Wort selbst, wenn nichts anderes folgt', () => {
    expect(tagLetter('Oma')).toBe('O')
  })
})
