import type { GroupColor } from '@psst/contract'
import { useSyncExternalStore } from 'react'

// ---------- Farben ----------

export const COLOR_HEX: Record<GroupColor, { light: string; dark: string }> = {
  raspberry: { light: '#C2255C', dark: '#FF8FB3' },
  tangerine: { light: '#B84A00', dark: '#FFB066' },
  honey: { light: '#F5BE2E', dark: '#F6CB52' },
  pistachio: { light: '#4B7A1E', dark: '#B5DB7A' },
  fir: { light: '#1B6E52', dark: '#79D3AE' },
  lagoon: { light: '#0B6E86', dark: '#74CFE4' },
  blueberry: { light: '#4450B8', dark: '#A9B3FF' },
  plum: { light: '#8436A8', dark: '#DDA2F5' },
}

/** Reihenfolge der Schleifenfarben (Entscheidung 11). */
const RIBBON_ORDER: GroupColor[] = [
  'lagoon',
  'honey',
  'blueberry',
  'tangerine',
  'fir',
  'plum',
  'pistachio',
  'raspberry',
]

/**
 * Schleife einer Person: eine der anderen sieben Gruppenfarben, in der
 * Variante des anderen Modus (hell: pastellig, dunkel: kräftig).
 */
export function ribbonColor(group: GroupColor, colorIndex: number, dark: boolean): string {
  const palette = RIBBON_ORDER.filter((c) => c !== group)
  const color = palette[colorIndex % palette.length] ?? 'honey'
  return dark ? COLOR_HEX[color].light : COLOR_HEX[color].dark
}

/** Schleife der Farbmuster in der Farbauswahl (wie im Entwurf). */
export function swatchRibbon(color: GroupColor, dark: boolean): string {
  const light: Record<GroupColor, string> = {
    raspberry: '#F6CB52',
    tangerine: '#FFD8A8',
    honey: '#C2255C',
    pistachio: '#E6F4C8',
    fir: '#F6CB52',
    lagoon: '#FFB066',
    blueberry: '#FFB3CC',
    plum: '#F6CB52',
  }
  const darkMap: Record<GroupColor, string> = {
    raspberry: '#8436A8',
    tangerine: '#C2255C',
    honey: '#B84A00',
    pistachio: '#1B6E52',
    fir: '#C2255C',
    lagoon: '#4450B8',
    blueberry: '#8436A8',
    plum: '#4450B8',
  }
  return dark ? darkMap[color] : light[color]
}

export function groupHex(color: GroupColor, dark: boolean): string {
  return dark ? COLOR_HEX[color].dark : COLOR_HEX[color].light
}

/** Setzt die Gruppenfarbe für die ganze Seite. */
export function applyGroupColor(color: GroupColor | null) {
  const root = document.documentElement
  if (color) root.dataset.color = color
  else delete root.dataset.color
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', groupHex(color ?? 'raspberry', isDark()))
}

/** Farbe, die gerade gilt; null ohne Gruppe. */
export function currentGroupColor(): GroupColor | null {
  return (document.documentElement.dataset.color as GroupColor | undefined) ?? null
}

// ---------- Hell und dunkel ----------

export type ThemeSetting = 'system' | 'light' | 'dark'
const THEME_KEY = 'psst.theme'
const listeners = new Set<() => void>()
let mediaQuery: MediaQueryList | undefined
const media = () => {
  mediaQuery ??= window.matchMedia('(prefers-color-scheme: dark)')
  return mediaQuery
}

export function getThemeSetting(): ThemeSetting {
  const value = localStorage.getItem(THEME_KEY)
  return value === 'light' || value === 'dark' ? value : 'system'
}

function isDark(): boolean {
  const setting = getThemeSetting()
  return setting === 'dark' || (setting === 'system' && media().matches)
}

function applyTheme() {
  document.documentElement.classList.toggle('dark', isDark())
  for (const listener of listeners) listener()
}

export function setThemeSetting(setting: ThemeSetting) {
  if (setting === 'system') localStorage.removeItem(THEME_KEY)
  else localStorage.setItem(THEME_KEY, setting)
  applyTheme()
}

export function initTheme() {
  applyTheme()
  media().addEventListener('change', applyTheme)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Ist gerade der dunkle Modus aktiv? */
export function useDark(): boolean {
  return useSyncExternalStore(subscribe, isDark)
}

export function useThemeSetting(): ThemeSetting {
  return useSyncExternalStore(subscribe, getThemeSetting)
}
