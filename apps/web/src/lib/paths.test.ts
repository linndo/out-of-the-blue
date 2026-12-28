import { describe, expect, it } from 'vitest'
import { safeNext } from './paths.ts'

const ID = '01a2aaa6-9b2e-7e2a-a0fa-315bae6af93e'

describe('Ziel nach dem Anmelden', () => {
  it('lässt Einladung, Gruppe und Profil zu', () => {
    for (const path of [
      '/e/ACDEFGHJKM',
      '/e/ACDEFGHJKM?switch=true',
      `/g/${ID}`,
      '/profil',
      `/profil?gruppe=${ID}`,
      `/profil?gruppe=${ID}&sichern=true`,
    ]) {
      expect(safeNext(path)).toBe(path)
    }
  })

  it('lässt keine fremden Adressen zu', () => {
    for (const path of [
      '//evil.example',
      'https://evil.example',
      '/\\evil',
      '/e/',
      '/profil?gruppe=//evil.example',
      'x',
      7,
      null,
    ]) {
      expect(safeNext(path)).toBeUndefined()
    }
  })
})
