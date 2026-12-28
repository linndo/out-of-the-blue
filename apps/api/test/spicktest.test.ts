// Der Spicktest (Spezifikation Abschnitt 2): Kein Profil erfährt, was andere
// für dieses Profil eingetragen haben, und auch nicht, dass es etwas gibt.
//
// 1. Er baut eine Welt, in der jeder Eintrag einen Markierungstext je
//    Empfänger trägt (SPICK-<member-id>).
// 2. Er ruft als jedes Gerät alle lesenden Endpunkte aus /api/openapi.json auf,
//    mit allen bekannten IDs, auch verborgenen.
// 3. Keine Antwort darf eine Markierung für ein Profil des Geräts enthalten.
// 4. Dann löscht er alle Einträge über das Gerät (Ideen für das Profil,
//    Anlässe, bei denen es gefeiert wird, und Lose mit seinem Namen) und ruft
//    alles noch einmal auf: Die Antworten müssen byte-gleich sein.
// 5. Schreibende Endpunkte auf verborgene IDs antworten genau wie auf IDs,
//    die es nicht gibt.
//
// Die Welt hat Gruppen in beiden Modi: zwei Freundesgruppen und eine
// Wichtelgruppe mit ausgeloster Runde und anonymen Kaufvermerken. Ben nutzt ein
// Konto mit gesichertem Profil, alle anderen sind Gäste.
//
// Neue Endpunkte sind automatisch dabei. Kennt der Test einen Pfadparameter
// nicht, schlägt er fehl, damit jemand ihn hier einträgt.
import type { GroupDetail, ImageInfo, Occasion } from '@psst/contract'
import { sql } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { createTestContext, resetDb } from './helpers/app.ts'
import type { Device } from './helpers/device.ts'
import {
  addIdea,
  family,
  foundGroup,
  joinAsExisting,
  joinAsNew,
  signInWithEmail,
} from './helpers/scenario.ts'
import { type Candidates, operations, snapshot } from './helpers/snapshot.ts'

const ctx = createTestContext()
afterAll(() => ctx.pool.end())

// Feste Uhr, damit Geburtstage und Termine während des Laufs gleich bleiben.
const NOW = new Date('2026-11-20T11:00:00Z')
ctx.clock.now = NOW

const NOT_EXISTING_ID = '00000000-0000-4000-8000-000000000000'
const NOT_EXISTING_CODE = 'ACDEFGHJKM'
const marker = (memberId: string) => `SPICK-${memberId}`

type Profile = { memberId: string; groupId: string; device: Device; name: string }
type DeviceUnderTest = { name: string; device: Device; memberIds: string[] }

type Hidden = { ideaId: string; commentId: string; occasionId: string }

type World = {
  devices: DeviceUnderTest[]
  groupIds: string[]
  memberIds: string[]
  /** Gruppe je Profil, für die Gegenprobe. */
  groupOf: Map<string, string>
  ideaIds: string[]
  commentIds: string[]
  imageIds: string[]
  occasionIds: string[]
  codes: string[]
  /** Je Gerät: verborgene Idee, Kommentar und Anlass über dieses Gerät. */
  hidden: Map<string, Hidden>
}

let photo: Uint8Array | undefined
async function testPhoto(): Promise<Uint8Array> {
  photo ??= new Uint8Array(
    await sharp({ create: { width: 64, height: 48, channels: 3, background: '#e0457a' } })
      .jpeg()
      .toBuffer(),
  )
  return photo
}

