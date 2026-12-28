import { describe, expect, it } from 'vitest'
import { extractUrl, hostOf } from './links.ts'

describe('extractUrl', () => {
  it('findet eine Adresse und lässt den Rest stehen', () => {
    expect(extractUrl('Teekanne https://shop.example/teekanne?farbe=rot für Oma')).toEqual({
      url: 'https://shop.example/teekanne?farbe=rot',
      rest: 'Teekanne für Oma',
      complete: true,
    })
  })

  it('nimmt Satzzeichen am Ende nicht mit', () => {
    expect(extractUrl('Schau mal: https://shop.example/a.').url).toBe('https://shop.example/a')
    expect(extractUrl('(https://shop.example/a)').url).toBe('https://shop.example/a')
  })

  it('erkennt www. ohne Schema', () => {
    expect(extractUrl('www.zalando.de/schal blau')).toEqual({
      url: 'https://www.zalando.de/schal',
      rest: 'blau',
      complete: true,
    })
  })

  it('nur die Adresse: Rest ist leer', () => {
    expect(extractUrl('  https://shop.example/x  ')).toEqual({
      url: 'https://shop.example/x',
      rest: '',
      complete: true,
    })
  })

  it('Adresse am Ende: noch nicht fertig getippt', () => {
    expect(extractUrl('Schal https://shop.ex')).toMatchObject({
      url: 'https://shop.ex',
      complete: false,
    })
    expect(extractUrl('Schal https://shop.example/a ').complete).toBe(true)
  })

  it('ohne Adresse bleibt alles, wie es ist', () => {
    expect(extractUrl('Ein gutes Buch').url).toBeNull()
    expect(extractUrl('ftp://x.example/a').url).toBeNull()
    expect(extractUrl('https://').rest).toBe('https://')
  })
})

describe('hostOf', () => {
  it('kürzt auf den Namen der Seite', () => {
    expect(hostOf('https://www.zalando.de/schal')).toBe('zalando.de')
    expect(hostOf('https://shop.example:8443/a')).toBe('shop.example')
    expect(hostOf('kaputt')).toBe('kaputt')
  })
})
