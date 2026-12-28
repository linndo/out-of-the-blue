import { describe, expect, it } from 'vitest'
import { safeNext } from './paths.ts'

const GROUP = '/g/01a2aaa6-9b2e-7e2a-a0fa-315bae6af93e'

describe('Ziel nach dem Anmelden', () => {
  it('lässt Einladung, Gruppe und Einstellungen zu', () => {
    for (const path of [
      '/e/ACDEFGHJKM',
      '/e/ACDEFGHJKM?switch=true',
      GROUP,
      `${GROUP}/einstellungen`,
      `${GROUP}/einstellungen?sichern=true`,
    ]) {
      expect(safeNext(path)).toBe(path)
    }
  })

  it('lässt keine fremden Adressen zu', () => {
    for (const path of ['//evil.example', 'https://evil.example', '/\\evil', '/e/', 'x', 7, null]) {
      expect(safeNext(path)).toBeUndefined()
    }
  })
})
