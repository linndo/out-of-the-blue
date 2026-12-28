// Etappe 4: E-Mail-Code, Profil sichern, mehrere Geräte, Freigabe, Konto löschen.
import type { Account, GroupDetail, GroupSummary, InviteInfo, Member } from '@psst/contract'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeAccess } from '../src/accounts.ts'
import { user, verification } from '../src/db/auth-schema.ts'
import { memberAccess, members } from '../src/db/core.ts'
import { createTestContext, resetDb } from './helpers/app.ts'
import { Device } from './helpers/device.ts'
import {
  addIdea,
  type Family,
  family,
  foundGroup,
  joinAsExisting,
  requestCode,
  signInWithEmail,
} from './helpers/scenario.ts'
import { operations, snapshot } from './helpers/snapshot.ts'

const ctx = createTestContext()
const limited = createTestContext({ rateLimits: true })
beforeEach(async () => {
  await resetDb(ctx.db)
  ctx.mails.length = 0
  ctx.mailState.error = null
})
afterAll(async () => {
  await ctx.pool.end()
  await limited.pool.end()
})

const EMAIL = 'ben@example.com'
type Problem = { code: string }

const newDevice = () => Device.signedIn(ctx.app)
const signIn = (device: Device, email = EMAIL) => signInWithEmail(ctx, device, email)
const secure = (device: Device, memberId: string) =>
  device.post<Member>(`/api/members/${memberId}/secure`)
const release = (device: Device, memberId: string) =>
  device.post<Member>(`/api/members/${memberId}/release`)
const groupsOf = async (device: Device) => (await device.get<GroupSummary[]>('/api/groups')).body
const emailOf = async (device: Device) => (await device.get<Account>('/api/account')).body.email
const join = (device: Device, f: Family, memberId: string) =>
  device.post<Problem>(`/api/invites/${f.group.inviteCode}/join`, { memberId, confirmInUse: true })

/** Familie Keller; Ben ist angemeldet und hat sein Profil gesichert. */
async function securedFamily() {
  const f = await family(ctx.app)
  await signIn(f.devices.ben)
  const res = await secure(f.devices.ben, f.ids.ben)
  expect(res.status, res.text).toBe(200)
  return f
}

const wrongCode = (code: string) => (code === '111111' ? '222222' : '111111')

