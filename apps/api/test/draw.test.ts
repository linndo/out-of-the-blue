// Wichtelrunden (Spezifikation 8) und die Abnahme von Etappe 3:
// - Unlösbare Fälle meldet die App vorab.
// - Kein Profil kann ein fremdes Los abrufen, auch der organizer nicht.
// - Kaufvermerke verraten beim Wichteln keinen Namen, auch nicht in der rohen
//   Antwort der Schnittstelle.
//
// „Nicht abrufen können“ prüfen die Tests mit zwei Welten: Alles, was ein
// Gerät über alle lesenden Endpunkte sieht, bleibt byte-gleich, wenn sich nur
// fremde Lose oder nur die kaufende Person ändern.
import type { GroupDetail, Idea, MyDraw, Occasion } from '@psst/contract'
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestContext, resetDb } from './helpers/app.ts'
import { Device } from './helpers/device.ts'
import {
  addIdea,
  family,
  joinAsExisting,
  joinAsNew,
  ROUND,
  type SantaGroup,
  santaGroup,
} from './helpers/scenario.ts'
import { type Candidates, expectSameSnapshot, operations, snapshot } from './helpers/snapshot.ts'

const ctx = createTestContext()
afterAll(() => ctx.pool.end())

const TODAY = new Date('2026-11-20T11:00:00Z')
const AFTER_ROUND = new Date('2026-12-19T08:00:00Z')
const NOT_EXISTING_ID = '00000000-0000-4000-8000-000000000000'
const IMPOSSIBLE = 'So geht es nicht auf. Nimm einen Ausschluss heraus.'

beforeEach(async () => {
  ctx.clock.now = TODAY
  await resetDb(ctx.db)
})

type Problem = { code: string; detail: string }
const problem = (res: { body: unknown }) => res.body as Problem

/** Wer zieht wen, direkt aus der Datenbank (nur für die Prüfung). */
async function assignments(roundId: string): Promise<Map<string, string>> {
  const rows = await ctx.db.execute<{ giver_id: string; recipient_id: string }>(
    sql`select giver_id, recipient_id from draw_assignments where occasion_id = ${roundId}`,
  )
  return new Map(rows.rows.map((r) => [r.giver_id, r.recipient_id]))
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  )
}

/**
 * Verteilt alle Lose außer dem von `keep` anders: Jede andere Person zieht
 * danach jemand anderen als vorher, soweit möglich. Wann geöffnet wurde,
 * bleibt je Person erhalten.
 */
async function reshuffleOthers(roundId: string, keep: string) {
  const rows = await ctx.db.execute<{
    group_id: string
    giver_id: string
    recipient_id: string
    opened_at: string | null
  }>(
    sql`select group_id, giver_id, recipient_id, opened_at from draw_assignments
        where occasion_id = ${roundId} and giver_id <> ${keep} order by giver_id`,
  )
  const givers = rows.rows.map((r) => r.giver_id)
  const recipients = rows.rows.map((r) => r.recipient_id)
  const changed = (p: string[]) => p.filter((r, i) => r !== recipients[i]).length
  const next = permutations(recipients)
    .filter((p) => p.every((r, i) => r !== givers[i]))
    .sort((a, b) => changed(b) - changed(a))[0]
  expect(next && changed(next)).toBeGreaterThan(1)
  await ctx.db.execute(
    sql`delete from draw_assignments where occasion_id = ${roundId} and giver_id <> ${keep}`,
  )
  for (const [i, row] of rows.rows.entries()) {
    await ctx.db.execute(sql`
      insert into draw_assignments (occasion_id, group_id, giver_id, recipient_id, opened_at)
      values (${roundId}, ${row.group_id}, ${row.giver_id}, ${next?.[i]}, ${row.opened_at})`)
  }
}

function santaCandidates(s: SantaGroup, extra: Partial<Candidates> = {}): Candidates {
  return {
    groups: [s.group.id, NOT_EXISTING_ID],
    members: [...s.ids, NOT_EXISTING_ID],
    ideas: [NOT_EXISTING_ID],
    comments: [NOT_EXISTING_ID],
    images: [NOT_EXISTING_ID],
    occasions: [s.roundId, NOT_EXISTING_ID],
    invites: [s.group.inviteCode],
    ...extra,
  }
}

