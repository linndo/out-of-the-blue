// Nicht geheime Tabellen: Gruppen, Personen, Zugänge.
import { GROUP_COLORS } from '@psst/contract'
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from './auth-schema.ts'

const ts = (name: string) => timestamp(name, { withTimezone: true })

export const groupMode = pgEnum('group_mode', ['friends', 'secret_santa'])
export const groupColor = pgEnum('group_color', GROUP_COLORS)
export const memberRole = pgEnum('member_role', ['organizer', 'member'])

export const groups = pgTable(
  'groups',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    name: text('name').notNull(),
    mode: groupMode('mode').notNull().default('friends'),
    color: groupColor('color').notNull(),
    inviteCode: text('invite_code').notNull().unique(),
    archivedAt: ts('archived_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    check('groups_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check('groups_invite_code_format', sql`${t.inviteCode} ~ '^[ACDEFGHJKMNPQRTUVWXY34679]{10}$'`),
  ],
)

export const members = pgTable(
  'members',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    birthDay: smallint('birth_day'),
    birthMonth: smallint('birth_month'),
    role: memberRole('role').notNull().default('member'),
    accountUserId: uuid('account_user_id').references(() => user.id, { onDelete: 'set null' }),
    removedAt: ts('removed_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    // Ziel für zusammengesetzte Fremdschlüssel: Verweise bleiben in derselben Gruppe.
    unique('members_id_group_unique').on(t.id, t.groupId),
    uniqueIndex('members_name_unique')
      .on(t.groupId, sql`lower(${t.name})`)
      .where(sql`${t.removedAt} is null`),
    // Je Gruppe sichert ein Konto höchstens ein Profil.
    uniqueIndex('members_one_secured_per_account')
      .on(t.accountUserId, t.groupId)
      .where(sql`${t.accountUserId} is not null`),
    uniqueIndex('members_one_organizer').on(t.groupId).where(sql`${t.role} = 'organizer'`),
    check('members_name_length', sql`char_length(${t.name}) between 1 and 40`),
    check(
      'members_birthday_valid',
      sql`(${t.birthDay} is null and ${t.birthMonth} is null) or (
        ${t.birthMonth} between 1 and 12 and ${t.birthDay} between 1 and
        case when ${t.birthMonth} = 2 then 29
             when ${t.birthMonth} in (4, 6, 9, 11) then 30
             else 31 end)`,
    ),
  ],
)

export const memberAccess = pgTable(
  'member_access',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').notNull(),
    lastUsedAt: ts('last_used_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.groupId] }),
    foreignKey({
      name: 'member_access_member_fk',
      columns: [t.memberId, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }).onDelete('cascade'),
    index('member_access_member_idx').on(t.memberId),
  ],
)

/**
 * Zwischenspeicher der Link-Vorschauen (Titel und Bildadresse je URL). Nicht
 * geheim: Er sagt nichts darüber, wer eine Adresse wofür eingetragen hat.
 */
export const linkPreviews = pgTable(
  'link_previews',
  {
    url: text('url').primaryKey(),
    title: text('title'),
    siteName: text('site_name'),
    imageUrl: text('image_url'),
    status: text('status').notNull(),
    fetchedAt: ts('fetched_at').notNull().defaultNow(),
  },
  (t) => [check('link_previews_status', sql`${t.status} in ('ok', 'blocked', 'failed')`)],
)
