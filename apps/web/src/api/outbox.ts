// Einträge ohne Empfang (Spezifikation 6). Jeder neue Eintrag kommt zuerst in
// IndexedDB und wird von dort gesendet. Klappt das nicht, bleibt er liegen
// und trägt den Hinweis „wartet auf Empfang“. Gesendet wird beim nächsten
// Öffnen, sobald das Netz zurück ist und alle 30 Sekunden, denn
// Hintergrund-Synchronisierung gibt es auf dem iPhone nicht.
//
// Genau einmal: Das Gerät vergibt die IDs von Idee und Foto. Kommt eine
// Anfrage doppelt an (Antwort verloren, zwei Versuche gleichzeitig), legt das
// Backend nichts doppelt an.
import type { CreateIdeaBody, Idea } from '@psst/contract'
import { ui } from '@psst/contract/de'
import { useSyncExternalStore } from 'react'
import { newId } from '../lib/browser.ts'
import { outboxStore } from '../lib/idb.ts'
import { cachedGroup } from '../lib/storage.ts'
import { ApiError, api, errorText, unwrap } from './client.ts'
import { uploadImage } from './images.ts'
import { queryClient } from './queries.ts'

export type OutboxEntry = {
  /** ID der Idee, vom Gerät vergeben. */
  id: string
  groupId: string
  /** Profil, das den Eintrag gemacht hat. Gesendet wird nur unter diesem Profil. */
  memberId: string
  body: Omit<CreateIdeaBody, 'id' | 'imageId'>
  /** Verkleinertes Foto, das noch hochgeladen werden muss. */
  photo: Blob | null
  /** ID des Fotos, vom Gerät vergeben. */
  photoId: string | null
  /** Schon gespeichertes Bild, z. B. aus der Link-Vorschau. */
  imageId: string | null
  recipientNames: string[]
  createdAt: string
  /** Gesetzt, wenn das Backend den Eintrag ablehnt (kein Netzproblem). */
  failed: string | null
}

/**
 * So liegt ein Eintrag im Gerät: das Foto als Rohdaten, weil Safari im
 * privaten Modus keine Blobs in IndexedDB annimmt.
 */
type StoredEntry = Omit<OutboxEntry, 'photo'> & {
  photo: { data: ArrayBuffer; type: string } | Blob | null
}

async function toStored(entry: OutboxEntry): Promise<StoredEntry> {
  const { photo } = entry
  return { ...entry, photo: photo && { data: await photo.arrayBuffer(), type: photo.type } }
}

function fromStored(entry: StoredEntry): OutboxEntry {
  const { photo } = entry
  if (!photo || photo instanceof Blob) return { ...entry, photo }
  return { ...entry, photo: new Blob([photo.data], { type: photo.type }) }
}

let entries: OutboxEntry[] = []
let loaded: Promise<void> | null = null
const listeners = new Set<() => void>()
const arrivedListeners = new Set<(count: number) => void>()

function emit() {
  for (const listener of listeners) listener()
}

function setEntries(next: OutboxEntry[]) {
  entries = next
  emit()
}

function load(): Promise<void> {
  loaded ??= outboxStore
    .all<StoredEntry>()
    .then((all) =>
      setEntries(all.map(fromStored).sort((a, b) => a.createdAt.localeCompare(b.createdAt))),
    )
    .catch(() => setEntries([]))
  return loaded
}

/** Erst sichern, dann anzeigen: Schlägt das Sichern fehl, bleibt nichts Halbes zurück. */
async function persist(entry: OutboxEntry) {
  await outboxStore.put(await toStored(entry))
  setEntries([...entries.filter((e) => e.id !== entry.id), entry])
}

async function remove(id: string) {
  setEntries(entries.filter((e) => e.id !== id))
  await outboxStore.delete(id)
}

const isNetworkError = (err: unknown) =>
  err instanceof ApiError && (err.status === 0 || err.status >= 500 || err.status === 429)

class NotNow extends Error {}

/**
 * Sendet einen Eintrag. Wirft bei Netzproblemen (und wenn noch unklar ist,
 * welches Profil das Gerät hat), gibt bei Ablehnung null zurück.
 */