const draw = (device: Device, roundId: string, body?: unknown) =>
  device.post<Occasion>(`/api/occasions/${roundId}/draw`, body)
const myDraw = (device: Device, roundId: string) =>
  device.get<MyDraw>(`/api/occasions/${roundId}/my-draw`)

describe('Wichtelgruppe', () => {
  it('beginnt mit genau einer Runde; wer beitritt oder angelegt wird, macht mit', async () => {
    const s = await santaGroup(ctx.app)
    expect(s.group.mode).toBe('secret_santa')
    expect(s.group.round).toMatchObject({
      title: ROUND.title,
      date: ROUND.date,
      daysUntil: 28,
      isPast: false,
      drawnAt: null,
      drawCount: 0,
      isParticipant: true,
    })
    const frieda = await s.devices[0]?.post(`/api/groups/${s.group.id}/members`, {
      name: 'Frieda',
    })
    expect(frieda?.status).toBe(201)

    const round = await s.devices[1]?.get<Occasion>(`/api/occasions/${s.roundId}`)
    expect(round?.body).toMatchObject({ type: 'secret_santa', budgetCents: 2000, people: [] })
    expect(round?.body.draw?.participants.map((p) => p.name)).toEqual([...s.names, 'Frieda'])
    expect(round?.body.draw?.isParticipant).toBe(true)

    // Die Runde ist auch der nächste Anlass (Muster: Sterne).
    const detail = await s.devices[2]?.get<GroupDetail>(`/api/groups/${s.group.id}`)
    expect(detail?.body.nextOccasion).toMatchObject({ id: s.roundId, type: 'secret_santa' })
  })

  it('braucht genau eine Runde; eine Freundesgruppe startet ohne', async () => {
    const device = await Device.signedIn(ctx.app)
    const base = { name: 'Chor', color: 'fir', myName: 'Anna' }
    const noRound = await device.post('/api/groups', { ...base, mode: 'secret_santa' })
    expect(noRound.status).toBe(400)
    const friendsWithRound = await device.post('/api/groups', { ...base, round: ROUND })
    expect(friendsWithRound.status).toBe(400)
    const past = await device.post('/api/groups', {
      ...base,
      mode: 'secret_santa',
      round: { ...ROUND, date: '2026-11-19' },
    })
    expect(past.status).toBe(409)
    expect(problem(past).code).toBe('round_over')
    const groups = await device.get<unknown[]>('/api/groups')
    expect(groups.body).toEqual([])
  })

  it('nach dem Termin: „Weiter sammeln“ macht eine Freundesgruppe, „Archivieren“ nur noch lesbar', async () => {
    const s = await santaGroup(ctx.app, ['Anna', 'Ben', 'Carla'])
    const [anna, ben] = s.devices as [Device, Device]
    ctx.clock.now = AFTER_ROUND
    const detail = await ben.get<GroupDetail>(`/api/groups/${s.group.id}`)
    expect(detail.body.round).toMatchObject({ isPast: true, daysUntil: -1 })

    const archived = await ben.patch<GroupDetail>(`/api/groups/${s.group.id}`, { archived: true })
    expect(archived.status, archived.text).toBe(200)
    expect(archived.body.archivedAt).not.toBeNull()
    const write = await anna.post(`/api/groups/${s.group.id}/ideas`, {
      kind: 'idea',
      title: 'Noten',
      recipientIds: [s.ids[1]],
    })
    expect(write.status).toBe(403)
    expect(problem(write).code).toBe('group_archived')

    const reopened = await anna.patch<GroupDetail>(`/api/groups/${s.group.id}`, {
      mode: 'friends',
    })
    expect(reopened.status, reopened.text).toBe(200)
    expect(reopened.body).toMatchObject({ mode: 'friends', archivedAt: null })
    // Die vergangene Runde bleibt sichtbar; eine neue Runde geht jederzeit.
    expect(reopened.body.round).toMatchObject({ occasionId: s.roundId, isPast: true })
    const next = await anna.post<Occasion>(`/api/groups/${s.group.id}/occasions`, {
      type: 'secret_santa',
      title: 'Wichteln im Sommer',
      date: '2027-07-01',
    })
    expect(next.status, next.text).toBe(201)
  })
})

