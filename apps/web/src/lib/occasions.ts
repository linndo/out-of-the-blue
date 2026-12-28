// Anzeige von Anlässen: Titel (Geburtstage haben keinen), Zeilen mit Datum.
import type { OccasionSummary } from '@psst/contract'
import { formatDay, ui } from '@psst/contract/de'

type Titled = Pick<OccasionSummary, 'type' | 'title' | 'people'>

/** „Bens Geburtstag“ oder der Titel des Anlasses. */
export function occasionTitle(occasion: Titled): string {
  if (occasion.type === 'birthday') return ui.occasions.birthdayOf(occasion.people[0]?.name ?? '')
  return occasion.title ?? ''
}

/** „24. Dezember · in 2 Tagen“ */
export function occasionWhen(date: string, daysUntil: number, today: string): string {
  return `${formatDay(date, today)} · ${ui.occasions.when(daysUntil)}`
}