describe('Anmelden mit Code', () => {
  it('der Gast wird zum Konto und behält seine Gruppen', async () => {
    const f = await family(ctx.app)
    expect(await emailOf(f.devices.ben)).toBeNull()
    await signIn(f.devices.ben)
    expect(await emailOf(f.devices.ben)).toBe(EMAIL)
    expect(await groupsOf(f.devices.ben)).toMatchObject([
      { id: f.group.id, me: { id: f.ids.ben, name: 'Ben' } },
    ])
  })

  it('die E-Mail nennt den Code, und Großschreibung der Adresse ist egal', async () => {
    const device = await newDevice()
    const res = await device.post('/api/account/code', { email: '  Ben@Example.com ' })
    expect(res.status).toBe(204)
    const mail = ctx.mails[0]
    expect(mail?.to).toBe(EMAIL)
    const code = mail?.text.match(/\b\d{6}\b/)?.[0] as string
    expect(mail?.subject).toContain(code)
    const signedIn = await device.post('/api/account/sign-in', { email: 'BEN@example.com', code })
    expect(signedIn.status, signedIn.text).toBe(200)
  })

  it('antwortet gleich, ob es das Konto schon gibt oder nicht', async () => {
    await signIn(await newDevice())
    const device = await newDevice()
    const known = await device.post('/api/account/code', { email: EMAIL })
    const unknown = await device.post('/api/account/code', { email: 'neu@example.com' })
    expect([known.status, known.text]).toEqual([unknown.status, unknown.text])
  })

  it('falscher Code: Fehler, nach drei Versuchen gilt auch der richtige nicht mehr', async () => {
    const device = await newDevice()
    const code = await requestCode(ctx, device, EMAIL)
    for (let i = 0; i < 3; i++) {
      const res = await device.post<Problem>('/api/account/sign-in', {
        email: EMAIL,
        code: wrongCode(code),
      })
      expect([res.status, res.body.code]).toEqual([422, 'code_invalid'])
    }
    const late = await device.post<Problem>('/api/account/sign-in', { email: EMAIL, code })
    expect([late.status, late.body.code]).toEqual([422, 'code_expired'])
    expect(await emailOf(device)).toBeNull()
  })

  it('ein Code gilt nur einmal, nur zehn Minuten und nur für seine Adresse', async () => {
    const first = await newDevice()
    const code = await requestCode(ctx, first, EMAIL)
    const other = await newDevice()
    const stolen = await other.post('/api/account/sign-in', { email: 'x@example.com', code })
    expect(stolen.status).toBe(422)
    expect((await first.post('/api/account/sign-in', { email: EMAIL, code })).status).toBe(200)
    expect((await other.post('/api/account/sign-in', { email: EMAIL, code })).status).toBe(422)

    const late = await requestCode(ctx, other, EMAIL)
    const [row] = await ctx.db.select().from(verification)
    const minutes = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 60_000
    expect(minutes).toBeGreaterThan(9)
    expect(minutes).toBeLessThanOrEqual(10)
    await ctx.db.update(verification).set({ expiresAt: new Date(Date.now() - 1000) })
    const res = await other.post<Problem>('/api/account/sign-in', { email: EMAIL, code: late })
    expect([res.status, res.body.code]).toEqual([422, 'code_expired'])
  })

  it('der Code liegt nur verschlüsselt in der Datenbank', async () => {
    const code = await requestCode(ctx, await newDevice(), EMAIL)
    const rows = await ctx.db.select().from(verification)
    expect(rows).toHaveLength(1)
    expect(JSON.stringify(rows)).not.toContain(code)
  })

  it('ungültige Eingaben und schon angemeldet', async () => {
    const device = await newDevice()
    expect((await device.post('/api/account/code', { email: 'ben' })).status).toBe(400)
    expect(
      (await device.post('/api/account/sign-in', { email: EMAIL, code: '12345' })).status,
    ).toBe(400)
    await signIn(device)
    const code = await device.post<Problem>('/api/account/code', { email: 'x@example.com' })
    expect([code.status, code.body.code]).toEqual([409, 'already_signed_in'])
    const again = await device.post<Problem>('/api/account/sign-in', {
      email: 'x@example.com',
      code: '123456',
    })
    expect(again.status).toBe(409)
  })

  it('scheitert der Versand, kommt 503, und weder Adresse noch Code landen im Protokoll', async () => {
    const lines: string[] = []
    const spies = (['log', 'warn', 'error', 'info'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args) => {
        lines.push(args.map(String).join(' '))
      }),
    )
    ctx.mailState.error = new Error(`550 ${EMAIL} rejected`)
    const res = await (await newDevice()).post<Problem>('/api/account/code', { email: EMAIL })
    for (const spy of spies) spy.mockRestore()
    expect([res.status, res.body.code]).toEqual([503, 'mail_unavailable'])
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.join('\n')).not.toContain(EMAIL)
  })

  it('begrenzt Codes je Adresse, auch über mehrere Anschlüsse', async () => {
    const device = await Device.signedIn(limited.app)
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) {
      const res = await device.request(
        'POST',
        '/api/account/code',
        { email: EMAIL },
        { 'x-forwarded-for': `10.0.0.${i}` },
      )
      statuses.push(res.status)
    }
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429])
  })

  it('begrenzt Codes und Anmeldeversuche je Anschluss', async () => {
    const device = await Device.signedIn(limited.app)
    const from = { 'x-forwarded-for': '10.1.0.1' }
    let last = 0
    for (let i = 0; i < 11; i++) {
      const body = { email: `p${i}@example.com` }
      last = (await device.request('POST', '/api/account/code', body, from)).status
    }
    expect(last).toBe(429)
    for (let i = 0; i < 21; i++) {
      const body = { email: `p${i}@example.com`, code: '123456' }
      last = (await device.request('POST', '/api/account/sign-in', body, from)).status
    }
    expect(last).toBe(429)
  })

  it('die übrigen Endpunkte von Better Auth sind nicht erreichbar', async () => {
    const device = await newDevice()
    const missing = await device.get('/api/gibt-es-nicht')
    for (const path of [
      'email-otp/send-verification-otp',
      'sign-in/email-otp',
      'email-otp/request-password-reset',
      'email-otp/change-email',
      'update-user',
      'delete-user',
      'delete-anonymous-user',
      'sign-out',
    ]) {
      const res = await device.post(`/api/auth/${path}`, { email: EMAIL, type: 'sign-in' })
      expect([path, res.status, res.text]).toEqual([path, 404, missing.text])
    }
    expect((await device.get('/api/auth/list-sessions')).status).toBe(404)
    expect(ctx.mails).toHaveLength(0)
  })
})