describe('Ausschlüsse und Auslosen', () => {
  it('unlösbare Ausschlüsse meldet die App schon beim Festlegen', async () => {
    const s = await santaGroup(ctx.app, ['Anna', 'Ben', 'Carla'])
    const [anna, ben, carla] = s.ids as [string, string, string]
    const device = s.devices[1] as Device

    // Bei drei Personen geht kein einziger Ausschluss.
    const one = await device.put(`/api/occasions/${s.roundId}/exclusions`, {
      exclusions: [[anna, ben]],
    })
    expect(one.status).toBe(422)
    expect(problem(one)).toMatchObject({ code: 'draw_impossible', detail: IMPOSSIBLE })

    // Mit einer vierten Person geht es.
    const dana = await joinAsNew(ctx.app, s.group.inviteCode, 'Dana')
    const ok = await device.put<Occasion>(`/api/occasions/${s.roundId}/exclusions`, {
      exclusions: [
        [ben, anna],
        [anna, ben],
      ],
    })
    expect(ok.status, ok.text).toBe(200)
    expect(ok.body.draw?.exclusions).toEqual([[anna, ben].sort()])

    // Wer mit allen anderen ausgeschlossen ist, macht es unlösbar.
    const all = await device.put(`/api/occasions/${s.roundId}/exclusions`, {
      exclusions: [
        [anna, ben],
        [anna, carla],
        [anna, dana.memberId],
      ],
    })
    expect(problem(all)).toMatchObject({ code: 'draw_impossible', detail: IMPOSSIBLE })

    // Unsinnige Paare.
    for (const pair of [
      [anna, anna],
      [anna, NOT_EXISTING_ID],
    ]) {
      const bad = await device.put(`/api/occasions/${s.roundId}/exclusions`, {
        exclusions: [pair],
      })
      expect(problem(bad).code).toBe('invalid_exclusions')
    }

    // Auch wer Teilnehmende herausnimmt, bekommt die Meldung vorab.
    const fewer = await device.patch(`/api/occasions/${s.roundId}`, {
      participantIds: [anna, ben, carla],
    })
    expect(problem(fewer)).toMatchObject({ code: 'draw_impossible', detail: IMPOSSIBLE })
    const round = await device.get<Occasion>(`/api/occasions/${s.roundId}`)
    expect(round.body.draw?.participants).toHaveLength(4)
  })

  it('braucht mindestens drei Teilnehmende', async () => {
    const s = await santaGroup(ctx.app, ['Anna', 'Ben'])
    const res = await draw(s.devices[1] as Device, s.roundId)
    expect(res.status).toBe(422)
    expect(problem(res).code).toBe('too_few_participants')
  })

  it('das erste Mal lost jedes Profil aus, neu auslosen nur die Gründung; die Antwort enthält kein Los', async () => {
    const s = await santaGroup(ctx.app)
    const [anna, ben] = s.devices as [Device, Device]

    const first = await draw(ben, s.roundId)
    expect(first.status, first.text).toBe(200)
    expect(first.body.draw).toMatchObject({ drawCount: 1, isParticipant: true })
    expect(Object.keys(first.body.draw ?? {}).sort()).toEqual([
      'drawCount',
      'drawnAt',
      'exclusions',
      'isParticipant',
      'participants',
    ])
    expect(first.text).not.toMatch(/recipient|giver|assign/i)

    // Alle Lose zusammen ergeben eine gültige Auslosung.
    const recipients = new Set<string>()
    for (const [i, device] of s.devices.entries()) {
      const mine = await myDraw(device, s.roundId)
      expect(mine.status).toBe(200)
      expect(mine.body).toMatchObject({
        occasionId: s.roundId,
        title: ROUND.title,
        date: ROUND.date,
        budgetCents: 2000,
        openedAt: null,
        drawCount: 1,
      })
      expect(mine.body.recipient.id).not.toBe(s.ids[i])
      recipients.add(mine.body.recipient.id)
    }
    expect([...recipients].sort()).toEqual([...s.ids].sort())

    const again = await draw(ben, s.roundId)
    expect(again.status).toBe(403)
    expect(problem(again).code).toBe('organizer_only')

    // Nach der Auslosung ändert nur noch die Gründung etwas, Teilnehmende nur beim Neu-Auslosen.
    const edit = await ben.patch(`/api/occasions/${s.roundId}`, { title: 'Neu' })
    expect(problem(edit).code).toBe('organizer_only')
    const remove = await ben.delete(`/api/occasions/${s.roundId}`)
    expect(problem(remove).code).toBe('organizer_only')
    const participants = await anna.patch(`/api/occasions/${s.roundId}`, {
      participantIds: s.ids.slice(0, 4),
    })
    expect(problem(participants).code).toBe('already_drawn')
    const exclusions = await anna.put(`/api/occasions/${s.roundId}/exclusions`, {
      exclusions: [],
    })
    expect(problem(exclusions).code).toBe('already_drawn')
    const budget = await anna.patch<Occasion>(`/api/occasions/${s.roundId}`, { budgetCents: 2500 })
    expect(budget.status, budget.text).toBe(200)

    // Emil ist raus: Anna lost neu aus. Alle alten Lose verfallen.
    await s.devices[2]?.post(`/api/occasions/${s.roundId}/my-draw/open`)
    const [ids0, ids1, ids2, ids3] = s.ids as [string, string, string, string]
    const redraw = await draw(anna, s.roundId, {
      participantIds: [ids3, ids0, ids1, ids2],
      exclusions: [[ids0, ids1]],
    })
    expect(redraw.status, redraw.text).toBe(200)
    expect(redraw.body.draw).toMatchObject({ drawCount: 2, exclusions: [[ids0, ids1].sort()] })
    expect(redraw.body.draw?.participants.map((p) => p.name)).toEqual([
      'Anna',
      'Ben',
      'Carla',
      'Dana',
    ])
    expect((await myDraw(s.devices[4] as Device, s.roundId)).status).toBe(404)
    for (const device of s.devices.slice(0, 4)) {
      const mine = await myDraw(device, s.roundId)
      expect(mine.body).toMatchObject({ drawCount: 2, openedAt: null, budgetCents: 2500 })
    }
    const pairs = await assignments(s.roundId)
    expect(pairs.size).toBe(4)
    expect(pairs.get(ids0)).not.toBe(ids1)
    expect(pairs.get(ids1)).not.toBe(ids0)
    const detail = await ben.get<GroupDetail>(`/api/groups/${s.group.id}`)
    expect(detail.body.round?.drawCount).toBe(2)
  })

  it('höchstens eine kommende Runde je Gruppe; nach dem Termin wird nicht mehr ausgelost', async () => {
    const s = await santaGroup(ctx.app, ['Anna', 'Ben', 'Carla'])
    const second = await s.devices[1]?.post(`/api/groups/${s.group.id}/occasions`, {
      type: 'secret_santa',
      title: 'Noch eine',
      date: '2026-12-20',
    })
    expect(second?.status).toBe(409)
    expect(problem(second as { body: unknown }).code).toBe('round_exists')

    ctx.clock.now = AFTER_ROUND
    const late = await draw(s.devices[1] as Device, s.roundId)
    expect(late.status).toBe(409)
    expect(problem(late).code).toBe('round_over')
  })

  it('Personen ohne Gerät: Ihr Los sieht, wer ihr Profil wählt', async () => {
    const f = await family(ctx.app)
    const round = await f.devices.ben.post<Occasion>(`/api/groups/${f.group.id}/occasions`, {
      type: 'secret_santa',
      title: 'Wichteln',
      date: '2026-12-18',
    })
    expect(round.status, round.text).toBe(201)
    expect(round.body.draw?.participants).toHaveLength(5)
    expect((await draw(f.devices.joerg, round.body.id)).status).toBe(200)

    const kaethe = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.kaethe)
    const mine = await myDraw(kaethe, round.body.id)
    expect(mine.status).toBe(200)
    expect(mine.body.recipient.id).toBe((await assignments(round.body.id)).get(f.ids.kaethe))
  })
})

