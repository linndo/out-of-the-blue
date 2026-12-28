// Kleine Gerätespeicher im localStorage. Nichts davon ist geheim: IDs,
// Reihenfolgen und die Personen einer Gruppe (damit sich die App ohne Netz
// öffnen lässt). Beim Profilwechsel wird alles je Gruppe geleert.
import type { GroupDetail, GroupSummary } from '@psst/contract'

const PREFIX = 'psst.'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(PREFIX + key, JSON.stringify(value))
}

/** Zuletzt benutzte Personen beim Festhalten, neueste zuerst. */
export function recentRecipients(groupId: string): string[] {
  return read<string[]>(`recent.${groupId}`, [])
}

export function rememberRecipients(groupId: string, ids: string[]) {
  const list = [...ids, ...recentRecipients(groupId).filter((id) => !ids.includes(id))]
  write(`recent.${groupId}`, list.slice(0, 50))
}

/** Personen, die dieses Gerät schon gesehen hat (für „ist neu dabei“). */
export function seenMembers(groupId: string): string[] | null {
  return read<string[] | null>(`seen.${groupId}`, null)
}

export function rememberSeenMembers(groupId: string, ids: string[]) {
  write(`seen.${groupId}`, ids)
}

export function lastGroup(): string | null {
  return read<string | null>('lastGroup', null)
}

export function rememberLastGroup(groupId: string | null) {
  if (groupId) write('lastGroup', groupId)
  else localStorage.removeItem(`${PREFIX}lastGroup`)
}

/** Zuletzt geladene Liste der eigenen Gruppen, für das Öffnen ohne Netz. */
export function cachedGroups(): GroupSummary[] | undefined {
  return read<GroupSummary[] | undefined>('groups', undefined)
}

export function rememberGroups(groups: GroupSummary[]) {
  write('groups', groups)
}

/** Zuletzt geladene Gruppe mit ihren Personen, für das Öffnen ohne Netz. */
export function cachedGroup(groupId: string): GroupDetail | undefined {
  return read<GroupDetail | undefined>(`group.${groupId}`, undefined)
}

export function rememberGroup(group: GroupDetail) {
  write(`group.${group.id}`, group)
}

/**
 * Zuletzt gesehene Auslosung je Wichtelrunde (Zähler der Auslosungen), für
 * den Hinweis „Es wurde neu ausgelost“. Enthält kein Los.
 */
export function seenDraw(groupId: string, occasionId: string): number {
  return read<Record<string, number>>(`draws.${groupId}`, {})[occasionId] ?? 0
}

export function rememberSeenDraw(groupId: string, occasionId: string, count: number) {
  const all = read<Record<string, number>>(`draws.${groupId}`, {})
  if (all[occasionId] !== count) write(`draws.${groupId}`, { ...all, [occasionId]: count })
}

/** Alles Gruppenbezogene aller Gruppen vergessen (An- und Abmelden). */
export function forgetAllGroups() {
  for (const key of Object.keys(localStorage)) {
    if (/^psst\.(groups$|(group|recent|seen|draws)\.)/.test(key)) localStorage.removeItem(key)
  }
  rememberLastGroup(null)
}

/** Alles Gruppenbezogene vergessen (Profilwechsel, Gruppe verlassen). */
export function forgetGroup(groupId: string) {
  localStorage.removeItem(`${PREFIX}group.${groupId}`)
  localStorage.removeItem(`${PREFIX}recent.${groupId}`)
  localStorage.removeItem(`${PREFIX}seen.${groupId}`)
  localStorage.removeItem(`${PREFIX}draws.${groupId}`)
  const rest = cachedGroups()?.filter((g) => g.id !== groupId)
  if (rest) rememberGroups(rest)
  if (lastGroup() === groupId) rememberLastGroup(null)
}