/** Zwei Freundesgruppen (Ben ist in beiden) und eine Wichtelgruppe. */
async function buildWorld(): Promise<World> {
  await resetDb(ctx.db)
  const f = await family(ctx.app)
  const kaethe = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.kaethe)

  const friends = await foundGroup(ctx.app, { name: 'Freunde', color: 'lagoon', myName: 'Lea' })
  const lea = { device: friends.organizer, memberId: friends.group.me.id }
  const benInFriends = await f.devices.ben.post<{ memberId: string }>(
    `/api/invites/${friends.group.inviteCode}/join`,
    { newMember: { name: 'Ben' } },
  )
  const sam = await joinAsNew(ctx.app, friends.group.inviteCode, 'Sam')

  // Ben hat ein Konto und sein Profil in der ersten Gruppe gesichert.
  await signInWithEmail(ctx, f.devices.ben, 'ben@example.com')
  const secured = await f.devices.ben.post(`/api/members/${f.ids.ben}/secure`)
  expect(secured.status, secured.text).toBe(200)

  // Wichtelgruppe: Mila gründet, Jörg, Lea und Sam machen mit.
  const santaRes = await f.devices.mila.post<GroupDetail>('/api/groups', {
    name: 'Wichteln',
    color: 'fir',
    myName: 'Mila',
    mode: 'secret_santa',
    round: { title: 'Wichteln im Advent', date: '2026-12-18', budgetCents: 2000 },
  })
  expect(santaRes.status, santaRes.text).toBe(201)
  const santa = santaRes.body
  const santaJoin = async (device: Device, name: string) => {
    const res = await device.post<{ memberId: string }>(`/api/invites/${santa.inviteCode}/join`, {
      newMember: { name },
    })
    expect(res.status, res.text).toBe(200)
    return res.body.memberId
  }
  const joergInSanta = await santaJoin(f.devices.joerg, 'Jörg')
  const leaInSanta = await santaJoin(lea.device, 'Lea')
  const samInSanta = await santaJoin(sam.device, 'Sam')

  const g1 = f.group.id
  const g2 = friends.group.id
  const g3 = santa.id
  const groupOne: Profile[] = [
    { memberId: f.ids.anna, groupId: g1, device: f.devices.anna, name: 'Anna' },
    { memberId: f.ids.ben, groupId: g1, device: f.devices.ben, name: 'Ben' },
    { memberId: f.ids.joerg, groupId: g1, device: f.devices.joerg, name: 'Jörg' },
    { memberId: f.ids.mila, groupId: g1, device: f.devices.mila, name: 'Mila' },
    { memberId: f.ids.kaethe, groupId: g1, device: kaethe, name: 'Käthe' },
  ]
  const groupTwo: Profile[] = [
    { memberId: lea.memberId, groupId: g2, device: lea.device, name: 'Lea' },
    { memberId: benInFriends.body.memberId, groupId: g2, device: f.devices.ben, name: 'Ben' },
    { memberId: sam.memberId, groupId: g2, device: sam.device, name: 'Sam' },
  ]
  const groupThree: Profile[] = [
    { memberId: santa.me.id, groupId: g3, device: f.devices.mila, name: 'Mila' },
    { memberId: joergInSanta, groupId: g3, device: f.devices.joerg, name: 'Jörg' },
    { memberId: leaInSanta, groupId: g3, device: lea.device, name: 'Lea' },
    { memberId: samInSanta, groupId: g3, device: sam.device, name: 'Sam' },
  ]
  const roundId = santa.round?.occasionId as string
  const drawn = await f.devices.mila.post(`/api/occasions/${roundId}/draw`)
  expect(drawn.status, drawn.text).toBe(200)

  const ideaIds: string[] = []
  const commentIds: string[] = []
  const imageIds: string[] = []
  const occasionIds: string[] = [roundId]
  const hiddenByMember = new Map<string, Hidden>()

  for (const profiles of [groupOne, groupTwo, groupThree]) {
    for (let i = 0; i < profiles.length; i++) {
      const target = profiles[i] as Profile
      const a = profiles[(i + 1) % profiles.length] as Profile
      const b = profiles[(i + 2) % profiles.length] as Profile
      const neighbour = profiles[(i + 1) % profiles.length] as Profile
      const m = marker(target.memberId)
      const g = target.groupId

      // Idee mit Foto, Kommentar, Veto und Kaufvermerk.
      const image = await a.device.upload<ImageInfo>(`/api/images?groupId=${g}`, await testPhoto())
      imageIds.push(image.body.id)
      const idea = await addIdea(a.device, g, [target.memberId], `${m} Idee`, {
        note: `${m} Notiz`,
        url: `https://example.com/${m}`,
        priceCents: 4200,
        imageId: image.body.id,
      })
      ideaIds.push(idea.id)
      const comment = await b.device.post<{ id: string }>(`/api/ideas/${idea.id}/comments`, {
        text: `${m} Kommentar`,
      })
      commentIds.push(comment.body.id)

      // Anlass, bei dem das Profil gefeiert wird, und eine Idee für jemand
      // anderen, die diesem Anlass zugeordnet ist.
      const occasion = await a.device.post<Occasion>(`/api/groups/${g}/occasions`, {
        type: 'other',
        title: `${m} Feier`,
        date: '2026-12-05',
        peopleIds: [target.memberId],
      })
      expect(occasion.status, occasion.text).toBe(201)
      occasionIds.push(occasion.body.id)
      ideaIds.push(
        (await addIdea(b.device, g, [a.memberId], 'Zur Feier', { occasionId: occasion.body.id }))
          .id,
      )
      hiddenByMember.set(target.memberId, {
        ideaId: idea.id,
        commentId: comment.body.id,
        occasionId: occasion.body.id,
      })
      await a.device.put(`/api/ideas/${idea.id}/veto`, {
        reason: 'does_not_fit',
        note: `${m} Veto`,
      })
      await b.device.put(`/api/ideas/${idea.id}/claim`, { confirmVeto: true })

      // Vorliebe.
      const pref = await a.device.post<{ id: string }>(`/api/groups/${g}/ideas`, {
        kind: 'preference',
        title: `${m} Vorliebe`,
        recipientIds: [target.memberId],
      })
      ideaIds.push(pref.body.id)

      // Für zwei Personen (z. B. ein Paar): Markierungen für beide.
      const third = profiles.find(
        (p) => p.memberId !== target.memberId && p.memberId !== neighbour.memberId && p !== b,
      ) as Profile
      if (neighbour.memberId !== target.memberId && third) {
        const couple = await addIdea(
          third.device,
          g,
          [target.memberId, neighbour.memberId],
          `${m} ${marker(neighbour.memberId)} Paar`,
        )
        ideaIds.push(couple.id)
      }

      // Geändert von jemand anderem.
      const edited = await addIdea(a.device, g, [target.memberId], `${m} vor Änderung`)
      await b.device.patch(`/api/ideas/${edited.id}`, { version: 1, title: `${m} geändert` })
      ideaIds.push(edited.id)

      // Im Papierkorb.
      const trashed = await addIdea(a.device, g, [target.memberId], `${m} gelöscht`)
      await b.device.delete(`/api/ideas/${trashed.id}`)
      ideaIds.push(trashed.id)

      // Schon verschenkt.
      const given = await addIdea(a.device, g, [target.memberId], `${m} verschenkt`)
      await b.device.put(`/api/ideas/${given.id}/claim`)
      await b.device.post(`/api/ideas/${given.id}/given`)
      ideaIds.push(given.id)
    }
  }

  // Unverfängliche Einträge, damit die Listen nicht leer sind.
  const christmas = await f.devices.anna.post<Occasion>(`/api/groups/${g1}/occasions`, {
    type: 'christmas',
    title: 'Weihnachten',
    date: '2026-12-24',
  })
  occasionIds.push(christmas.body.id)
  ideaIds.push(
    (
      await addIdea(f.devices.anna, g1, [f.ids.joerg], 'Neutral: Socken', {
        occasionId: christmas.body.id,
      })
    ).id,
  )
  await f.devices.ben.patch(`/api/members/${f.ids.mila}`, { birthDay: 3, birthMonth: 12 })
  // Ein Foto, das noch an keiner Idee hängt (nur Anna sieht es).
  imageIds.push(
    (await f.devices.anna.upload<ImageInfo>(`/api/images?groupId=${g1}`, await testPhoto())).body
      .id,
  )

  const all = [...groupOne, ...groupTwo, ...groupThree]
  const devices: DeviceUnderTest[] = []
  for (const p of all) {
    const existing = devices.find((d) => d.device === p.device)
    if (existing) existing.memberIds.push(p.memberId)
    else devices.push({ name: p.name, device: p.device, memberIds: [p.memberId] })
  }
  const hidden = new Map<string, Hidden>()
  for (const d of devices) {
    const first = hiddenByMember.get(d.memberIds[0] as string)
    if (first) hidden.set(d.name, first)
  }

  return {
    devices,
    groupIds: [g1, g2, g3],
    memberIds: all.map((p) => p.memberId),
    groupOf: new Map(all.map((p) => [p.memberId, p.groupId])),
    ideaIds,
    commentIds,
    imageIds,
    occasionIds,
    codes: [f.group.inviteCode, friends.group.inviteCode, santa.inviteCode],
    hidden,
  }
}

