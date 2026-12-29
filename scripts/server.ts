// Dieser PC als Server, mit eigenen, echten Daten (docs/betrieb.md):
//   pnpm server                    App starten, dabei und jede Nacht ein Backup
//   pnpm server backup             sofort ein Backup anlegen
//   pnpm server restore            vorhandene Backups zeigen
//   pnpm server restore <Backup>   Stand eines Backups zurückspielen
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isTaken, lanAddress } from './net.ts'
import {
  createBackup,
  findBackup,
  isBackupDue,
  listBackups,
  pruneBackups,
  restoreBackup,
} from './server/backup.ts'
import { databaseUrl, hasData, startDatabase } from './server/database.ts'
import { loadSettings, type Settings } from './server/settings.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const webDir = fileURLToPath(new URL('../apps/web/dist-server', import.meta.url))

function fail(...lines: string[]): never {
  for (const line of lines) console.error(line)
  process.exit(1)
}

function openDatabase(settings: Settings) {
  console.log('Starte Datenbank (Docker) …')
  try {
    startDatabase(settings)
  } catch (err) {
    fail('Die Datenbank startet nicht. Läuft Docker Desktop?', (err as Error).message)
  }
}

/** Ein Fehler beim Backup hält die App nicht an, soll aber auffallen. */
function automaticBackup(settings: Settings) {
  try {
    const backup = createBackup(settings)
    pruneBackups(settings)
    console.log(`Backup angelegt: ${backup.dir}`)
  } catch (err) {
    console.error(`\nACHTUNG, das Backup ist fehlgeschlagen: ${(err as Error).message}\n`)
  }
}

async function start(settings: Settings) {
  const lanUrl = `http://${await lanAddress()}:${settings.port}`
  const localUrl = `http://localhost:${settings.port}`
  const url = settings.publicUrl ?? lanUrl
  if (await isTaken(settings.port)) {
    fail(
      `Port ${settings.port} ist schon belegt.`,
      `- Läuft der Server schon? Dann öffne einfach ${url}`,
      '- Sonst beende erst das andere Programm, das diesen Port nutzt.',
    )
  }

  openDatabase(settings)
  // Bei jedem Start, denn der passt die Datenbank an eine neue Fassung der App an.
  if (hasData(settings)) automaticBackup(settings)

  console.log('Baue die App …')
  const built = spawnSync(
    'pnpm --filter @psst/web exec vite build --outDir dist-server --logLevel error',
    { cwd: root, stdio: 'inherit', shell: true },
  )
  if (built.status !== 0) process.exit(1)

  let api: ChildProcess
  let stopping = false
  function run() {
    const startedAt = Date.now()
    api = spawn(process.execPath, ['src/index.ts'], {
      cwd: fileURLToPath(new URL('../apps/api', import.meta.url)),
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(settings.port),
        // Mit Adresse im Internet kommt alles über den Proxy auf diesem PC.
        HOST: settings.publicUrl ? '127.0.0.1' : '',
        TRUST_PROXY: settings.publicUrl ? 'on' : 'off',
        PUBLIC_URL: url,
        TRUSTED_ORIGINS: settings.publicUrl ?? `${lanUrl},${localUrl}`,
        DATABASE_URL: databaseUrl(settings),
        BETTER_AUTH_SECRET: settings.authSecret,
        STORAGE_DIR: settings.imagesDir,
        WEB_DIR: webDir,
        RATE_LIMITS: 'on',
        MAIL_FILE: '',
      },
    })
    api.on('exit', () => {
      if (stopping) return
      if (Date.now() - startedAt < 10_000) fail('Die App startet nicht, siehe Meldung oben.')
      console.error('Die App wurde unerwartet beendet und startet neu.')
      run()
    })
  }
  run()

  function stop(signal: NodeJS.Signals) {
    if (stopping) return
    stopping = true
    api.on('exit', () => process.exit(0))
    // Strg + C bekommt die API vom Terminal selbst und schließt in Ruhe ab.
    if (signal !== 'SIGINT') api.kill(signal)
    setTimeout(() => api.kill('SIGKILL'), 5000)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)

  while (!(await isTaken(settings.port))) await new Promise((r) => setTimeout(r, 200))
  console.log(`
Der Server läuft. Dieses Fenster offen lassen, beenden mit Strg + C.

  Adresse:      ${url}${settings.publicUrl ? '' : '  (nur im selben WLAN)'}
  Einstellungen und Bilder:  ${settings.dir}
  Backups:      ${settings.backupDir}
`)
  setInterval(() => {
    if (isBackupDue(settings)) automaticBackup(settings)
  }, 15 * 60_000)
}

function backup(settings: Settings) {
  openDatabase(settings)
  if (!hasData(settings)) fail('Es gibt noch keine Daten. Starte zuerst „pnpm server“.')
  console.log(`Backup angelegt: ${createBackup(settings).dir}`)
}

async function restore(settings: Settings, name: string | undefined) {
  if (!name) {
    const backups = listBackups(settings)
    if (backups.length === 0) fail(`Keine Backups in ${settings.backupDir}`)
    console.log(`Backups in ${settings.backupDir}, das neueste zuerst:\n`)
    for (const entry of backups) console.log(`  ${entry.name}`)
    console.log(`\nZurückspielen: pnpm server restore ${backups[0]?.name}`)
    return
  }
  const wanted = findBackup(settings, name)
  if (!wanted) fail(`„${name}“ ist kein vollständiges Backup.`)
  if (await isTaken(settings.port)) fail('Beende zuerst den laufenden Server (Strg + C).')
  openDatabase(settings)
  const before = restoreBackup(settings, wanted)
  if (before) console.log(`Der Stand von eben ist gesichert: ${before.name}`)
  console.log(`Zurückgespielt: ${wanted.name}. Starte jetzt „pnpm server“.`)
}

const [command, argument] = process.argv.slice(2)
const settings = loadSettings()
if (command === undefined) await start(settings)
else if (command === 'backup') backup(settings)
else if (command === 'restore') await restore(settings, argument)
else fail(`Unbekannter Befehl „${command}“. Möglich: pnpm server [backup | restore <Backup>]`)
