// Gruppen, Personen und Einladungen. Keine geheimen Tabellen: Zähler und
// Kaufvermerke kommen über visibility/.
import type {
  CreateGroupBody,
  CreateMemberBody,
  GroupDetail,
  GroupSummary,
  InviteInfo,
  JoinBody,
  Member,
  UpdateGroupBody,
  UpdateMemberBody,
} from '@psst/contract'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import { assertOrganizer, assertWritable, usableBy, type Viewer } from './access.ts'
import { lockUsers } from './accounts.ts'
import type { Db, Tx } from './db/client.ts'
import { groups, memberAccess, members } from './db/core.ts'
import { generateInviteCode } from './lib/invite-code.ts'
import { conflict, forbidden, notFound, ProblemError } from './lib/problem.ts'
import {
  createFirstRound,
  currentRound,
  joinOpenRound,
  nextOccasion,
  openIdeaCounts,
  releaseClaimsOf,
} from './visibility/index.ts'

type MemberRow = typeof members.$inferSelect

/** Postgres-Fehler „eindeutiger Schlüssel verletzt“, auch in Drizzle verpackt. */
function uniqueViolation(err: unknown): string | null {
  let e: unknown = err
  for (let i = 0; i < 3 && e; i++) {
    const pgErr = e as { code?: string; constraint?: string; cause?: unknown }
    if (pgErr.code === '23505') return pgErr.constraint ?? ''
    e = pgErr.cause
  }
  return null
}

async function withNameCheck<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (uniqueViolation(err) === 'members_name_unique') throw conflict('name_taken')
    throw err
  }
}

/** Neuer Einladungscode; bei der (unwahrscheinlichen) Kollision noch einmal. */
async function withFreshInviteCode<T>(fn: (code: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(generateInviteCode())
    } catch (err) {
      if (uniqueViolation(err) !== 'groups_invite_code_unique' || attempt >= 4) throw err
    }
  }
}

const iso = (d: Date) => d.toISOString()

// ---------- Lesen ----------

export async function listGroups(db: Tx, userId: string): Promise<GroupSummary[]> {
  const rows = await db
    .select({ group: groups, memberId: members.id, memberName: members.name })
    .from(memberAccess)
    .innerJoin(groups, eq(groups.id, memberAccess.groupId))
    .innerJoin(members, eq(members.id, memberAccess.memberId))
    .where(and(eq(memberAccess.userId, userId), isNull(members.removedAt), usableBy(userId)))
    .orderBy(asc(groups.name), asc(groups.id))
  return rows.map((r) => ({
    id: r.group.id,
    name: r.group.name,
    color: r.group.color,
    mode: r.group.mode,
    archivedAt: r.group.archivedAt ? iso(r.group.archivedAt) : null,
    me: { id: r.memberId, name: r.memberName },
  }))
}

/** Alle Personen der Gruppe in Anlage-Reihenfolge, entfernte eingeschlossen. */
async function allMembers(db: Tx, groupId: string): Promise<MemberRow[]> {
  return db
    .select()
    .from(members)
    .where(eq(members.groupId, groupId))
    .orderBy(asc(members.createdAt), asc(members.id))
}

async function membersWithDevice(db: Tx, groupId: string): Promise<Set<string>> {
  const rows = await db
    .select({ memberId: memberAccess.memberId })
    .from(memberAccess)
    .where(eq(memberAccess.groupId, groupId))
  return new Set(rows.map((r) => r.memberId))
}

function toMember(
  m: MemberRow,
  colorIndex: number,
  viewer: Viewer,
  devices: Set<string>,
  counts: Map<string, number>,
): Member {
  const isMe = m.id === viewer.memberId
  return {
    id: m.id,
    name: m.name,
    birthDay: m.birthDay,
    birthMonth: m.birthMonth,
    role: m.role,
    isMe,
    hasDevice: devices.has(m.id),
    isSecured: m.accountUserId !== null,
    // Beim eigenen Profil fehlt das Feld ganz (Kernregel).
    ...(isMe ? {} : { openIdeaCount: counts.get(m.id) ?? 0 }),
    colorIndex,
    createdAt: iso(m.createdAt),
  }
}

export async function getMember(db: Tx, viewer: Viewer, memberId: string): Promise<Member> {
  const all = await allMembers(db, viewer.groupId)
  const index = all.findIndex((m) => m.id === memberId)
  const m = all[index]
  if (!m || m.removedAt) throw notFound()
  const devices = await membersWithDevice(db, viewer.groupId)
  const counts = m.id === viewer.memberId ? new Map() : await openIdeaCounts(db, viewer)
  return toMember(m, index, viewer, devices, counts)
}

