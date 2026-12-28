import { GROUP_COLORS } from '@psst/contract'
import { describe, expect, it } from 'vitest'
import { COLOR_HEX, ribbonColor } from './theme.ts'

describe('ribbonColor', () => {
  it('nimmt nie die Gruppenfarbe selbst', () => {
    for (const group of GROUP_COLORS) {
      const own = [COLOR_HEX[group].light, COLOR_HEX[group].dark]
      for (let i = 0; i < 14; i++) {
        expect(own).not.toContain(ribbonColor(group, i, false))
        expect(own).not.toContain(ribbonColor(group, i, true))
      }
    }
  })

  it('verteilt sieben verschiedene Farben, dann wiederholt es sich', () => {
    const colors = Array.from({ length: 7 }, (_, i) => ribbonColor('raspberry', i, false))
    expect(new Set(colors).size).toBe(7)
    expect(ribbonColor('raspberry', 7, false)).toBe(colors[0])
  })

  it('nimmt im dunklen Modus die helle Variante und umgekehrt', () => {
    const light = ribbonColor('fir', 0, false)
    const dark = ribbonColor('fir', 0, true)
    const entry = Object.values(COLOR_HEX).find((c) => c.dark === light)
    expect(entry?.light).toBe(dark)
  })
})
