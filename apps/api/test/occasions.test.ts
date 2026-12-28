// Anlässe (Spezifikation 7): Geburtstage aus den Profilen, eigene Anlässe,
// gefeierte Personen. Wer gefeiert wird, sieht den Anlass nicht.
import type { GroupDetail, Idea, Occasion, OccasionList } from '@psst/contract'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestContext, resetDb } from './helpers/app.ts'
import type { Device } from './helpers/device.ts'
import { addIdea, family } from './helpers/scenario.ts'

const ctx = createTestContext()
afterAll(() => ctx.pool.end())

const NOT_EXISTING_ID = '00000000-0000-4000-8000-000000000000'

beforeEach(async () => {
  ctx.clock.now = new Date('2026-11-20T11:00:00Z')
  await resetDb(ctx.db)
})

type Problem = { code: string }
const code = (res: { body: unknown }) => (res.body as Problem).code

const list = async (device: Device, groupId: string) =>
  (await device.get<OccasionList>(`/api/groups/${groupId}/occasions`)).body

const birthdayNames = (l: OccasionList) =>
  l.upcoming.filter((o) => o.type === 'birthday').map((o) => o.people[0]?.name)

describe('Geburtstage', () => {
  it('kommen jedes Jahr aus den Profilen; der eigene fehlt', async () => {
    const f = await family(ctx.app)
    await f.devices.anna.patch(`/api/members/${f.ids.ben}`, { birthDay: 20, birthMonth: 11 })
    await f.devices.anna.patch(`/api/members/${f.ids.joerg}`, { birthDay: 19, birthMonth: 11 })
    await f.devices.anna.patch(`/api/members/${f.ids.mila}`, { birthDay: 21, birthMonth: 11 })

    const anna = await list(f.devices.anna, f.group.id)
    expect(anna.upcoming.map((o) => [o.people[0]?.name, o.date, o.daysUntil])).toEqual([
      ['Ben', '2026-11-20', 0],
      ['Mila', '2026-11-21', 1],
      // 29. Februar: in Jahren ohne Schalttag am 28.
      ['Oma Käthe', '2027-02-28', 100],
      ['Jörg', '2027-11-19', 364],
    ])
    expect(anna.upcoming[0]).toEqual({
      id: null,
      type: 'birthday',
      title: null,
      date: '2026-11-20',
      daysUntil: 0,
      people: [expect.objectContaining({ id: f.ids.ben, name: 'Ben' })],
      budgetCents: null,
    })
    expect(anna.past).toEqual([])

    // Der eigene Geburtstag fehlt, auch als nächster Anlass.
    const ben = await list(f.devices.ben, f.group.id)
    expect(birthdayNames(ben)).toEqual(['Mila', 'Oma Käthe', 'Jörg'])
    const detail = await f.devices.ben.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(detail.body.nextOccasion).toMatchObject({ type: 'birthday', people: [{ name: 'Mila' }] })
    const annaDetail = await f.devices.anna.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(annaDetail.body.nextOccasion).toMatchObject({ people: [{ name: 'Ben' }] })
  })

  it('gelten als Kalendertage in Europe/Berlin; im Schaltjahr ist der 29. Februar dran', async () => {
    const f = await family(ctx.app)
    await f.devices.anna.patch(`/api/members/${f.ids.ben}`, { birthDay: 20, birthMonth: 11 })

    // 23:30 Uhr UTC am 19. ist in Berlin schon der 20.
    ctx.clock.now = new Date('2026-11-19T23:30:00Z')
    expect((await list(f.devices.anna, f.group.id)).upcoming[0]).toMatchObject({
      date: '2026-11-20',
      daysUntil: 0,
    })
    // Kurz vor Mitternacht in Berlin ist es noch der 20.
    ctx.clock.now = new Date('2026-11-20T22:59:00Z')
    expect((await list(f.devices.anna, f.group.id)).upcoming[0]).toMatchObject({
      date: '2026-11-20',
    })

    ctx.clock.now = new Date('2027-12-01T12:00:00Z')
    const kaethe = (await list(f.devices.anna, f.group.id)).upcoming.find(
      (o) => o.people[0]?.id === f.ids.kaethe,
    )
    expect(kaethe?.date).toBe('2028-02-29')
  })

  it('wer die Gruppe verlässt, hat hier keinen Geburtstag mehr', async () => {
    const f = await family(ctx.app)
    const removed = await f.devices.anna.delete(`/api/members/${f.ids.kaethe}`)
    expect(removed.status).toBe(204)
    expect(birthdayNames(await list(f.devices.ben, f.group.id))).toEqual([])
  })
})