export async function getGroupDetail(db: Tx, viewer: Viewer, today: string): Promise<GroupDetail> {
  const [group] = await db.select().from(groups).where(eq(groups.id, viewer.groupId))
  if (!group) throw notFound()
  const all = await allMembers(db, viewer.groupId)
  const devices = await membersWithDevice(db, viewer.groupId)
  const counts = await openIdeaCounts(db, viewer)
  const list = all
    .map((m, index) => ({ m, index }))
    .filter(({ m }) => m.removedAt === null)
    .map(({ m, index }) => toMember(m, index, viewer, devices, counts))
  const me = list.find((m) => m.isMe)
  if (!me) throw notFound()
  return {
    id: group.id,
    name: group.name,
    color: group.color,
    mode: group.mode,
    inviteCode: group.inviteCode,
    archivedAt: group.archivedAt ? iso(group.archivedAt) : null,
    createdAt: iso(group.createdAt),
    me: { id: me.id, name: me.name, role: me.role },
    members: list,
    nextOccasion: await nextOccasion(db, viewer, today),
    round: await currentRound(db, viewer, today),
  }
}

// ---------- Gruppen ändern ----------

export async function createGroup(db: Db, userId: string, body: CreateGroupBody, today: string) {
  const mode = body.mode ?? 'friends'
  return withFreshInviteCode((inviteCode) =>
    db.transaction(async (tx) => {
      const [group] = await tx
        .insert(groups)
        .values({ name: body.name, color: body.color, mode, inviteCode })
        .returning()
      if (!group) throw new Error('Gruppe nicht angelegt')
      const [member] = await tx
        .insert(members)
        .values({ groupId: group.id, name: body.myName, role: 'organizer' })
        .returning()
      if (!member) throw new Error('Person nicht angelegt')
      await tx.insert(memberAccess).values({ userId, groupId: group.id, memberId: member.id })
      // Eine Wichtelgruppe beginnt mit genau einer Runde und deren Termin.
      if (mode === 'secret_santa' && body.round) {
        await createFirstRound(tx, group.id, member.id, body.round, today)
      }
      return group.id
    }),
  )
}

/**
 * Name, Farbe, „Weiter sammeln“ (wird zur Freundesgruppe) und „Archivieren“.
 * Eine archivierte Gruppe lässt sich nur wieder aufnehmen, sonst nichts ändern.
 */
export async function updateGroup(db: Db, viewer: Viewer, body: UpdateGroupBody) {
  const reopening = body.archived === false || body.mode === 'friends'
  const otherChanges = body.name !== undefined || body.color !== undefined || body.archived === true
  if (otherChanges || !reopening) assertWritable(viewer)
  const set = {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.color !== undefined ? { color: body.color } : {}),
    ...(body.mode !== undefined ? { mode: body.mode } : {}),
    // „Weiter sammeln“ nimmt eine archivierte Gruppe wieder auf.
    ...(body.archived !== undefined || body.mode === 'friends'
      ? { archivedAt: body.archived === true ? sql`coalesce(${groups.archivedAt}, now())` : null }
      : {}),
  }
  if (Object.keys(set).length === 0) return
  await db.update(groups).set(set).where(eq(groups.id, viewer.groupId))
}

export async function deleteGroup(db: Db, viewer: Viewer) {
  assertOrganizer(viewer)
  await db.delete(groups).where(eq(groups.id, viewer.groupId))
}

export async function renewInviteCode(db: Db, viewer: Viewer): Promise<string> {
  assertOrganizer(viewer)
  return withFreshInviteCode(async (inviteCode) => {
    await db.update(groups).set({ inviteCode }).where(eq(groups.id, viewer.groupId))
    return inviteCode
  })
}

/** Das Gerät verlässt die Gruppe. Das Profil bleibt. */
export async function leaveGroup(db: Db, viewer: Viewer) {
  await db
    .delete(memberAccess)
    .where(and(eq(memberAccess.userId, viewer.userId), eq(memberAccess.groupId, viewer.groupId)))
}

// ---------- Personen ----------

export async function createMember(db: Db, viewer: Viewer, body: CreateMemberBody, today: string) {
  assertWritable(viewer)
  const m = await db.transaction(async (tx) => {
    const [created] = await withNameCheck(() =>
      tx
        .insert(members)
        .values({
          groupId: viewer.groupId,
          name: body.name,
          birthDay: body.birthDay ?? null,
          birthMonth: body.birthMonth ?? null,
        })
        .returning(),
    )
    if (!created) throw new Error('Person nicht angelegt')
    await joinOpenRound(tx, viewer.groupId, created.id, today)
    return created
  })
  return getMember(db, viewer, m.id)
}

