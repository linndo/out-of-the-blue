// Legt zwei Beispielgruppen an: pnpm seed
// - „Familie Keller“ (Freundesgruppe) mit Geburtstagen, Weihnachten und einem
//   Anlass, den Jörg nicht sieht.
// - „Chor Cantabile“ (Wichtelgruppe) mit einer Runde in drei Wochen, noch
//   nicht ausgelost.
//
// Läuft über dieselben Endpunkte wie die App (im Prozess, ohne Server), damit
// alle Regeln gelten. Am Ende werden die Gast-Konten des Skripts gelöscht:
// Alle Profile sind dann frei und lassen sich über den Link übernehmen.
import type { GroupDetail, Idea, JoinResult, Member, Occasion } from '@psst/contract'
import { addDays, berlinToday } from '@psst/contract'
import { inArray } from 'drizzle-orm'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import { user } from './db/auth-schema.ts'
import { createDb } from './db/client.ts'
import { runMigrations } from './db/migrate.ts'
import { loadEnv } from './env.ts'
import { defaultPolicy } from './lib/safe-fetch.ts'
import { LocalStorage } from './storage.ts'

const env = loadEnv({ rateLimits: false, accessLog: false })
const { db, pool } = createDb(env.databaseUrl)
const auth = createAuth(db, env)
const app = createApp({
  db,
  auth,
  env,
  storage: new LocalStorage(env.storageDir),
  mailer: null,
  fetchPolicy: defaultPolicy,
  clock: () => new Date(),
})
const origin = new URL(env.publicUrl).origin