/** Alle Werte, die der Test für Pfadparameter einsetzt, auch verborgene. */
function candidates(world: World): Candidates {
  return {
    groups: [...world.groupIds, NOT_EXISTING_ID],
    members: [...world.memberIds, NOT_EXISTING_ID],
    ideas: [...world.ideaIds, NOT_EXISTING_ID],
    comments: [...world.commentIds, NOT_EXISTING_ID],
    images: [...world.imageIds, NOT_EXISTING_ID],
    occasions: [...world.occasionIds, NOT_EXISTING_ID],
    invites: [...world.codes, NOT_EXISTING_CODE],
  }
}

/** Schreibende Endpunkte auf verborgene Einträge, mit gültigen Beispiel-Inhalten. */
const SAMPLE_BODIES: Record<string, unknown> = {
  'PATCH /api/ideas/{id}': { version: 1, title: 'Neu' },
  'DELETE /api/ideas/{id}': undefined,
  'POST /api/ideas/{id}/restore': {},
  'PUT /api/ideas/{id}/veto': { reason: 'already_has' },
  'DELETE /api/ideas/{id}/veto': undefined,
  'PUT /api/ideas/{id}/claim': { confirmVeto: true },
  'DELETE /api/ideas/{id}/claim': undefined,
  'POST /api/ideas/{id}/given': {},
  'POST /api/ideas/{id}/comments': { text: 'Hallo' },
  'PATCH /api/comments/{id}': { text: 'Hallo' },
  'DELETE /api/comments/{id}': undefined,
  'PATCH /api/occasions/{id}': { title: 'Hallo' },
  'DELETE /api/occasions/{id}': undefined,
  'PUT /api/occasions/{id}/exclusions': { exclusions: [] },
  'POST /api/occasions/{id}/draw': {},
  'POST /api/occasions/{id}/my-draw/open': {},
}