async function send(entry: OutboxEntry): Promise<Idea | null> {
  // Hat das Gerät inzwischen ein anderes Profil, gehört der Eintrag nicht mehr dazu.
  const me = cachedGroup(entry.groupId)?.me.id
  if (!me) throw new NotNow()
  if (me !== entry.memberId) {
    await remove(entry.id)
    return null
  }
  let current = entry
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let imageId = current.imageId
      if (current.photo && current.photoId) {
        imageId = (await uploadImage(current.groupId, current.photo, current.photoId)).id
      }
      const idea = await unwrap(
        api.groups[':id'].ideas.$post({
          param: { id: current.groupId },
          json: { ...current.body, id: current.id, imageId },
        }),
      )
      await remove(current.id)
      return idea
    } catch (err) {
      if (isNetworkError(err)) throw err
      // Bild weg (z. B. nach einem Tag aufgeräumt): Foto neu hochladen, Vorschau weglassen.
      if (err instanceof ApiError && err.code === 'invalid_image' && attempt === 0) {
        current = current.photo ? { ...current, photoId: newId() } : { ...current, imageId: null }
        await persist(current)
        continue
      }
      await persist({ ...current, failed: errorText(err) })
      return null
    }
  }
  return null
}

function changed() {
  void queryClient.invalidateQueries({ queryKey: ['member-ideas'] })
  void queryClient.invalidateQueries({ queryKey: ['group'] })
}

/**
 * Neuer Eintrag: erst sichern, dann senden.
 * 'sent' = angekommen, 'queued' = wartet auf Empfang, 'failed' = abgelehnt
 * oder im Gerät nicht zu sichern.
 */
export async function saveEntry(
  entry: Omit<OutboxEntry, 'createdAt' | 'failed'>,
): Promise<
  { status: 'sent'; idea: Idea } | { status: 'queued' } | { status: 'failed'; message: string }
> {
  await load()
  const full: OutboxEntry = { ...entry, createdAt: new Date().toISOString(), failed: null }
  try {
    await persist(full)
  } catch {
    return { status: 'failed', message: ui.capture.notStored }
  }
  if (!navigator.onLine) return { status: 'queued' }
  try {
    const idea = await send(full)
    if (!idea) {
      const failed = entries.find((e) => e.id === full.id)
      // Abgelehnt: nicht liegen lassen, die Meldung zeigt das Formular.
      await remove(full.id)
      return { status: 'failed', message: failed?.failed ?? '' }
    }
    changed()
    return { status: 'sent', idea }
  } catch {
    return { status: 'queued' }
  }
}

let flushing: Promise<void> | null = null

/**
 * Alles Wartende senden, der Reihe nach. Bricht beim ersten Netzproblem ab.
 * Gibt zurück, wie viele Einträge danach noch da sind.
 */
export async function flushOutbox(): Promise<number> {
  await flushOnce()
  return entries.length
}

function flushOnce(): Promise<void> {
  flushing ??= (async () => {
    await load()
    let arrived = 0
    for (const entry of entries.filter((e) => !e.failed)) {
      try {
        if (await send(entry)) arrived++
      } catch {
        break
      }
    }
    if (arrived > 0) {
      changed()
      for (const listener of arrivedListeners) listener(arrived)
    }
  })().finally(() => {
    flushing = null
  })
  return flushing
}

export async function discardEntry(id: string) {
  await remove(id)
}

/** Beim Profilwechsel: Gemerktes dieser Gruppe gehört zum alten Profil. */
export async function discardGroupEntries(groupId: string) {
  await load()
  for (const entry of entries.filter((e) => e.groupId === groupId)) await remove(entry.id)
}

/** Beim Abmelden. */
export async function discardAllEntries() {
  await load()
  for (const entry of entries) await remove(entry.id)
}

/** Startet das Senden: jetzt, wenn das Netz zurückkommt, beim Zurückkehren und alle 30 s. */
export function startOutbox() {
  void flushOutbox()
  window.addEventListener('online', () => void flushOutbox())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushOutbox()
  })
  setInterval(() => {
    if (entries.some((e) => !e.failed)) void flushOutbox()
  }, 30_000)
}

export function onArrived(listener: (count: number) => void) {
  arrivedListeners.add(listener)
  return () => arrivedListeners.delete(listener)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  void load()
  return () => listeners.delete(listener)
}

const getEntries = () => entries

/** Anzahl gemerkter Einträge aller Gruppen. */
export const useWaitingCount = () => useSyncExternalStore(subscribe, getEntries).length

/** Gemerkte Einträge, auf Wunsch nur die einer Gruppe. */
export function useOutbox(groupId?: string): OutboxEntry[] {
  const all = useSyncExternalStore(subscribe, getEntries)
  return groupId ? all.filter((e) => e.groupId === groupId) : all
}