describe('Abnahme 1: Profil sichern', () => {
  it('ein gesichertes Profil ist ohne Anmeldung nicht wählbar', async () => {
    const f = await securedFamily()
    const guest = await newDevice()
    const invite = await guest.get<InviteInfo>(`/api/invites/${f.group.inviteCode}`)
    expect(invite.body.members.map((m) => [m.name, m.isLocked])).toEqual([
      ['Anna', false],
      ['Ben', true],
      ['Jörg', false],
      ['Mila', false],
      ['Oma Käthe', false],
    ])
    expect(invite.text).not.toContain(EMAIL)
    const res = await join(guest, f, f.ids.ben)
    expect([res.status, res.body.code]).toEqual([403, 'profile_secured'])
    expect(await groupsOf(guest)).toEqual([])

    // Auch ein anderes Konto kommt nicht hinein, das eigene schon.
    await signIn(guest, 'fremd@example.com')
    expect((await join(guest, f, f.ids.ben)).status).toBe(403)
    const own = await newDevice()
    await signIn(own)
    expect((await join(own, f, f.ids.ben)).status).toBe(200)
  })

  it('bisherige Gast-Zugänge enden sofort: überall dieselbe Antwort wie für Fremde', async () => {
    const f = await family(ctx.app)
    const oldPhone = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.ben)
    const idea = await addIdea(f.devices.anna, f.group.id, [f.ids.joerg], 'Socken')
    expect((await oldPhone.get(`/api/ideas/${idea.id}`)).status).toBe(200)

    await signIn(f.devices.ben)
    expect((await secure(f.devices.ben, f.ids.ben)).status).toBe(200)

    const candidates = {
      groups: [f.group.id],
      members: Object.values(f.ids),
      ideas: [idea.id],
      comments: [crypto.randomUUID()],
      images: [crypto.randomUUID()],
      occasions: [crypto.randomUUID()],
      invites: [f.group.inviteCode],
    }
    const ops = await operations(oldPhone)
    const stranger = await newDevice()
    expect([...(await snapshot(oldPhone, ops, candidates))]).toEqual([
      ...(await snapshot(stranger, ops, candidates)),
    ])
    expect((await oldPhone.get(`/api/groups/${f.group.id}`)).status).toBe(404)
    expect((await oldPhone.patch(`/api/ideas/${idea.id}`, { version: 1, title: 'X' })).status).toBe(
      404,
    )
    expect((await f.devices.ben.get(`/api/ideas/${idea.id}`)).status).toBe(200)
  })

  it('selbst ein übrig gebliebener Zugang gilt bei einem gesicherten Profil nicht', async () => {
    const f = await securedFamily()
    const guest = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.mila)
    const [row] = await ctx.db
      .select()
      .from(memberAccess)
      .where(eq(memberAccess.memberId, f.ids.mila))
      .orderBy(sql`last_used_at desc`)
      .limit(1)
    await ctx.db
      .update(memberAccess)
      .set({ memberId: f.ids.ben })
      .where(eq(memberAccess.userId, row?.userId as string))
    expect((await guest.get(`/api/groups/${f.group.id}`)).status).toBe(404)
    expect(await groupsOf(guest)).toEqual([])
    const invite = await guest.get<InviteInfo>(`/api/invites/${f.group.inviteCode}`)
    expect(invite.body.myMemberId).toBeNull()
  })

  it('nur mit Konto und nur das eigene Profil', async () => {
    const f = await family(ctx.app)
    const guest = await secure(f.devices.ben, f.ids.ben)
    expect([guest.status, (guest.body as unknown as Problem).code]).toEqual([
      403,
      'account_required',
    ])
    await signIn(f.devices.ben)
    expect((await secure(f.devices.ben, f.ids.mila)).status).toBe(403)
    expect((await secure(await newDevice(), f.ids.ben)).status).toBe(404)
    const mine = await secure(f.devices.ben, f.ids.ben)
    expect(mine.body).toMatchObject({ isSecured: true, isMe: true })
    expect(mine.body).not.toHaveProperty('openIdeaCount')
  })

  it('je Gruppe eines: Ein anderes Profil zu sichern gibt das alte frei', async () => {
    const f = await securedFamily()
    expect((await join(f.devices.ben, f, f.ids.kaethe)).status).toBe(200)
    expect((await secure(f.devices.ben, f.ids.kaethe)).status).toBe(200)
    const group = await f.devices.anna.get<GroupDetail>(`/api/groups/${f.group.id}`)
    expect(group.body.members.filter((m) => m.isSecured).map((m) => m.name)).toEqual(['Oma Käthe'])
  })

  it('Sichern und Beitreten zur selben Zeit: Am Ende hat nur das Konto Zugang', async () => {
    const f = await family(ctx.app)
    await signIn(f.devices.ben)
    const guests = await Promise.all(Array.from({ length: 6 }, newDevice))
    const [secured, ...joined] = await Promise.all([
      secure(f.devices.ben, f.ids.ben),
      ...guests.map((g) => join(g, f, f.ids.ben)),
    ])
    expect(secured?.status).toBe(200)
    for (const res of joined) expect([200, 403]).toContain(res.status)
    const rows = await ctx.db
      .select()
      .from(memberAccess)
      .where(eq(memberAccess.memberId, f.ids.ben))
    expect(rows).toHaveLength(1)
  })

  it('zwei Konten sichern dasselbe Profil: Nur eines gewinnt', async () => {
    const f = await family(ctx.app)
    const second = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.ben)
    await signIn(f.devices.ben)
    await signIn(second, 'zwei@example.com')
    const results = await Promise.all([secure(f.devices.ben, f.ids.ben), secure(second, f.ids.ben)])
    expect(results.map((r) => r.status).sort()).toEqual([200, 404])
  })
})

