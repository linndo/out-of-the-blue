import { discardAllEntries, discardGroupEntries } from '../api/outbox.ts'
import { queryClient } from '../api/queries.ts'
import { forgetAllGroups, forgetGroup } from './storage.ts'

/**
 * Beim Profilwechsel alle Zwischenspeicher leeren (Kernregel): Abfragen,
 * gemerkte Gruppe, noch nicht gesendete Einträge des alten Profils und die
 * Caches des Service Workers außer der App-Hülle.
 */
export async function clearCaches(groupId?: string) {
  queryClient.clear()
  if (groupId) {
    forgetGroup(groupId)
    await discardGroupEntries(groupId)
  }
  await clearWorkerCaches()
}

/**
 * Beim An- und Abmelden gilt für jede Gruppe womöglich ein anderes Profil:
 * alles leeren. `keepOutbox`: Wartende Einträge bleiben, denn meist behält
 * das Gerät sein Profil. Gehört ein Eintrag nicht mehr dazu, verwirft ihn das
 * Senden (outbox.ts).
 */
export async function clearEverything({ keepOutbox = false } = {}) {
  queryClient.clear()
  forgetAllGroups()
  if (!keepOutbox) await discardAllEntries()
  await clearWorkerCaches()
}

async function clearWorkerCaches() {
  if ('caches' in window) {
    const names = await caches.keys()
    await Promise.all(names.filter((n) => !n.includes('shell')).map((n) => caches.delete(n)))
  }
}
