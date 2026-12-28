// Konto und gesicherte Profile. Keine geheimen Tabellen.
//
// Sperrreihenfolge überall: erst Nutzer, dann Person. „no key update“ genügt:
// Es schließt sich gegenseitig aus, blockiert aber keine Fremdschlüsselprüfung.
import { and, eq, inArray, isNotNull, lt, ne, notInArray, sql } from 'drizzle-orm'
import { assertOrganizer, type Viewer } from './access.ts'
import { account, session, user, verification } from './db/auth-schema.ts'
import type { Db, Tx } from './db/client.ts'
import { memberAccess, members } from './db/core.ts'
import { forbidden, notFound } from './lib/problem.ts'

/** Sperrt Nutzer in fester Reihenfolge, damit sich Abläufe nicht verklemmen. */
export async function lockUsers(tx: Tx, userIds: string[]) {
  return tx
    .select({ id: user.id, isAnonymous: user.isAnonymous, email: user.email })
    .from(user)
    .where(inArray(user.id, userIds))
    .orderBy(user.id)
    .for('no key update')
}

export async function accountEmail(db: Tx, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ email: user.email, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId))
  return row && !row.isAnonymous ? row.email : null
}

/**
 * Hängt die Zugänge eines Gasts in ein Konto um, bevor Better Auth den Gast
 * löscht. Hat das Konto in einer Gruppe schon ein Profil, behält dieses
 * Vorrang; hat es dort eines gesichert, aber gerade keinen Zugang, gilt das.
 */
export async function mergeAccess(db: Db, guestId: string, accountId: string) {
  if (guestId === accountId) return
  await db.transaction(async (tx) => {
    await lockUsers(tx, [guestId, accountId])
    const taken = tx
      .select({ groupId: memberAccess.groupId })
      .from(memberAccess)
      .where(eq(memberAccess.userId, accountId))
    // Ein UPDATE statt Kopieren: Endet der Zugang des Gasts im selben Moment,
    // weil jemand das Profil sichert, gibt es nichts umzuhängen.
    await tx
      .update(memberAccess)
      .set({
        userId: accountId,
        memberId: sql`coalesce((
          select secured.id from ${members} as secured
          where secured.group_id = member_access.group_id
            and secured.account_user_id = ${accountId}
            and secured.removed_at is null
        ), member_access.member_id)`,
      })
      .where(and(eq(memberAccess.userId, guestId), notInArray(memberAccess.groupId, taken)))
  })
}

/**
 * „Profil sichern“: bindet das eigene Profil an das Konto. Alle anderen
 * Zugänge darauf enden sofort. Je Gruppe sichert ein Konto ein Profil; ein
 * vorher gesichertes wird dabei wieder frei.
 */
export async function secureMember(db: Db, viewer: Viewer, memberId: string) {
  if (memberId !== viewer.memberId) throw forbidden()
  await db.transaction(async (tx) => {
    const [me] = await lockUsers(tx, [viewer.userId])
    if (!me || me.isAnonymous) throw forbidden('account_required')
    const [m] = await tx
      .select({ id: members.id, accountUserId: members.accountUserId })
      .from(members)
      .innerJoin(memberAccess, eq(memberAccess.memberId, members.id))
      .where(and(eq(members.id, memberId), eq(memberAccess.userId, viewer.userId)))
      .for('no key update', { of: members })
    // Inzwischen entfernt oder von einem anderen Konto gesichert.
    if (!m || (m.accountUserId && m.accountUserId !== viewer.userId)) throw notFound()
    await tx
      .update(members)
      .set({ accountUserId: null })
      .where(
        and(
          eq(members.groupId, viewer.groupId),
          eq(members.accountUserId, viewer.userId),
          ne(members.id, memberId),
        ),
      )
    await tx.update(members).set({ accountUserId: viewer.userId }).where(eq(members.id, memberId))
    await tx
      .delete(memberAccess)
      .where(and(eq(memberAccess.memberId, memberId), ne(memberAccess.userId, viewer.userId)))
  })
}

/** Freigeben (nur organizer): wieder ohne Konto wählbar. Zugänge bleiben. */
export async function releaseMember(db: Db, viewer: Viewer, memberId: string) {
  assertOrganizer(viewer)
  await db
    .update(members)
    .set({ accountUserId: null })
    .where(and(eq(members.id, memberId), eq(members.groupId, viewer.groupId)))
}

/**
 * Konto löschen: Aus dem Konto wird wieder ein Gast ohne E-Mail-Adresse. Nur
 * das anfragende Gerät behält seine Gruppen, alle anderen werden abgemeldet.
 */
export async function deleteAccount(db: Db, userId: string, sessionId: string) {
  await db.transaction(async (tx) => {
    const [me] = await lockUsers(tx, [userId])
    if (!me || me.isAnonymous) throw forbidden('account_required')
    await tx.update(members).set({ accountUserId: null }).where(eq(members.accountUserId, userId))
    await tx.delete(verification).where(eq(verification.identifier, `sign-in-otp-${me.email}`))
    await tx.delete(account).where(eq(account.userId, userId))
    await tx.delete(session).where(and(eq(session.userId, userId), ne(session.id, sessionId)))
    await tx
      .update(user)
      .set({
        email: `${crypto.randomUUID()}@geloescht.invalid`,
        emailVerified: false,
        isAnonymous: true,
        name: 'Anonymous',
        image: null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, userId))
  })
}

/** Abgelaufene Codes enthalten die Adresse, auch wenn nie ein Konto entstand. */
export async function purgeExpiredCodes(db: Db) {
  await db
    .delete(verification)
    .where(and(isNotNull(verification.expiresAt), lt(verification.expiresAt, new Date())))
}
