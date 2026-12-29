// Backup und Zurückspielen des eigenen Servers. Ein Backup ist ein Ordner mit
// Datenbank, Bildern und Einstellungen (wegen des Schlüssels für Anmeldungen).
import {
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { hasData, inDatabase, sql, startDatabase } from './database.ts'
import { adoptAuthSecret, type Settings } from './settings.ts'

/** Älteres wird gelöscht, die neuesten Backups bleiben in jedem Fall. */
const KEEP_DAYS = 14
const KEEP_AT_LEAST = 7
const DAY = 24 * 60 * 60_000
const NAME = /^\d{4}-\d\d-\d\d_\d{6}$/

export type Backup = { name: string; dir: string; createdAt: Date }

/** Entsteht als Letztes. Ohne diese Datei ist ein Backup unvollständig. */
const marker = (dir: string) => join(dir, 'backup.json')

function readBackup(dir: string, name: string): Backup | null {
  if (!existsSync(marker(dir))) return null
  const { createdAt } = JSON.parse(readFileSync(marker(dir), 'utf8')) as { createdAt: string }
  return { name, dir, createdAt: new Date(createdAt) }
}

const folders = (settings: Settings) =>
  existsSync(settings.backupDir)
    ? readdirSync(settings.backupDir).filter((name) => NAME.test(name))
    : []

/** Vollständige Backups, das neueste zuerst. */
export function listBackups(settings: Settings): Backup[] {
  return folders(settings)
    .map((name) => readBackup(join(settings.backupDir, name), name))
    .filter((backup) => backup !== null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

function folderName(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-')
  return `${day}_${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`
}

/**
 * Kopiert die Bilder. Was das vorige Backup schon enthält, wird nur verknüpft:
 * Bilder ändern sich nie, so braucht jedes weitere Backup kaum Platz.
 */
function copyImages(from: string, to: string, previous: string | null): number {
  mkdirSync(to, { recursive: true })
  if (!existsSync(from)) return 0
  const files = readdirSync(from, { recursive: true, withFileTypes: true }).filter((entry) =>
    entry.isFile(),
  )
  for (const entry of files) {
    const path = join(entry.parentPath, entry.name)
    const name = relative(from, path)
    const target = join(to, name)
    mkdirSync(dirname(target), { recursive: true })
    try {
      if (!previous) throw new Error('kein voriges Backup')
      linkSync(join(previous, name), target)
    } catch {
      copyFileSync(path, target)
    }
  }
  return files.length
}

/** Die Datenbank muss laufen, die App darf dabei weiterlaufen. */
export function createBackup(settings: Settings, now = new Date()): Backup {
  const previous = listBackups(settings)[0]
  const name = folderName(now)
  const dir = join(settings.backupDir, name)
  mkdirSync(settings.backupDir, { recursive: true })
  mkdirSync(dir)
  try {
    // Zuerst die Datenbank: Ein Bild, das danach dazukommt, schadet nicht.
    const dump = openSync(join(dir, 'database.dump'), 'w')
    try {
      inDatabase(settings, ['pg_dump', '-U', 'psst', '-Fc', 'psst'], { stdout: dump })
    } finally {
      closeSync(dump)
    }
    const images = copyImages(
      settings.imagesDir,
      join(dir, 'images'),
      previous ? join(previous.dir, 'images') : null,
    )
    copyFileSync(settings.file, join(dir, 'server.env'))
    writeFileSync(marker(dir), `${JSON.stringify({ createdAt: now.toISOString(), images })}\n`)
  } catch (err) {
    rmSync(dir, { recursive: true, force: true })
    throw err
  }
  return { name, dir, createdAt: now }
}

/** Löscht alte und abgebrochene Backups. */
export function pruneBackups(settings: Settings, now = new Date()): void {
  const complete = listBackups(settings)
  const keep = new Set(
    complete
      .filter(
        (b, i) => i < KEEP_AT_LEAST || now.getTime() - b.createdAt.getTime() < KEEP_DAYS * DAY,
      )
      .map((backup) => backup.name),
  )
  for (const name of folders(settings)) {
    if (!keep.has(name)) rmSync(join(settings.backupDir, name), { recursive: true, force: true })
  }
}

/** Fällig, wenn es seit dem letzten Mal 3 Uhr morgens keines gab. */
export function isBackupDue(settings: Settings, now = new Date()): boolean {
  const latest = listBackups(settings)[0]
  if (!latest) return true
  const due = new Date(now)
  due.setHours(3, 0, 0, 0)
  if (due > now) due.setDate(due.getDate() - 1)
  return latest.createdAt < due
}

/** Sucht ein Backup über seinen Namen oder den vollständigen Pfad. */
export function findBackup(settings: Settings, nameOrPath: string): Backup | null {
  if (NAME.test(nameOrPath)) {
    return readBackup(join(settings.backupDir, nameOrPath), nameOrPath)
  }
  return readBackup(nameOrPath, nameOrPath)
}

/**
 * Ersetzt Datenbank und Bilder durch den Stand des Backups. Die App darf nicht
 * laufen. Den jetzigen Stand sichert es vorher und gibt dieses Backup zurück.
 */
export function restoreBackup(settings: Settings, backup: Backup): Backup | null {
  startDatabase(settings)
  const before = hasData(settings) ? createBackup(settings) : null

  // Erst vollständig in eine zweite Datenbank einlesen, dann tauschen: Ist das
  // Backup beschädigt, bleibt der jetzige Stand unberührt.
  sql(settings, 'DROP DATABASE IF EXISTS psst_restore WITH (FORCE)', 'postgres')
  sql(settings, 'CREATE DATABASE psst_restore', 'postgres')
  const dump = openSync(join(backup.dir, 'database.dump'), 'r')
  try {
    inDatabase(settings, ['pg_restore', '-U', 'psst', '-d', 'psst_restore', '--exit-on-error'], {
      stdin: dump,
    })
  } finally {
    closeSync(dump)
  }
  sql(settings, 'DROP DATABASE IF EXISTS psst WITH (FORCE)', 'postgres')
  sql(settings, 'ALTER DATABASE psst_restore RENAME TO psst', 'postgres')

  rmSync(settings.imagesDir, { recursive: true, force: true })
  cpSync(join(backup.dir, 'images'), settings.imagesDir, { recursive: true })
  adoptAuthSecret(settings, join(backup.dir, 'server.env'))
  return before
}
