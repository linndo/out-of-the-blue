import type { GroupDetail, GroupSummary, InviteInfo, Member, MemberIdeas } from '@psst/contract'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestContext, resetDb } from './helpers/app.ts'
import { Device } from './helpers/device.ts'
import { addIdea, family, foundGroup, joinAsNew } from './helpers/scenario.ts'

const ctx = createTestContext()
beforeEach(() => resetDb(ctx.db))
afterAll(() => ctx.pool.end())

describe('Gruppe gründen', () => {
  it('legt Gruppe, organizer und Zugang an', async () => {
    const { organizer, group } = await foundGroup(ctx.app, { name: 'Familie Keller' })
    expect(group.name).toBe('Familie Keller')
    expect(group.color).toBe('raspberry')
    expect(group.mode).toBe('friends')
    expect(group.me.role).toBe('organizer')
    expect(group.inviteCode).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{10}$/)
    expect(group.members).toHaveLength(1)

    const list = await organizer.get<GroupSummary[]>('/api/groups')
    expect(list.body.map((g) => g.id)).toEqual([group.id])
  })

  it('ohne Sitzung gibt es 401', async () => {
    const device = new Device(ctx.app)
    const res = await device.get('/api/groups')
    expect(res.status).toBe(401)
    expect(res.headers.get('content-type')).toContain('application/problem+json')
  })

  it('ein fremdes Gerät sieht die Gruppe nicht (404)', async () => {
    const { group } = await foundGroup(ctx.app)
    const stranger = await Device.signedIn(ctx.app)
    const res = await stranger.get(`/api/groups/${group.id}`)
    expect(res.status).toBe(404)
  })
})

describe('Einladung', () => {
  it('zeigt Gruppenname und alle Personen', async () => {
    const { group } = await foundGroup(ctx.app)
    const guest = await Device.signedIn(ctx.app)
    const res = await guest.get<InviteInfo>(`/api/invites/${group.inviteCode}`)
    expect(res.status).toBe(200)
    expect(res.body.name).toBe('Familie Keller')
    expect(res.body.members.map((m) => m.name)).toEqual(['Anna'])
    expect(res.body.members[0]?.inUse).toBe(true)
    expect(res.body.myMemberId).toBeNull()
  })

  it('Code ist unabhängig von Groß- und Kleinschreibung', async () => {
    const { group } = await foundGroup(ctx.app)
    const guest = await Device.signedIn(ctx.app)
    const res = await guest.get(`/api/invites/${group.inviteCode.toLowerCase()}`)
    expect(res.status).toBe(200)
  })

  it('unbekannter Code: 404', async () => {
    const guest = await Device.signedIn(ctx.app)
    const res = await guest.get('/api/invites/ACDEFGHJKM')
    expect(res.status).toBe(404)
  })

  it('„Ich bin neu hier“ legt ein Profil an; Namen sind je Gruppe eindeutig', async () => {
    const { group } = await foundGroup(ctx.app)
    await joinAsNew(ctx.app, group.inviteCode, 'Ben')
    const other = await Device.signedIn(ctx.app)
    const res = await other.post(`/api/invites/${group.inviteCode}/join`, {
      newMember: { name: 'ben' },
    })
    expect(res.status).toBe(409)
    expect((res.body as { code: string }).code).toBe('name_taken')
    const ok = await other.post(`/api/invites/${group.inviteCode}/join`, {
      newMember: { name: 'Ben K.' },
    })
    expect(ok.status).toBe(200)
  })

  it('Profil eines anderen Geräts: erst Rückfrage, dann Zugang', async () => {
    const { group } = await foundGroup(ctx.app)
    const second = await Device.signedIn(ctx.app)
    const ask = await second.post(`/api/invites/${group.inviteCode}/join`, {
      memberId: group.me.id,
    })
    expect(ask.status).toBe(409)
    expect((ask.body as { code: string }).code).toBe('profile_in_use')
    const ok = await second.post(`/api/invites/${group.inviteCode}/join`, {
      memberId: group.me.id,
      confirmInUse: true,
    })
    expect(ok.status).toBe(200)
    const detail = await second.get<GroupDetail>(`/api/groups/${group.id}`)
    expect(detail.body.me.name).toBe('Anna')
  })

  it('Profil ohne Gerät lässt sich ohne Rückfrage wählen', async () => {
    const { organizer, group } = await foundGroup(ctx.app)
    const kaethe = await organizer.post<Member>(`/api/groups/${group.id}/members`, {
      name: 'Oma Käthe',
    })
    expect(kaethe.body.hasDevice).toBe(false)
    const device = await Device.signedIn(ctx.app)
    const res = await device.post(`/api/invites/${group.inviteCode}/join`, {
      memberId: kaethe.body.id,
    })
    expect(res.status).toBe(200)
  })

  it('Profil wechseln: je Gruppe ein Profil pro Gerät', async () => {
    const f = await family(ctx.app)
    const res = await f.devices.ben.post(`/api/invites/${f.group.inviteCode}/join`, {
      memberId: f.ids.kaethe,
    })
    expect(res.status).toBe(200)
    const detail = await f.devices.ben.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(detail.body.me.id).toBe(f.ids.kaethe)
    const groups = await f.devices.ben.get<GroupSummary[]>('/api/groups')
    expect(groups.body).toHaveLength(1)
  })
})

