// Prüft Backup und Zurückspielen mit einer echten Datenbank in einem eigenen
// Docker-Container. Daten von „pnpm server“ und „pnpm dev“ bleiben unberührt.
import assert from 'node:assert/strict'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

process.env.PSST_SERVER_PROJECT = 'psst-server-test'
const { compose, hasData, sql, startDatabase } = await import('./server/database.ts')
const { createBackup, findBackup, isBackupDue, listBackups, pruneBackups, restoreBackup } =
  await import('./server/backup.ts')
const { loadSettings } = await import('./server/settings.ts')

const dir = mkdtempSync(join(tmpdir(), 'psst-server-'))
loadSettings(dir)
appendFileSync(join(dir, 'server.env'), 'DB_PORT=5439\nPORT=4399\n')
const settings = loadSettings(dir)
const secret = () => loadSettings(dir).authSecret

const group = join(settings.imagesDir, 'gruppe')
const names = () => sql(settings, "SELECT string_agg(name, ',' ORDER BY name) FROM groups")
const minutes = (value: number) => new Date(Date.now() + value * 60_000)
const days = (value: number) => minutes(value * 24 * 60)

before(() => {
  startDatabase(settings)
  assert.equal(hasData(settings), false)
  sql(settings, "CREATE TABLE groups (name text); INSERT INTO groups VALUES ('Jörg & Käthe')")
  mkdirSync(group, { recursive: true })
  writeFileSync(join(group, 'eins.webp'), Buffer.from([0, 13, 10, 26, 255]))
})

after(() => {
  compose(settings, ['down', '--volumes'])
  rmSync(dir, { recursive: true, force: true })
})

describe('Einstellungen', () => {
  it('erzeugt die Schlüssel nur einmal', () => {
    assert.match(settings.authSecret, /^[0-9a-f]{64}$/)
    assert.notEqual(settings.authSecret, settings.dbPassword)
    assert.equal(secret(), settings.authSecret)
  })

  it('liest Windows-Pfade und verlangt HTTPS für die Adresse im Internet', () => {
    const other = mkdtempSync(join(tmpdir(), 'psst-server-'))
    const file = join(other, 'server.env')
    const keys = 'BETTER_AUTH_SECRET=a\nDB_PASSWORD=b\n'
    writeFileSync(file, `${keys}BACKUP_DIR=E:\\neu\\backups\nPUBLIC_URL=https://psst.example/\n`)
    assert.equal(loadSettings(other).backupDir, 'E:\\neu\\backups')
    assert.equal(loadSettings(other).publicUrl, 'https://psst.example')
    writeFileSync(file, `${keys}PUBLIC_URL=http://psst.example\n`)
    assert.throws(() => loadSettings(other), /https/)
    rmSync(other, { recursive: true })
  })
})

describe('Backup', () => {
  it('stellt Datenbank, Bilder und Schlüssel wieder her', () => {
    const backup = createBackup(settings, minutes(-10))

    // Danach geht alles schief: Einträge, Bild und Schlüssel sind weg.
    sql(settings, "DELETE FROM groups; INSERT INTO groups VALUES ('falsch')")
    sql(settings, 'CREATE TABLE spaeter (id int)')
    rmSync(join(group, 'eins.webp'))
    writeFileSync(join(group, 'zwei.webp'), 'neu')
    const text = readFileSync(settings.file, 'utf8')
    writeFileSync(settings.file, text.replace(settings.authSecret, 'verloren'))

    const saved = restoreBackup(loadSettings(dir), backup)

    assert.equal(names(), 'Jörg & Käthe')
    assert.equal(sql(settings, "SELECT to_regclass('public.spaeter') IS NULL"), 't')
    assert.deepEqual(readdirSync(group), ['eins.webp'])
    assert.deepEqual([...readFileSync(join(group, 'eins.webp'))], [0, 13, 10, 26, 255])
    assert.equal(secret(), settings.authSecret)

    // Auch der Stand vor dem Zurückspielen ist noch da.
    assert.ok(saved)
    restoreBackup(settings, saved)
    assert.equal(names(), 'falsch')
    restoreBackup(settings, backup)
  })

  it('lässt den jetzigen Stand unberührt, wenn das Backup beschädigt ist', () => {
    const backup = createBackup(settings, minutes(5))
    writeFileSync(join(backup.dir, 'database.dump'), 'kaputt')
    assert.throws(() => restoreBackup(settings, backup), /pg_restore/)
    assert.equal(names(), 'Jörg & Käthe')
    assert.ok(existsSync(join(group, 'eins.webp')))
    rmSync(backup.dir, { recursive: true })
  })

  it('verknüpft unveränderte Bilder, statt sie erneut zu kopieren', () => {
    const image = (b: { dir: string }) => statSync(join(b.dir, 'images', 'gruppe', 'eins.webp'))
    const first = createBackup(settings, minutes(6))
    const second = createBackup(settings, minutes(7))
    assert.equal(image(second).ino, image(first).ino)
    assert.notEqual(image(second).ino, statSync(join(group, 'eins.webp')).ino)
  })

  it('ist einmal je Nacht fällig', () => {
    rmSync(settings.backupDir, { recursive: true })
    assert.equal(isBackupDue(settings), true)
    createBackup(settings, new Date(2027, 0, 10, 22, 0))
    assert.equal(isBackupDue(settings, new Date(2027, 0, 11, 2, 59)), false)
    assert.equal(isBackupDue(settings, new Date(2027, 0, 11, 3, 1)), true)
    createBackup(settings, new Date(2027, 0, 11, 3, 1))
    assert.equal(isBackupDue(settings, new Date(2027, 0, 11, 23, 0)), false)
  })

  it('löscht alte und abgebrochene Backups, behält aber immer sieben', () => {
    rmSync(settings.backupDir, { recursive: true })
    const old = Array.from({ length: 8 }, (_, i) => createBackup(settings, days(-30 - i)))
    const broken = join(settings.backupDir, '2020-01-01_030000')
    mkdirSync(broken)
    assert.equal(findBackup(settings, '2020-01-01_030000'), null)

    pruneBackups(settings)
    assert.deepEqual(
      listBackups(settings).map((b) => b.name),
      old.slice(0, 7).map((b) => b.name),
    )
    assert.equal(existsSync(broken), false)
  })
})