/** Ein Gerät mit eigener Gast-Sitzung. */
class Device {
  private cookies = new Map<string, string>()
  userId = ''

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { origin }
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    }
    if (body !== undefined) headers['content-type'] = 'application/json'
    const res = await app.request(path, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    for (const cookie of res.headers.getSetCookie()) {
      const [pair = ''] = cookie.split(';')
      const index = pair.indexOf('=')
      this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim())
    }
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`)
    return (text ? JSON.parse(text) : null) as T
  }

  static async signedIn(): Promise<Device> {
    const device = new Device()
    const res = await device.request<{ user: { id: string } }>(
      'POST',
      '/api/auth/sign-in/anonymous',
      {},
    )
    device.userId = res.user.id
    return device
  }
}

type IdeaInput = {
  title: string
  for: string[]
  kind?: 'idea' | 'preference'
  note?: string
  url?: string
  priceCents?: number
  occasionId?: string
}

const today = berlinToday(new Date())

/** Geburtstag (Tag und Monat) für ein Datum relativ zu heute. */
function birthdayIn(days: number) {
  const date = addDays(today, days)
  return { birthDay: Number(date.slice(8, 10)), birthMonth: Number(date.slice(5, 7)) }
}

function nextChristmas(): string {
  const year = Number(today.slice(0, 4))
  const thisYear = `${year}-12-24`
  return thisYear >= today ? thisYear : `${year + 1}-12-24`
}

function ideaAdder(groupId: string) {
  return (device: Device, input: IdeaInput) =>
    device.request<Idea>('POST', `/api/groups/${groupId}/ideas`, {
      kind: input.kind ?? 'idea',
      title: input.title,
      note: input.note ?? null,
      url: input.url ?? null,
      priceCents: input.priceCents ?? null,
      recipientIds: input.for,
      ...(input.occasionId ? { occasionId: input.occasionId } : {}),
    })
}

function joiner(code: string) {
  return async (name: string) => {
    const device = await Device.signedIn()
    const res = await device.request<JoinResult>('POST', `/api/invites/${code}/join`, {
      newMember: { name },
    })
    return { device, id: res.memberId }
  }
}

async function familyKeller(): Promise<{ group: GroupDetail; devices: Device[] }> {
  const anna = await Device.signedIn()
  const group = await anna.request<GroupDetail>('POST', '/api/groups', {
    name: 'Familie Keller',
    color: 'raspberry',
    myName: 'Anna',
  })
  const join = joiner(group.inviteCode)
  const ben = await join('Ben')
  const joerg = await join('Jörg')
  const mila = await join('Mila')
  const kaethe = await anna.request<Member>('POST', `/api/groups/${group.id}/members`, {
    name: 'Oma Käthe',
    birthDay: 14,
    birthMonth: 3,
  })
  const ids = { anna: group.me.id, ben: ben.id, joerg: joerg.id, mila: mila.id, kaethe: kaethe.id }

  // Geburtstage relativ zu heute: Ben hat in drei Wochen Geburtstag.
  await anna.request('PATCH', `/api/members/${ids.ben}`, birthdayIn(21))
  await anna.request('PATCH', `/api/members/${ids.mila}`, birthdayIn(67))
  await anna.request('PATCH', `/api/members/${ids.joerg}`, birthdayIn(140))
  await mila.device.request('PATCH', `/api/members/${ids.anna}`, birthdayIn(230))

  const christmas = await anna.request<Occasion>('POST', `/api/groups/${group.id}/occasions`, {
    type: 'christmas',
    title: 'Weihnachten',
    date: nextChristmas(),
  })
  // Jörg wird gefeiert und sieht diesen Anlass deshalb nicht.
  const retirement = await anna.request<Occasion>('POST', `/api/groups/${group.id}/occasions`, {
    type: 'other',
    title: 'Jörgs Abschied aus der Werkstatt',
    date: addDays(today, 45),
    peopleIds: [ids.joerg],
  })

  const add = ideaAdder(group.id)

  // Für Ben
  const grinder = await add(joerg.device, {
    title: 'Kaffeemühle',
    for: [ids.ben],
    note: 'Die alte klemmt, kam beim Frühstück zur Sprache.',
    priceCents: 4500,
  })
  await mila.device.request('PUT', `/api/ideas/${grinder.id}/veto`, {
    reason: 'already_has',
    note: 'Steht seit Ostern im Schrank.',
  })
  const book = await add(anna, {
    title: 'Bildband über die Alpen',
    for: [ids.ben],
    priceCents: 3900,
  })
  await mila.device.request('PUT', `/api/ideas/${book.id}/claim`, {})
  await add(mila.device, {
    title: 'Konzertkarten',
    for: [ids.ben],
    note: 'Lieblingsband spielt im Frühjahr in der Stadthalle.',
    url: 'https://example.com/konzert',
  })
  await add(anna, { title: 'Dunkle Schokolade, keine Nüsse', for: [ids.ben], kind: 'preference' })

  // Für Oma Käthe
  await add(ben.device, {
    title: 'Hörbuch-Abo',
    for: [ids.kaethe],
    priceCents: 1000,
    occasionId: christmas.id,
  })
  await add(ben.device, {
    title: 'Wärmflasche mit Strickbezug',
    for: [ids.kaethe],
    occasionId: christmas.id,
  })
  await add(mila.device, {
    title: 'Mag Fotos der Enkel, am liebsten gedruckt',
    for: [ids.kaethe],
    kind: 'preference',
  })

  // Für Mila
  const climbing = await add(ben.device, {
    title: 'Kletterkurs',
    for: [ids.mila],
    note: 'Schnupperkurs in der neuen Halle am Bahnhof.',
    priceCents: 6000,
  })
  await anna.request('POST', `/api/ideas/${climbing.id}/comments`, {
    text: 'Gute Idee! Ich würde mich beteiligen.',
  })
  await joerg.device.request('POST', `/api/ideas/${climbing.id}/comments`, {
    text: 'Ich auch, dann wird es ein Zehnerblock.',
  })

  // Für Jörg
  const shears = await add(anna, { title: 'Gartenschere', for: [ids.joerg], priceCents: 2500 })
  await ben.device.request('PUT', `/api/ideas/${shears.id}/claim`, {})
  await ben.device.request('POST', `/api/ideas/${shears.id}/given`)
  await add(ben.device, {
    title: 'Liest gern Krimis aus Skandinavien',
    for: [ids.joerg],
    kind: 'preference',
  })
  await add(mila.device, {
    title: 'Fotobuch mit Bildern aus der Werkstatt',
    for: [ids.joerg],
    note: 'Die Kollegen schicken bis Ende des Monats Fotos.',
    occasionId: retirement.id,
  })

  // Für Anna, und eine gemeinsame Idee für Anna und Ben
  await add(mila.device, { title: 'Töpferkurs', for: [ids.anna] })
  await add(joerg.device, {
    title: 'Wochenende an der Ostsee',
    for: [ids.anna, ids.ben],
    note: 'Zum Hochzeitstag im Mai.',
  })

  return { group, devices: [anna, ben.device, joerg.device, mila.device] }
}

/** Wichtelgruppe: Runde in drei Wochen, bis 20 €, Paul und Sophie ziehen sich nicht. */
async function choir(): Promise<{ group: GroupDetail; devices: Device[] }> {
  const frieda = await Device.signedIn()
  const group = await frieda.request<GroupDetail>('POST', '/api/groups', {
    name: 'Chor Cantabile',
    color: 'fir',
    myName: 'Frieda',
    mode: 'secret_santa',
    round: { title: 'Wichteln im Chor', date: addDays(today, 21), budgetCents: 2000 },
  })
  const join = joiner(group.inviteCode)
  const paul = await join('Paul')
  const sophie = await join('Sophie')
  const tarek = await join('Tarek')
  const ute = await join('Ute')
  const roundId = group.round?.occasionId
  if (!roundId) throw new Error('Wichtelrunde fehlt')
  await frieda.request('PUT', `/api/occasions/${roundId}/exclusions`, {
    exclusions: [[paul.id, sophie.id]],
  })

  const add = ideaAdder(group.id)
  await add(ute.device, { title: 'Kerzen mit Zimtduft', for: [sophie.id], priceCents: 1200 })
  await add(paul.device, {
    title: 'Trinkt Tee lieber als Kaffee',
    for: [sophie.id],
    kind: 'preference',
  })
  await add(frieda, {
    title: 'Notenklammern für draußen',
    for: [tarek.id],
    priceCents: 800,
  })
  await add(sophie.device, { title: 'Thermobecher', for: [ute.id], priceCents: 1500 })
  await add(tarek.device, { title: 'Lesezeichen aus Messing', for: [group.me.id], priceCents: 900 })
  await add(ute.device, { title: 'Schokolade mit Meersalz', for: [paul.id], priceCents: 450 })
  await add(tarek.device, {
    title: 'Halspastillen für die Generalprobe',
    for: [paul.id],
    priceCents: 300,
  })
  return { group, devices: [frieda, paul.device, sophie.device, tarek.device, ute.device] }
}

async function main() {
  await runMigrations(db)
  const keller = await familyKeller()
  const chor = await choir()

  // Profile freigeben: Ohne die Gast-Konten gilt kein Profil als „in Benutzung“.
  await db.delete(user).where(
    inArray(
      user.id,
      [...keller.devices, ...chor.devices].map((d) => d.userId),
    ),
  )

  console.log('Beispielgruppen angelegt.')
  for (const { group } of [keller, chor]) {
    const link = new URL(`/e/${group.inviteCode}`, env.publicUrl)
    console.log(`${group.name}: ${link}  (Code ${group.inviteCode})`)
  }
}

try {
  await main()
} catch (err) {
  console.error('Seed fehlgeschlagen:', err instanceof Error ? err.message : err)
  console.error('Läuft die Datenbank? Starte sie mit „pnpm db:up“.')
  process.exitCode = 1
} finally {
  await pool.end()
}