// Je Gerät eine frische Welt und alle Endpunkte zweimal: Das dauert.
describe('Spicktest', { timeout: 120_000 }, () => {
  it('kein Gerät findet Markierungen über sich; mit und ohne Einträge über sich ist alles gleich', async () => {
    const probe = await buildWorld()
    const deviceNames = probe.devices.map((d) => d.name)
    const ops = await operations(probe.devices[0]?.device as Device)
    const gets = ops.filter((o) => o.method === 'GET').map((o) => o.path)
    // Gegenprobe: Die Liste kommt wirklich aus der OpenAPI-Beschreibung.
    expect(gets).toEqual(
      expect.arrayContaining([
        '/api/groups',
        '/api/groups/{id}',
        '/api/groups/{id}/trash',
        '/api/invites/{code}',
        '/api/members/{id}/ideas',
        '/api/ideas/{id}',
        '/api/ideas/{id}/comments',
        '/api/groups/{id}/occasions',
        '/api/occasions/{id}',
        '/api/occasions/{id}/my-draw',
      ]),
    )

    let checked = 0
    for (const name of deviceNames) {
      // Für jedes Gerät eine frische Welt, weil danach Einträge gelöscht werden.
      const world = await buildWorld()
      const dut = world.devices.find((d) => d.name === name) as DeviceUnderTest
      const markers = dut.memberIds.map(marker)

      const before = await snapshot(dut.device, ops, candidates(world))
      for (const [url, response] of before) {
        for (const m of markers) {
          if (response.includes(m)) {
            throw new Error(`${name} liest bei GET ${url} einen Eintrag über sich:\n${response}`)
          }
        }
        // Datenantworten werden nie zwischengespeichert; Bilder nur mit Rückfrage.
        if (response.startsWith('200 image/')) {
          expect(response).toContain('cache=private, no-cache')
        } else if (!url.endsWith('/openapi.json')) {
          expect(response).toContain('cache=no-store')
        }
        checked++
      }

      // Gegenprobe: Andere Geräte derselben Gruppe sehen diese Markierungen sehr wohl.
      const firstGroup = world.groupOf.get(dut.memberIds[0] as string)
      const other = world.devices.find(
        (d) =>
          d.name !== name &&
          d.memberIds.some((id) => world.groupOf.get(id) === firstGroup) &&
          !d.memberIds.some((id) => dut.memberIds.includes(id)),
      ) as DeviceUnderTest
      const otherView = await other.device.get(`/api/members/${dut.memberIds[0]}/ideas`)
      expect(otherView.status).toBe(200)
      expect(otherView.text).toContain(markers[0])
      const otherOccasions = await other.device.get(`/api/groups/${firstGroup}/occasions`)
      expect(otherOccasions.status).toBe(200)
      expect(otherOccasions.text).toContain(markers[0])

      // Alle Einträge über das Gerät entfernen und vergleichen: Ideen für das
      // Profil, Anlässe, bei denen es gefeiert wird, und Lose mit seinem Namen.
      for (const memberId of dut.memberIds) {
        await ctx.db.execute(sql`
          update ideas set occasion_id = null where occasion_id in (
            select occasion_id from occasion_people where member_id = ${memberId}
          )`)
        await ctx.db.execute(sql`
          delete from occasions where id in (
            select occasion_id from occasion_people where member_id = ${memberId}
          )`)
        await ctx.db.execute(sql`delete from draw_assignments where recipient_id = ${memberId}`)
        await ctx.db.execute(sql`
          delete from ideas where id in (
            select idea_id from idea_recipients where member_id = ${memberId}
          )`)
      }
      const after = await snapshot(dut.device, ops, candidates(world))
      expect([...after.keys()]).toEqual([...before.keys()])
      for (const [url, response] of before) {
        if (after.get(url) !== response) {
          throw new Error(
            `${name}: GET ${url} verrät, dass es Einträge über das Profil gibt.\n--- mit\n${response}\n--- ohne\n${after.get(url)}`,
          )
        }
      }
    }
    expect(checked).toBeGreaterThan(300)
  })

  it('schreibende Endpunkte antworten auf verborgene IDs wie auf nicht vorhandene', async () => {
    const world = await buildWorld()
    const ops = await operations(world.devices[0]?.device as Device)
    const writes = ops.filter(
      (o) => o.method !== 'GET' && /^\/api\/(ideas|comments|occasions)\/\{id\}/.test(o.path),
    )
    // Jeder schreibende Endpunkt auf Ideen, Kommentare und Anlässe braucht ein Beispiel.
    for (const op of writes) {
      expect(Object.keys(SAMPLE_BODIES), `Beispiel fehlt für ${op.method} ${op.path}`).toContain(
        `${op.method} ${op.path}`,
      )
    }
    for (const dut of world.devices) {
      const hidden = world.hidden.get(dut.name)
      if (!hidden) continue
      for (const op of writes) {
        const key = `${op.method} ${op.path}`
        const hiddenId = op.path.startsWith('/api/comments')
          ? hidden.commentId
          : op.path.startsWith('/api/occasions')
            ? hidden.occasionId
            : hidden.ideaId
        const body = SAMPLE_BODIES[key]
        const a = await dut.device.request(op.method, op.path.replace('{id}', hiddenId), body)
        const b = await dut.device.request(
          op.method,
          op.path.replace('{id}', NOT_EXISTING_ID),
          body,
        )
        expect(`${a.status} ${a.text}`, `${dut.name}: ${key}`).toBe(`${b.status} ${b.text}`)
        expect(a.status).toBe(404)
      }
    }
    // Nichts wurde verändert.
    const rows = await ctx.db.execute(
      sql`select count(*)::int as n from comments where text = 'Hallo'`,
    )
    expect(rows.rows[0]).toEqual({ n: 0 })
    const titles = await ctx.db.execute(
      sql`select count(*)::int as n from occasions where title = 'Hallo'`,
    )
    expect(titles.rows[0]).toEqual({ n: 0 })
  })
})