describe('Abnahme 2: zweites Gerät', () => {
  it('nach der Anmeldung sind alle eigenen Gruppen da', async () => {
    const f = await securedFamily()
    const friends = await foundGroup(ctx.app, { name: 'Freunde', color: 'lagoon', myName: 'Lea' })
    await f.devices.ben.post(`/api/invites/${friends.group.inviteCode}/join`, {
      newMember: { name: 'Benni' },
    })
    const tablet = await newDevice()
    expect(await groupsOf(tablet)).toEqual([])
    await signIn(tablet)
    expect(await groupsOf(tablet)).toEqual(await groupsOf(f.devices.ben))
    expect((await groupsOf(tablet)).map((g) => [g.name, g.me.name])).toEqual([
      ['Familie Keller', 'Ben'],
      ['Freunde', 'Benni'],
    ])
    // Beide Geräte bleiben angemeldet.
    expect((await f.devices.ben.get(`/api/groups/${f.group.id}`)).status).toBe(200)
  })

  it('Zugänge des Gasts kommen dazu; ein vorhandenes Profil des Kontos hat Vorrang', async () => {
    const f = await securedFamily()
    const friends = await foundGroup(ctx.app, { name: 'Freunde', color: 'lagoon', myName: 'Lea' })
    const tablet = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.mila)
    await tablet.post(`/api/invites/${friends.group.inviteCode}/join`, {
      newMember: { name: 'Benni' },
    })
    await signIn(tablet)
    expect((await groupsOf(tablet)).map((g) => g.me.name)).toEqual(['Ben', 'Benni'])
    // Das erste Gerät sieht die neue Gruppe auch.
    expect((await groupsOf(f.devices.ben)).map((g) => g.name)).toEqual([
      'Familie Keller',
      'Freunde',
    ])
    // Der Gast ist weg: ein Konto, Anna, Jörg, Mila und Lea.
    const users = await ctx.db.select().from(user)
    expect(users.filter((u) => !u.isAnonymous)).toHaveLength(1)
    expect(users.filter((u) => u.isAnonymous)).toHaveLength(4)
  })

  it('hat das Konto die Gruppe verlassen, gilt sein gesichertes Profil vor dem des Gasts', async () => {
    const f = await securedFamily()
    expect((await f.devices.ben.delete(`/api/groups/${f.group.id}/access`)).status).toBeLessThan(
      500,
    )
    await ctx.db.delete(memberAccess).where(eq(memberAccess.memberId, f.ids.ben))
    const tablet = await joinAsExisting(ctx.app, f.group.inviteCode, f.ids.mila)
    await signIn(tablet)
    expect((await groupsOf(tablet)).map((g) => g.me.name)).toEqual(['Ben'])
  })

  it('das Umhängen verliert keinen Zugang, auch wenn zwei Gäste zugleich kommen', async () => {
    const f = await family(ctx.app)
    await signIn(f.devices.ben)
    const [account] = await ctx.db.select().from(user).where(eq(user.email, EMAIL))
    const guestOf = async (memberId: string) => {
      const [row] = await ctx.db
        .select()
        .from(memberAccess)
        .where(eq(memberAccess.memberId, memberId))
      return row?.userId as string
    }
    const guests = [await guestOf(f.ids.joerg), await guestOf(f.ids.mila)]
    await ctx.db.delete(memberAccess).where(eq(memberAccess.memberId, f.ids.ben))
    await Promise.all(guests.map((g) => mergeAccess(ctx.db, g, account?.id as string)))
    const rows = await ctx.db
      .select()
      .from(memberAccess)
      .where(eq(memberAccess.userId, account?.id as string))
    expect(rows).toHaveLength(1)
  })

  it('Abmelden betrifft nur dieses Gerät; ein Gast kann sich nicht abmelden', async () => {
    const f = await securedFamily()
    const tablet = await newDevice()
    await signIn(tablet)
    expect((await tablet.delete('/api/account/session')).status).toBe(204)
    expect((await tablet.get('/api/groups')).status).toBe(401)
    expect((await f.devices.ben.get('/api/groups')).status).toBe(200)
    const guest = await f.devices.anna.delete<Problem>('/api/account/session')
    expect([guest.status, guest.body.code]).toEqual([403, 'account_required'])
    expect((await f.devices.anna.get('/api/groups')).status).toBe(200)
  })
})

