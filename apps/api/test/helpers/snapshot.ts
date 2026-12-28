// Alle lesenden Endpunkte aus /api/openapi.json als ein Gerät abrufen, mit
// allen bekannten IDs. Damit vergleichen der Spicktest und die Tests zur
// Auslosung, ob zwei Welten für ein Gerät byte-gleich aussehen.
import { expect } from 'vitest'
import type { Device } from './device.ts'

export type Operation = { method: string; path: string }

export async function operations(device: Device): Promise<Operation[]> {
  const res = await device.get<{ paths: Record<string, Record<string, unknown>> }>(
    '/api/openapi.json',
  )
  expect(res.status).toBe(200)
  const ops: Operation[] = []
  for (const [path, item] of Object.entries(res.body.paths)) {
    for (const method of Object.keys(item)) ops.push({ method: method.toUpperCase(), path })
  }
  return ops
}

/**
 * Werte je Pfadparameter, nach dem Pfadabschnitt davor: `{ ideas: [...] }`
 * gilt für `/api/ideas/{id}`.
 */
export type Candidates = Record<string, readonly string[]>

export function expand(path: string, candidates: Candidates): string[] {
  const segments = path.split('/')
  let urls = [path]
  for (const [, param] of path.matchAll(/\{(\w+)\}/g)) {
    const resource = segments[segments.indexOf(`{${param}}`) - 1] as string
    const values = candidates[resource]
    if (!values) {
      throw new Error(`Spicktest kennt den Parameter {${param}} in ${path} nicht. Bitte eintragen.`)
    }
    urls = urls.flatMap((u) => values.map((v) => u.replace(`{${param}}`, v)))
  }
  return urls
}

/** URL → Status, Inhaltstyp, Cache-Regel und Text der Antwort. */
export type Snapshot = Map<string, string>

/** So viele Abrufe laufen gleichzeitig; das Ergebnis behält die Reihenfolge. */
const BATCH = 8

export async function snapshot(
  device: Device,
  ops: Operation[],
  candidates: Candidates,
): Promise<Snapshot> {
  const result: Snapshot = new Map()
  const urls = ops.filter((o) => o.method === 'GET').flatMap((op) => expand(op.path, candidates))
  for (let i = 0; i < urls.length; i += BATCH) {
    const batch = urls.slice(i, i + BATCH)
    const answers = await Promise.all(batch.map((url) => device.get(url)))
    for (const [j, res] of answers.entries()) {
      const cache = res.headers.get('cache-control')
      result.set(
        batch[j] as string,
        `${res.status} ${res.headers.get('content-type')} cache=${cache}\n${res.text}`,
      )
    }
  }
  return result
}

/** Beide Schnappschüsse müssen byte-gleich sein; sonst die erste Abweichung zeigen. */
export function expectSameSnapshot(before: Snapshot, after: Snapshot, message: string): void {
  expect([...after.keys()]).toEqual([...before.keys()])
  for (const [url, response] of before) {
    if (after.get(url) !== response) {
      throw new Error(
        `${message}\nGET ${url}\n--- vorher\n${response}\n--- nachher\n${after.get(url)}`,
      )
    }
  }
}