describe('Personen', () => {
  it('Geburtstag nur mit Tag und Monat, 29.2. erlaubt, 31.4. nicht', async () => {
    const { organizer, group } = await foundGroup(ctx.app)
    const ok = await organizer.post(`/api/groups/${group.id}/members`, {
      name: 'Oma Käthe',
      birthDay: 29,
      birthMonth: 2,
    })
    expect(ok.status).toBe(201)
    const bad = await organizer.post(`/api/groups/${group.id}/members`, {
      name: 'Opa',
      birthDay: 31,
      birthMonth: 4,
    })
    expect(bad.status).toBe(400)
    const half = await organizer.post(`/api/groups/${group.id}/members`, {
      name: 'Tante',
      birthDay: 3,
    })
    expect(half.status).toBe(400)
  })

  it('beim eigenen Profil fehlt die Ideenanzahl ganz', async () => {
    const f = await family(ctx.app)
    const res = await f.devices.ben.get<GroupDetail>(`/api/groups/${f.group.id}`)
    const me = res.body.members.find((m) => m.isMe)
    const anna = res.body.members.find((m) => m.id === f.ids.anna)
    expect(me).toBeDefined()
    expect(Object.keys(me ?? {})).not.toContain('openIdeaCount')
    expect(anna?.openIdeaCount).toBe(0)
  })

  it('jedes Profil darf Namen ändern; Namen bleiben eindeutig', async () => {
    const f = await family(ctx.app)
    const ok = await f.devices.mila.patch<Member>(`/api/members/${f.ids.kaethe}`, {
      name: 'Oma Käthe K.',
    })
    expect(ok.status).toBe(200)
    expect(ok.body.name).toBe('Oma Käthe K.')
    const taken = await f.devices.mila.patch(`/api/members/${f.ids.kaethe}`, { name: 'Anna' })
    expect(taken.status).toBe(409)
  })

  it('nur der organizer entfernt Personen', async () => {
    const f = await family(ctx.app)
    const denied = await f.devices.ben.delete(`/api/members/${f.ids.mila}`)
    expect(denied.status).toBe(403)
    expect((denied.body as { code: string }).code).toBe('organizer_only')
    const self = await f.devices.anna.delete(`/api/members/${f.ids.anna}`)
    expect(self.status).toBe(409)
    const ok = await f.devices.anna.delete(`/api/members/${f.ids.mila}`)
    expect(ok.status).toBe(204)
    // Milas Geräte haben keinen Zugang mehr.
    const gone = await f.devices.mila.get(`/api/groups/${f.group.id}`)
    expect(gone.status).toBe(404)
  })

  it('beim Entfernen: Einträge für andere bleiben, nur für sie verschwinden, Kaufvermerke werden frei', async () => {
    const f = await family(ctx.app)
    const g = f.group.id
    const onlyMila = await addIdea(f.devices.ben, g, [f.ids.mila], 'Nur für Mila')
    const both = await addIdea(f.devices.ben, g, [f.ids.mila, f.ids.joerg], 'Für Mila und Jörg')
    const forJoerg = await addIdea(f.devices.ben, g, [f.ids.joerg], 'Von Ben für Jörg')
    const claimed = await f.devices.mila.put(`/api/ideas/${forJoerg.id}/claim`)
    expect(claimed.status).toBe(200)
    await f.devices.mila.post(`/api/ideas/${forJoerg.id}/comments`, { text: 'Gute Idee' })

    expect((await f.devices.anna.delete(`/api/members/${f.ids.mila}`)).status).toBe(204)

    expect((await f.devices.ben.get(`/api/ideas/${onlyMila.id}`)).status).toBe(404)
    const stillBoth = await f.devices.ben.get(`/api/ideas/${both.id}`)
    expect(stillBoth.status).toBe(200)
    const joerg = await f.devices.ben.get<{ claim: unknown }>(`/api/ideas/${forJoerg.id}`)
    expect(joerg.body.claim).toBeNull()
    const comments = await f.devices.ben.get<{ items: { member: { removed: boolean } }[] }>(
      `/api/ideas/${forJoerg.id}/comments`,
    )
    expect(comments.body.items[0]?.member.removed).toBe(true)
    // Der Name ist wieder frei.
    const again = await joinAsNew(ctx.app, f.group.inviteCode, 'Mila')
    expect(again.memberId).not.toBe(f.ids.mila)
  })

  it('/members/{id}/ideas für das eigene Profil: 404', async () => {
    const f = await family(ctx.app)
    const own = await f.devices.ben.get(`/api/members/${f.ids.ben}/ideas`)
    expect(own.status).toBe(404)
    const other = await f.devices.ben.get<MemberIdeas>(`/api/members/${f.ids.mila}/ideas`)
    expect(other.status).toBe(200)
  })
})