describe('Eigene Anlässe', () => {
  it('wer gefeiert wird, sieht den Anlass nirgends; Abrufen ist 404 wie „gibt es nicht“', async () => {
    const f = await family(ctx.app)
    const farewell = await f.devices.anna.post<Occasion>(`/api/groups/${f.group.id}/occasions`, {
      type: 'other',
      title: 'Bens Abschied',
      date: '2026-11-25',
      peopleIds: [f.ids.ben],
    })
    expect(farewell.status, farewell.text).toBe(201)
    expect(farewell.body).toMatchObject({
      type: 'other',
      title: 'Bens Abschied',
      daysUntil: 5,
      isPast: false,
      people: [{ id: f.ids.ben, name: 'Ben' }],
      createdBy: { id: f.ids.anna },
      draw: null,
    })
    const christmas = await f.devices.joerg.post<Occasion>(`/api/groups/${f.group.id}/occasions`, {
      type: 'christmas',
      title: 'Weihnachten',
      date: '2026-12-24',
    })
    expect(christmas.status).toBe(201)
    const idea = await addIdea(f.devices.joerg, f.group.id, [f.ids.mila], 'Fotobuch', {
      occasionId: farewell.body.id,
    })
    expect(idea.occasion).toEqual({
      id: farewell.body.id,
      type: 'other',
      title: 'Bens Abschied',
      date: '2026-11-25',
    })

    // Jörg sieht den Abschied als nächsten Anlass, Ben Weihnachten.
    const joerg = await f.devices.joerg.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(joerg.body.nextOccasion).toMatchObject({ id: farewell.body.id })
    const ben = await f.devices.ben.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(ben.body.nextOccasion).toMatchObject({ id: christmas.body.id })
    expect(ben.text).not.toContain('Abschied')

    const benList = await f.devices.ben.get(`/api/groups/${f.group.id}/occasions`)
    expect(benList.text).not.toContain(farewell.body.id)
    expect(benList.text).not.toContain('Abschied')

    // An der Idee fehlt der Anlass für Ben.
    const benIdea = await f.devices.ben.get<Idea>(`/api/ideas/${idea.id}`)
    expect(benIdea.body.occasion).toBeNull()
    expect(benIdea.text).not.toContain(farewell.body.id)

    // Verborgen und nicht vorhanden antworten byte-gleich.
    for (const [method, path, body] of [
      ['GET', '/api/occasions/{id}', undefined],
      ['PATCH', '/api/occasions/{id}', { title: 'Neu' }],
      ['DELETE', '/api/occasions/{id}', undefined],
      ['PUT', '/api/occasions/{id}/exclusions', { exclusions: [] }],
      ['POST', '/api/occasions/{id}/draw', {}],
      ['GET', '/api/occasions/{id}/my-draw', undefined],
    ] as const) {
      const hidden = await f.devices.ben.request(
        method,
        path.replace('{id}', farewell.body.id),
        body,
      )
      const missing = await f.devices.ben.request(
        method,
        path.replace('{id}', NOT_EXISTING_ID),
        body,
      )
      expect(`${hidden.status} ${hidden.text}`, `${method} ${path}`).toBe(
        `${missing.status} ${missing.text}`,
      )
      expect(hidden.status).toBe(404)
    }
    // Zuordnen geht auch nicht, mit derselben Antwort wie bei einer erfundenen ID.
    const assignHidden = await f.devices.ben.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Kuchen',
      recipientIds: [f.ids.mila],
      occasionId: farewell.body.id,
    })
    const assignMissing = await f.devices.ben.post(`/api/groups/${f.group.id}/ideas`, {
      kind: 'idea',
      title: 'Kuchen',
      recipientIds: [f.ids.mila],
      occasionId: NOT_EXISTING_ID,
    })
    expect(assignHidden.status).toBe(422)
    expect(code(assignHidden)).toBe('invalid_occasion')
    expect(assignHidden.text).toBe(assignMissing.text)
  })

  it('gefeiert wird weder, wer anfragt, noch wer den Anlass angelegt hat', async () => {
    const f = await family(ctx.app)
    const self = await f.devices.ben.post(`/api/groups/${f.group.id}/occasions`, {
      type: 'other',
      title: 'Meine Feier',
      date: '2026-12-01',
      peopleIds: [f.ids.ben],
    })
    expect(self.status).toBe(422)
    expect(code(self)).toBe('celebrated_is_self')

    const wedding = await f.devices.anna.post<Occasion>(`/api/groups/${f.group.id}/occasions`, {
      type: 'wedding',
      title: 'Hochzeit',
      date: '2027-06-12',
      peopleIds: [f.ids.mila, f.ids.joerg],
    })
    expect(wedding.status, wedding.text).toBe(201)
    // Reihenfolge wie in der Gruppe, nicht wie in der Anfrage.
    expect(wedding.body.people.map((p) => p.name)).toEqual(['Jörg', 'Mila'])

    const creator = await f.devices.ben.patch(`/api/occasions/${wedding.body.id}`, {
      peopleIds: [f.ids.joerg, f.ids.anna],
    })
    expect(creator.status).toBe(422)
    expect(code(creator)).toBe('celebrated_is_creator')
    const unknown = await f.devices.ben.patch(`/api/occasions/${wedding.body.id}`, {
      peopleIds: [NOT_EXISTING_ID],
    })
    expect(code(unknown)).toBe('invalid_people')

    // Wer gefeiert wird, sieht nichts; nach dem Ändern sieht Mila sie wieder.
    expect((await f.devices.mila.get(`/api/occasions/${wedding.body.id}`)).status).toBe(404)
    const changed = await f.devices.ben.patch<Occasion>(`/api/occasions/${wedding.body.id}`, {
      peopleIds: [f.ids.joerg],
    })
    expect(changed.status).toBe(200)
    expect((await f.devices.mila.get(`/api/occasions/${wedding.body.id}`)).status).toBe(200)
    expect((await f.devices.joerg.get(`/api/occasions/${wedding.body.id}`)).status).toBe(404)

    // Wichtelrunden haben keine gefeierten Personen.
    const round = await f.devices.anna.post(`/api/groups/${f.group.id}/occasions`, {
      type: 'secret_santa',
      title: 'Wichteln',
      date: '2026-12-18',
      peopleIds: [f.ids.ben],
    })
    expect(code(round)).toBe('invalid_people')
    const notRound = await f.devices.anna.post(`/api/groups/${f.group.id}/occasions`, {
      type: 'other',
      title: 'Feier',
      date: '2026-12-18',
      participantIds: [f.ids.ben],
    })
    expect(code(notRound)).toBe('not_a_round')
  })

  it('Reihenfolge: nach Datum, dann Art; Vergangenes der letzten zwölf Monate, neuestes zuerst', async () => {
    const f = await family(ctx.app)
    await f.devices.anna.patch(`/api/members/${f.ids.mila}`, { birthDay: 24, birthMonth: 12 })
    const make = (type: string, title: string, date: string) =>
      f.devices.anna.post(`/api/groups/${f.group.id}/occasions`, { type, title, date })
    await make('other', 'Bescherung bei Oma', '2026-12-24')
    await make('christmas', 'Heiligabend', '2026-12-24')
    await make('other', 'Adventskaffee', '2026-11-29')
    await make('other', 'Laternenumzug', '2026-11-11')
    await make('other', 'Herbstfest', '2026-10-03')
    await make('other', 'Vor langer Zeit', '2025-10-01')

    const l = await list(f.devices.anna, f.group.id)
    expect(l.upcoming.map((o) => o.title ?? `Geburtstag ${o.people[0]?.name}`)).toEqual([
      'Adventskaffee',
      'Geburtstag Mila',
      'Heiligabend',
      'Bescherung bei Oma',
      'Geburtstag Oma Käthe',
    ])
    expect(l.past.map((o) => [o.title, o.daysUntil])).toEqual([
      ['Laternenumzug', -9],
      ['Herbstfest', -48],
    ])
    const detail = await f.devices.anna.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(detail.body.nextOccasion?.title).toBe('Adventskaffee')
  })

  it('ändern und löschen darf jedes Profil; zugeordnete Ideen bleiben, nur ohne Anlass', async () => {
    const f = await family(ctx.app)
    const party = await f.devices.anna.post<Occasion>(`/api/groups/${f.group.id}/occasions`, {
      type: 'other',
      title: 'Sommerfest',
      date: '2027-07-10',
      budgetCents: 3000,
    })
    const edited = await f.devices.mila.patch<Occasion>(`/api/occasions/${party.body.id}`, {
      title: 'Gartenfest',
      date: '2027-07-17',
      budgetCents: null,
    })
    expect(edited.status, edited.text).toBe(200)
    expect(edited.body).toMatchObject({
      title: 'Gartenfest',
      date: '2027-07-17',
      budgetCents: null,
    })
    // Leere Änderung: nichts passiert, kein Fehler.
    const nothing = await f.devices.ben.patch<Occasion>(`/api/occasions/${party.body.id}`, {})
    expect(nothing.status, nothing.text).toBe(200)
    expect(nothing.body.title).toBe('Gartenfest')
    const noMemberChange = await f.devices.ben.patch(`/api/members/${f.ids.joerg}`, {})
    expect(noMemberChange.status, noMemberChange.text).toBe(200)

    const idea = await addIdea(f.devices.ben, f.group.id, [f.ids.joerg], 'Grillzange', {
      occasionId: party.body.id,
    })
    const moved = await f.devices.ben.patch<Idea>(`/api/ideas/${idea.id}`, {
      version: idea.version,
      occasionId: null,
    })
    expect(moved.body.occasion).toBeNull()
    const back = await f.devices.ben.patch<Idea>(`/api/ideas/${idea.id}`, {
      version: moved.body.version,
      occasionId: party.body.id,
    })
    expect(back.body.occasion?.title).toBe('Gartenfest')

    const removed = await f.devices.joerg.delete(`/api/occasions/${party.body.id}`)
    expect(removed.status).toBe(204)
    expect((await f.devices.anna.get(`/api/occasions/${party.body.id}`)).status).toBe(404)
    const after = await f.devices.anna.get<Idea>(`/api/ideas/${idea.id}`)
    expect(after.status).toBe(200)
    expect(after.body.occasion).toBeNull()
  })

  it('in einer archivierten Gruppe nur lesen', async () => {
    const f = await family(ctx.app)
    await f.devices.anna.patch(`/api/groups/${f.group.id}`, { archived: true })
    const res = await f.devices.ben.post(`/api/groups/${f.group.id}/occasions`, {
      type: 'other',
      title: 'Feier',
      date: '2026-12-01',
    })
    expect(res.status).toBe(403)
    expect(code(res)).toBe('group_archived')
    expect((await f.devices.ben.get(`/api/groups/${f.group.id}/occasions`)).status).toBe(200)
  })
})