describe('Lose bleiben geheim', () => {
  it('kein Profil kann ein fremdes Los abrufen, auch der organizer nicht', async () => {
    const s = await santaGroup(ctx.app)
    const idea = await addIdea(
      s.devices[1] as Device,
      s.group.id,
      [s.ids[2] as string],
      'Notenständer',
    )
    const comment = await s.devices[3]?.post<{ id: string }>(`/api/ideas/${idea.id}/comments`, {
      text: 'Gute Idee',
    })
    expect((await draw(s.devices[1] as Device, s.roundId)).status).toBe(200)
    // Zwei haben ihr Päckchen schon geöffnet.
    await s.devices[2]?.post(`/api/occasions/${s.roundId}/my-draw/open`)
    await s.devices[4]?.post(`/api/occasions/${s.roundId}/my-draw/open`)

    const ops = await operations(s.devices[0] as Device)
    const candidates = santaCandidates(s, {
      ideas: [idea.id, NOT_EXISTING_ID],
      comments: [comment?.body.id as string, NOT_EXISTING_ID],
    })
    for (const [i, device] of s.devices.entries()) {
      const before = await snapshot(device, ops, candidates)
      const own = (await assignments(s.roundId)).get(s.ids[i] as string)
      await reshuffleOthers(s.roundId, s.ids[i] as string)
      expect((await assignments(s.roundId)).get(s.ids[i] as string)).toBe(own)
      const after = await snapshot(device, ops, candidates)
      expectSameSnapshot(
        before,
        after,
        `${s.names[i]} merkt, dass fremde Lose anders verteilt sind.`,
      )
    }
  })

  it('auch wer neu auslost, bekommt nur das eigene Los', async () => {
    const s = await santaGroup(ctx.app)
    const anna = s.devices[0] as Device
    await draw(s.devices[3] as Device, s.roundId)
    const redraw = await draw(anna, s.roundId)
    expect(redraw.status).toBe(200)
    expect(redraw.text).not.toMatch(/recipient|giver|assign/i)
    // Fremde Lose sind auch über das eigene Los nicht zu holen: Es gibt keinen
    // Parameter für die Person, die Sitzung bestimmt das Profil.
    const mine = await myDraw(anna, s.roundId)
    expect(mine.body.recipient.id).toBe((await assignments(s.roundId)).get(s.ids[0] as string))
    const withQuery = await anna.get<MyDraw>(
      `/api/occasions/${s.roundId}/my-draw?memberId=${s.ids[1]}`,
    )
    expect(withQuery.body).toEqual(mine.body)
  })
})