describe('Abnahme 3: Konto löschen', () => {
  it('entfernt die E-Mail-Adresse überall und gibt die Profile frei', async () => {
    const f = await securedFamily()
    const idea = await addIdea(f.devices.ben, f.group.id, [f.ids.joerg], 'Von Ben')
    const tablet = await newDevice()
    await signIn(tablet)
    // Ein offener Code enthält die Adresse auch.
    await requestCode(ctx, await newDevice(), EMAIL)

    expect((await f.devices.ben.delete('/api/account')).status).toBe(204)

    const dump = await ctx.db.execute(sql`
      select to_jsonb(u)::text as t from "user" u
      union all select to_jsonb(s)::text from "session" s
      union all select to_jsonb(a)::text from "account" a
      union all select to_jsonb(v)::text from "verification" v
      union all select to_jsonb(m)::text from members m`)
    expect(JSON.stringify(dump.rows)).not.toContain(EMAIL)
    const secured = await ctx.db.select().from(members).where(sql`account_user_id is not null`)
    expect(secured).toEqual([])

    // Dieses Gerät macht als Gast weiter, das andere ist abgemeldet.
    expect(await emailOf(f.devices.ben)).toBeNull()
    expect((await groupsOf(f.devices.ben)).map((g) => g.me.name)).toEqual(['Ben'])
    expect((await tablet.get('/api/groups')).status).toBe(401)

    // Das Profil ist wieder frei wählbar, Einträge bleiben.
    const guest = await newDevice()
    expect((await join(guest, f, f.ids.ben)).status).toBe(200)
    expect((await guest.get(`/api/ideas/${idea.id}`)).status).toBe(200)
  })

  it('danach lässt sich mit derselben Adresse neu anfangen', async () => {
    const f = await securedFamily()
    await f.devices.ben.delete('/api/account')
    const other = await newDevice()
    await signIn(other)
    expect(await groupsOf(other)).toEqual([])
    // Und das Gerät, das gelöscht hat, kann sich wieder anmelden.
    await signIn(f.devices.ben)
    expect((await groupsOf(f.devices.ben)).map((g) => g.me.name)).toEqual(['Ben'])
  })

  it('ein Gast hat kein Konto zu löschen', async () => {
    const f = await family(ctx.app)
    const res = await f.devices.ben.delete<Problem>('/api/account')
    expect([res.status, res.body.code]).toEqual([403, 'account_required'])
    expect((await f.devices.ben.get(`/api/groups/${f.group.id}`)).status).toBe(200)
  })
})

describe('Freigabe', () => {
  it('nur wer die Gruppe gegründet hat, darf freigeben', async () => {
    const f = await securedFamily()
    for (const device of [f.devices.mila, f.devices.ben]) {
      const res = await release(device, f.ids.ben)
      expect([res.status, (res.body as unknown as Problem).code]).toEqual([403, 'organizer_only'])
    }
    expect((await release(await newDevice(), f.ids.ben)).status).toBe(404)
    const res = await release(f.devices.anna, f.ids.ben)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ id: f.ids.ben, isSecured: false })
    expect((await join(await newDevice(), f, f.ids.ben)).status).toBe(200)
    // Das Konto selbst verliert dadurch nichts.
    expect((await f.devices.ben.get(`/api/groups/${f.group.id}`)).status).toBe(200)
  })

  it('beim Entfernen einer Person löst sich auch das Konto', async () => {
    const f = await securedFamily()
    expect((await f.devices.anna.delete(`/api/members/${f.ids.ben}`)).status).toBe(204)
    const [ben] = await ctx.db.select().from(members).where(eq(members.id, f.ids.ben))
    expect(ben?.accountUserId).toBeNull()
    expect(await groupsOf(f.devices.ben)).toEqual([])
  })
})