describe('Gruppe verwalten', () => {
  it('Name und Farbe darf jedes Profil ändern', async () => {
    const f = await family(ctx.app)
    const res = await f.devices.ben.patch<GroupDetail>(`/api/groups/${f.group.id}`, {
      color: 'honey',
      name: 'Kellers',
    })
    expect(res.status).toBe(200)
    expect(res.body.color).toBe('honey')
  })

  it('Code erneuern nur organizer; alter Code gilt nicht mehr', async () => {
    const f = await family(ctx.app)
    const old = f.group.inviteCode
    expect((await f.devices.ben.post(`/api/groups/${f.group.id}/invite-code`)).status).toBe(403)
    const res = await f.devices.anna.post<{ inviteCode: string }>(
      `/api/groups/${f.group.id}/invite-code`,
    )
    expect(res.status).toBe(200)
    expect(res.body.inviteCode).not.toBe(old)
    const guest = await Device.signedIn(ctx.app)
    expect((await guest.get(`/api/invites/${old}`)).status).toBe(404)
    expect((await guest.get(`/api/invites/${res.body.inviteCode}`)).status).toBe(200)
  })

  it('Gruppe löschen nur organizer', async () => {
    const f = await family(ctx.app)
    expect((await f.devices.ben.delete(`/api/groups/${f.group.id}`)).status).toBe(403)
    expect((await f.devices.anna.delete(`/api/groups/${f.group.id}`)).status).toBe(204)
    expect((await f.devices.ben.get(`/api/groups/${f.group.id}`)).status).toBe(404)
  })

  it('Gerät verlässt Gruppe, Profil bleibt', async () => {
    const f = await family(ctx.app)
    expect((await f.devices.ben.delete(`/api/groups/${f.group.id}/access`)).status).toBe(204)
    expect((await f.devices.ben.get(`/api/groups/${f.group.id}`)).status).toBe(404)
    const detail = await f.devices.anna.get<GroupDetail>(`/api/groups/${f.group.id}`)
    const ben = detail.body.members.find((m) => m.id === f.ids.ben)
    expect(ben?.hasDevice).toBe(false)
  })
})