describe('Kaufvermerke beim Wichteln', () => {
  it('in einer Wichtelgruppe verrät die rohe Antwort weder Namen noch ID der kaufenden Person', async () => {
    const s = await santaGroup(ctx.app)
    const [, ben, carla, dana, emil] = s.devices as [Device, Device, Device, Device, Device]
    const danaId = s.ids[3] as string
    const emilId = s.ids[4] as string
    const idea = await addIdea(ben, s.group.id, [s.ids[2] as string], 'Notenständer')

    const claimed = await dana.put<Idea>(`/api/ideas/${idea.id}/claim`, {})
    expect(claimed.status, claimed.text).toBe(200)
    expect(claimed.body.claim).toEqual({ isAnonymous: true, isMine: true })

    for (const device of [s.devices[0] as Device, ben, emil]) {
      const res = await device.get<Idea>(`/api/ideas/${idea.id}`)
      expect(res.body.claim).toEqual({ isAnonymous: true, isMine: false })
      expect(res.text).not.toContain(danaId)
      expect(res.text).not.toContain('Dana')
    }
    // Für den Empfänger gibt es die Idee gar nicht.
    expect((await carla.get(`/api/ideas/${idea.id}`)).status).toBe(404)

    // Zwei Welten: Dana oder Emil hat gekauft. Für alle anderen ist alles gleich.
    const ops = await operations(ben)
    const candidates = santaCandidates(s, { ideas: [idea.id, NOT_EXISTING_ID] })
    const observers = s.devices.slice(0, 3)
    const before = await Promise.all(observers.map((d) => snapshot(d, ops, candidates)))
    await ctx.db.execute(sql`update claims set member_id = ${emilId} where idea_id = ${idea.id}`)
    for (const [i, device] of observers.entries()) {
      expectSameSnapshot(
        before[i] as Map<string, string>,
        await snapshot(device, ops, candidates),
        `${s.names[i]} merkt, wer gekauft hat.`,
      )
    }
    await ctx.db.execute(sql`update claims set member_id = ${danaId} where idea_id = ${idea.id}`)

    // Wer anonym kauft, zählt nicht als mitwirkend: Sonst verriete die Regel
    // „wer mitgewirkt hat, kann es nicht bekommen“ die kaufende Person.
    expect((await dana.delete(`/api/ideas/${idea.id}/claim`)).status).toBe(200)
    const current = await ben.get<Idea>(`/api/ideas/${idea.id}`)
    const edit = await ben.patch(`/api/ideas/${idea.id}`, {
      version: current.body.version,
      recipientIds: [s.ids[2], danaId],
    })
    expect(edit.status, edit.text).toBe(200)
  })

  it('in einer Freundesgruppe anonym, wenn die kaufende Person den Empfänger gezogen hat; das bleibt so', async () => {
    const f = await family(ctx.app)
    const round = await f.devices.anna.post<Occasion>(`/api/groups/${f.group.id}/occasions`, {
      type: 'secret_santa',
      title: 'Wichteln',
      date: '2026-12-18',
      participantIds: [f.ids.anna, f.ids.ben, f.ids.joerg, f.ids.mila],
    })
    expect(round.status, round.text).toBe(201)
    expect((await draw(f.devices.mila, round.body.id)).status).toBe(200)
    const pairs = await assignments(round.body.id)
    const byId = new Map(
      (['anna', 'ben', 'joerg', 'mila'] as const).map((n) => [f.ids[n], f.devices[n]]),
    )
    // Einträge macht nie, wer Jörg gezogen hat: Sonst stünde deren ID ohnehin da.
    // Wer hat Jörg gezogen, wer nicht (und ist auch nicht Jörg)?
    const santaId = [...pairs].find(([, r]) => r === f.ids.joerg)?.[0] as string
    const otherId = [f.ids.anna, f.ids.ben, f.ids.mila].find((id) => id !== santaId) as string
    const santa = byId.get(santaId) as Device
    const other = byId.get(otherId) as Device
    const observer = [...byId].find(
      ([id]) => id !== santaId && id !== otherId && id !== f.ids.joerg,
    )?.[1] as Device

    const forJoerg = await addIdea(other, f.group.id, [f.ids.joerg], 'Werkzeugkiste')
    const alsoForJoerg = await addIdea(other, f.group.id, [f.ids.joerg], 'Hängematte')
    const forKaethe = await addIdea(other, f.group.id, [f.ids.kaethe], 'Hörbuch')

    expect((await santa.put(`/api/ideas/${forJoerg.id}/claim`, {})).status).toBe(200)
    expect((await other.put(`/api/ideas/${alsoForJoerg.id}/claim`, {})).status).toBe(200)
    expect((await santa.put(`/api/ideas/${forKaethe.id}/claim`, {})).status).toBe(200)

    const anonymous = await observer.get<Idea>(`/api/ideas/${forJoerg.id}`)
    expect(anonymous.body.claim).toEqual({ isAnonymous: true, isMine: false })
    expect(anonymous.text).not.toContain(santaId)
    // Ohne Los für Jörg bzw. für jemand anderen als Jörg: mit Namen.
    const named = await observer.get<Idea>(`/api/ideas/${alsoForJoerg.id}`)
    expect(named.body.claim).toMatchObject({ isAnonymous: false, member: { id: otherId } })
    const forOther = await observer.get<Idea>(`/api/ideas/${forKaethe.id}`)
    expect(forOther.body.claim).toMatchObject({ isAnonymous: false, member: { id: santaId } })

    // Nach dem Termin: Der anonyme Vermerk bleibt anonym, neue sind wieder mit Namen.
    ctx.clock.now = AFTER_ROUND
    const later = await observer.get<Idea>(`/api/ideas/${forJoerg.id}`)
    expect(later.body.claim).toEqual({ isAnonymous: true, isMine: false })
    expect(later.text).not.toContain(santaId)
    const afterwards = await addIdea(other, f.group.id, [f.ids.joerg], 'Kalender')
    expect((await santa.put(`/api/ideas/${afterwards.id}/claim`, {})).status).toBe(200)
    const visible = await observer.get<Idea>(`/api/ideas/${afterwards.id}`)
    expect(visible.body.claim).toMatchObject({ isAnonymous: false, member: { id: santaId } })
  })
})
