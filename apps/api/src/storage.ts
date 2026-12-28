// Ablage für Bilddateien. Im Betrieb ein Docker-Volume; die Schnittstelle ist
// so klein, dass sich später ein S3-Speicher dahinterstecken lässt.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'

export interface BlobStorage {
  put(key: string, data: Uint8Array): Promise<void>
  /** null, wenn es die Datei nicht gibt. */
  get(key: string): Promise<Uint8Array | null>
  delete(key: string): Promise<void>
  /** Löscht alles unter einem Präfix, z. B. alle Bilder einer Gruppe. */
  deletePrefix(prefix: string): Promise<void>
}

/** Schlüssel bestehen nur aus UUIDs, Schrägstrichen und einer Endung. */
const KEY = /^[0-9a-f-]{36}(\/[0-9a-f-]{36}(\.[a-z]+)?)?\/?$/

export class LocalStorage implements BlobStorage {
  private readonly root: string

  constructor(root: string) {
    this.root = resolve(root)
  }

  private path(key: string): string {
    if (!KEY.test(key)) throw new Error('Ungültiger Speicherschlüssel')
    const full = resolve(join(this.root, key))
    if (!full.startsWith(this.root + sep)) throw new Error('Ungültiger Speicherschlüssel')
    return full
  }

  async put(key: string, data: Uint8Array) {
    const path = this.path(key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, data)
  }

  async get(key: string) {
    try {
      return new Uint8Array(await readFile(this.path(key)))
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw err
    }
  }

  async delete(key: string) {
    await rm(this.path(key), { force: true })
  }

  async deletePrefix(prefix: string) {
    await rm(this.path(prefix), { recursive: true, force: true })
  }
}
