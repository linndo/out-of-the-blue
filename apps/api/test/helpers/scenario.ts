// Bausteine für Testszenarien: Gruppe gründen, beitreten, Einträge anlegen.
import type { GroupDetail, Idea, JoinResult, Member } from '@psst/contract'
import { expect } from 'vitest'
import type { createTestContext, TestApp } from './app.ts'
import { Device } from './device.ts'

type TestContext = Pick<ReturnType<typeof createTestContext>, 'app' | 'mails'>

/** Lässt sich einen Code schicken und liest ihn aus der E-Mail. */
export async function requestCode(ctx: TestContext, device: Device, email: string) {
  const res = await device.post('/api/account/code', { email })
  expect(res.status, res.text).toBe(204)
  const mail = ctx.mails.at(-1)
  expect(mail?.to).toBe(email)
  return mail?.text.match(/\b\d{6}\b/)?.[0] as string
}

/** Meldet ein Gerät mit E-Mail-Code an. */
export async function signInWithEmail(ctx: TestContext, device: Device, email: string) {
  const code = await requestCode(ctx, device, email)
  const res = await device.post('/api/account/sign-in', { email, code })
  expect(res.status, res.text).toBe(200)
}

export async function foundGroup(
  app: TestApp,
  opts: { name?: string; color?: string; myName?: string } = {},
) {
  const organizer = await Device.signedIn(app)
  const res = await organizer.post<GroupDetail>('/api/groups', {
    name: opts.name ?? 'Familie Keller',
    color: opts.color ?? 'raspberry',
    myName: opts.myName ?? 'Anna',
  })
  expect(res.status, res.text).toBe(201)
  return { organizer, group: res.body }
}

export async function joinAsNew(app: TestApp, code: string, name: string) {
  const device = await Device.signedIn(app)
  const res = await device.post<JoinResult>(`/api/invites/${code}/join`, {
    newMember: { name },
  })
  expect(res.status, res.text).toBe(200)
  return { device, memberId: res.body.memberId }
}

export async function joinAsExisting(app: TestApp, code: string, memberId: string) {
  const device = await Device.signedIn(app)
  const res = await device.post<JoinResult>(`/api/invites/${code}/join`, {
    memberId,
    confirmInUse: true,
  })
  expect(res.status, res.text).toBe(200)
  return device
}

export type Family = {
  group: GroupDetail
  devices: { anna: Device; ben: Device; joerg: Device; mila: Device }
  ids: { anna: string; ben: string; joerg: string; mila: string; kaethe: string }
}

/** Familie Keller: Anna (organizer), Ben, Jörg, Mila mit Gerät, Oma Käthe ohne. */
export async function family(app: TestApp): Promise<Family> {
  const { organizer: anna, group } = await foundGroup(app)
  const code = group.inviteCode
  const ben = await joinAsNew(app, code, 'Ben')
  const joerg = await joinAsNew(app, code, 'Jörg')
  const mila = await joinAsNew(app, code, 'Mila')
  const kaethe = await anna.post<Member>(`/api/groups/${group.id}/members`, {
    name: 'Oma Käthe',
    birthDay: 29,
    birthMonth: 2,
  })
  expect(kaethe.status, kaethe.text).toBe(201)
  return {
    group,
    devices: { anna, ben: ben.device, joerg: joerg.device, mila: mila.device },
    ids: {
      anna: group.me.id,
      ben: ben.memberId,
      joerg: joerg.memberId,
      mila: mila.memberId,
      kaethe: kaethe.body.id,
    },
  }
}

export async function addIdea(
  device: Device,
  groupId: string,
  recipientIds: string[],
  title: string,
  extra: Record<string, unknown> = {},
): Promise<Idea> {
  const res = await device.post<Idea>(`/api/groups/${groupId}/ideas`, {
    kind: 'idea',
    title,
    recipientIds,
    ...extra,
  })
  expect(res.status, res.text).toBe(201)
  return res.body
}

export type SantaGroup = {
  group: GroupDetail
  roundId: string
  /** In Beitrittsreihenfolge; [0] hat gegründet. */
  devices: Device[]
  ids: string[]
  names: string[]
}

export const ROUND = { title: 'Wichteln im Chor', date: '2026-12-18', budgetCents: 2000 }

/** Wichtelgruppe: die erste Person gründet, die anderen treten bei und machen mit. */
export async function santaGroup(
  app: TestApp,
  names: string[] = ['Anna', 'Ben', 'Carla', 'Dana', 'Emil'],
  round: { title: string; date: string; budgetCents?: number } = ROUND,
): Promise<SantaGroup> {
  const organizer = await Device.signedIn(app)
  const res = await organizer.post<GroupDetail>('/api/groups', {
    name: 'Chor',
    color: 'fir',
    myName: names[0],
    mode: 'secret_santa',
    round,
  })
  expect(res.status, res.text).toBe(201)
  const devices = [organizer]
  const ids = [res.body.me.id]
  for (const name of names.slice(1)) {
    const joined = await joinAsNew(app, res.body.inviteCode, name)
    devices.push(joined.device)
    ids.push(joined.memberId)
  }
  return { group: res.body, roundId: res.body.round?.occasionId as string, devices, ids, names }
}