export async function updateMember(
  db: Db,
  viewer: Viewer,
  memberId: string,
  body: UpdateMemberBody,
) {
  assertWritable(viewer)
  const birthdayGiven = body.birthDay !== undefined || body.birthMonth !== undefined
  const set = {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(birthdayGiven
      ? { birthDay: body.birthDay ?? null, birthMonth: body.birthMonth ?? null }
      : {}),
  }
  if (Object.keys(set).length > 0) {
    await withNameCheck(() =>
      db
        .update(members)
        .set(set)
        .where(
          and(
            eq(members.id, memberId),
            eq(members.groupId, viewer.groupId),
            isNull(members.removedAt),
          ),
        ),
    )
  }
  return getMember(db, viewer, memberId)
}

/**
 * Entfernen (nur organizer): Einträge für andere bleiben, Einträge nur für
 * diese Person verschwinden, ihre Kaufvermerke werden frei, Zugänge erlöschen.
 */
export async function removeMember(db: Db, viewer: Viewer, memberId: string) {
  assertOrganizer(viewer)
  await db.transaction(async (tx) => {
    const [m] = await tx
      .select()
      .from(members)
      .where(
        and(
          eq(members.id, memberId),
          eq(members.groupId, viewer.groupId),
          isNull(members.removedAt),
        ),
      )
      .for('update')
    if (!m) throw notFound()
    if (m.role === 'organizer') throw conflict('cannot_remove_organizer')
    await tx
      .update(members)
      .set({ removedAt: new Date(), accountUserId: null })
      .where(eq(members.id, m.id))
    await tx.delete(memberAccess).where(eq(memberAccess.memberId, m.id))
    await releaseClaimsOf(tx, m.id)
  })
}

// ---------- Einladungen ----------

async function groupByCode(db: Tx, code: string) {
  const [group] = await db.select().from(groups).where(eq(groups.inviteCode, code))
  if (!group) throw notFound()
  return group
}

export async function getInvite(db: Tx, userId: string, code: string): Promise<InviteInfo> {
  const group = await groupByCode(db, code)
  const all = await allMembers(db, group.id)
  const access = await db
    .select({ userId: memberAccess.userId, memberId: memberAccess.memberId })
    .from(memberAccess)
    .where(eq(memberAccess.groupId, group.id))
  const lockedIds = new Set(
    all.filter((m) => m.accountUserId && m.accountUserId !== userId).map((m) => m.id),
  )
  const mine = access.find((a) => a.userId === userId && !lockedIds.has(a.memberId))
  const usedByOthers = new Set(access.filter((a) => a.userId !== userId).map((a) => a.memberId))
  return {
    groupId: group.id,
    name: group.name,
    color: group.color,
    mode: group.mode,
    members: all
      .map((m, index) => ({ m, index }))
      .filter(({ m }) => m.removedAt === null)
      .map(({ m, index }) => ({
        id: m.id,
        name: m.name,
        inUse: usedByOthers.has(m.id),
        isLocked: lockedIds.has(m.id),
        colorIndex: index,
      })),
    myMemberId: mine?.memberId ?? null,
  }
}

/** Profil wählen oder neu anlegen. Auch für „Profil wechseln“. */
export async function joinGroup(
  db: Db,
  userId: string,
  code: string,
  body: JoinBody,
  today: string,
) {
  return db.transaction(async (tx) => {
    const group = await groupByCode(tx, code)
    await lockUsers(tx, [userId])
    let memberId: string
    if (body.memberId) {
      const [m] = await tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, body.memberId),
            eq(members.groupId, group.id),
            isNull(members.removedAt),
          ),
        )
        // Nicht neben „Profil sichern“ her beitreten (accounts.ts).
        .for('no key update')
      if (!m) throw notFound()
      // Gesicherte Profile nur mit dem zugehörigen Konto.
      if (m.accountUserId && m.accountUserId !== userId) throw forbidden('profile_secured')
      if (!body.confirmInUse) {
        const [other] = await tx
          .select({ userId: memberAccess.userId })
          .from(memberAccess)
          .where(and(eq(memberAccess.memberId, m.id), ne(memberAccess.userId, userId)))
          .limit(1)
        if (other) throw conflict('profile_in_use')
      }
      memberId = m.id
    } else if (body.newMember) {
      if (group.archivedAt) throw forbidden('group_archived')
      const newMember = body.newMember
      const [m] = await withNameCheck(() =>
        tx
          .insert(members)
          .values({
            groupId: group.id,
            name: newMember.name,
            birthDay: newMember.birthDay ?? null,
            birthMonth: newMember.birthMonth ?? null,
          })
          .returning(),
      )
      if (!m) throw new Error('Person nicht angelegt')
      memberId = m.id
      await joinOpenRound(tx, group.id, m.id, today)
    } else {
      throw new ProblemError(400, 'bad_request')
    }
    await tx
      .insert(memberAccess)
      .values({ userId, groupId: group.id, memberId })
      .onConflictDoUpdate({
        target: [memberAccess.userId, memberAccess.groupId],
        set: { memberId, lastUsedAt: new Date() },
      })
    return { groupId: group.id, memberId }
  })
}
