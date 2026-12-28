// Geheime Tabellen. Nur apps/api/src/visibility/ darf sie importieren
// (Biome noRestrictedImports, siehe docs/spezifikation.md, Abschnitt 2).
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { groups, members } from './core.ts'

const ts = (name: string) => timestamp(name, { withTimezone: true })

export const ideaKind = pgEnum('idea_kind', ['idea', 'preference'])
export const vetoReason = pgEnum('veto_reason', ['already_has', 'does_not_fit'])
export const occasionType = pgEnum('occasion_type', [
  'birthday',
  'christmas',
  'wedding',
  'secret_santa',
  'other',
])

/**
 * Anlässe. Wer gefeiert wird (occasion_people), sieht den Anlass nicht.
 * Geburtstage stehen hier nie: Das Backend berechnet sie aus den Profilen.
 * Wichtelrunden (secret_santa) haben keine gefeierten Personen, dafür
 * Teilnehmende, Ausschlüsse und Lose.
 */
export const occasions = pgTable(
  'occasions',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    type: occasionType('type').notNull(),
    title: text('title').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    budgetCents: integer('budget_cents'),
    createdBy: uuid('created_by').notNull(),
    drawnAt: ts('drawn_at'),
    drawCount: integer('draw_count').notNull().default(0),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('occasions_id_group_unique').on(t.id, t.groupId),
    foreignKey({
      name: 'occasions_created_by_fk',
      columns: [t.createdBy, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }),
    index('occasions_group_date_idx').on(t.groupId, t.date),
    check('occasions_title_length', sql`char_length(${t.title}) between 1 and 80`),
    check('occasions_not_birthday', sql`${t.type} <> 'birthday'`),
    check('occasions_budget_positive', sql`${t.budgetCents} is null or ${t.budgetCents} >= 0`),
    check(
      'occasions_draw_only_rounds',
      sql`(${t.drawnAt} is null and ${t.drawCount} = 0) or ${t.type} = 'secret_santa'`,
    ),
  ],
)

/** Spalten und Schlüssel, die alle Zuordnungen „Anlass ↔ Person“ teilen. */
function occasionMemberLink(name: string) {
  return pgTable(
    name,
    {
      occasionId: uuid('occasion_id').notNull(),
      groupId: uuid('group_id').notNull(),
      memberId: uuid('member_id').notNull(),
    },
    (t) => [
      primaryKey({ columns: [t.occasionId, t.memberId] }),
      foreignKey({
        name: `${name}_occasion_fk`,
        columns: [t.occasionId, t.groupId],
        foreignColumns: [occasions.id, occasions.groupId],
      }).onDelete('cascade'),
      foreignKey({
        name: `${name}_member_fk`,
        columns: [t.memberId, t.groupId],
        foreignColumns: [members.id, members.groupId],
      }).onDelete('cascade'),
      index(`${name}_member_idx`).on(t.memberId),
    ],
  )
}

/** Gefeierte Personen; ohne Eintrag gilt ein Anlass für alle. */
export const occasionPeople = occasionMemberLink('occasion_people')

/** Wer bei einer Wichtelrunde mitmacht. */
export const drawParticipants = occasionMemberLink('draw_participants')

/** Ausschlüsse als Paare, kleinere ID zuerst; sie gelten in beide Richtungen. */
export const drawExclusions = pgTable(
  'draw_exclusions',
  {
    occasionId: uuid('occasion_id').notNull(),
    groupId: uuid('group_id').notNull(),
    memberA: uuid('member_a').notNull(),
    memberB: uuid('member_b').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.occasionId, t.memberA, t.memberB] }),
    foreignKey({
      name: 'draw_exclusions_occasion_fk',
      columns: [t.occasionId, t.groupId],
      foreignColumns: [occasions.id, occasions.groupId],
    }).onDelete('cascade'),
    // Beide müssen mitmachen.
    foreignKey({
      name: 'draw_exclusions_a_fk',
      columns: [t.occasionId, t.memberA],
      foreignColumns: [drawParticipants.occasionId, drawParticipants.memberId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'draw_exclusions_b_fk',
      columns: [t.occasionId, t.memberB],
      foreignColumns: [drawParticipants.occasionId, drawParticipants.memberId],
    }).onDelete('cascade'),
    check('draw_exclusions_ordered', sql`${t.memberA} < ${t.memberB}`),
  ],
)

/**
 * Lose: Wer (giver) beschenkt wen (recipient). Ein Los sieht nur, wer es
 * gezogen hat; es gibt keine Abfrage, die alle Lose liefert.
 */
export const drawAssignments = pgTable(
  'draw_assignments',
  {
    occasionId: uuid('occasion_id').notNull(),
    groupId: uuid('group_id').notNull(),
    giverId: uuid('giver_id').notNull(),
    recipientId: uuid('recipient_id').notNull(),
    openedAt: ts('opened_at'),
  },
  (t) => [
    primaryKey({ columns: [t.occasionId, t.giverId] }),
    unique('draw_assignments_recipient_unique').on(t.occasionId, t.recipientId),
    foreignKey({
      name: 'draw_assignments_occasion_fk',
      columns: [t.occasionId, t.groupId],
      foreignColumns: [occasions.id, occasions.groupId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'draw_assignments_giver_fk',
      columns: [t.occasionId, t.giverId],
      foreignColumns: [drawParticipants.occasionId, drawParticipants.memberId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'draw_assignments_recipient_fk',
      columns: [t.occasionId, t.recipientId],
      foreignColumns: [drawParticipants.occasionId, drawParticipants.memberId],
    }).onDelete('cascade'),
    index('draw_assignments_recipient_idx').on(t.recipientId),
    check('draw_assignments_not_self', sql`${t.giverId} <> ${t.recipientId}`),
  ],
)

/**
 * Fotos und Vorschaubilder. Die Datei liegt im Speicher unter storage_key
 * (immer mit der Gruppen-ID vorn, damit sich eine Gruppe samt Bildern löschen
 * lässt). Sichtbar ist ein Bild nur über eine sichtbare Idee oder, solange es
 * an keiner Idee hängt, für das Profil, das es hochgeladen hat.
 */
export const images = pgTable(
  'images',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull().unique(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('images_id_group_unique').on(t.id, t.groupId),
    foreignKey({
      name: 'images_created_by_fk',
      columns: [t.createdBy, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }).onDelete('cascade'),
    check('images_size_positive', sql`${t.width} > 0 and ${t.height} > 0`),
  ],
)

export const ideas = pgTable(
  'ideas',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    kind: ideaKind('kind').notNull(),
    title: text('title').notNull(),
    note: text('note'),
    url: text('url'),
    priceCents: integer('price_cents'),
    imageId: uuid('image_id'),
    occasionId: uuid('occasion_id'),
    createdBy: uuid('created_by').notNull(),
    updatedBy: uuid('updated_by').notNull(),
    version: integer('version').notNull().default(1),
    givenAt: ts('given_at'),
    deletedAt: ts('deleted_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    unique('ideas_id_group_unique').on(t.id, t.groupId),
    foreignKey({
      name: 'ideas_created_by_fk',
      columns: [t.createdBy, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }),
    foreignKey({
      name: 'ideas_updated_by_fk',
      columns: [t.updatedBy, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }),
    // Bild aus derselben Gruppe. Gelöscht werden nur Bilder ohne Idee.
    foreignKey({
      name: 'ideas_image_fk',
      columns: [t.imageId, t.groupId],
      foreignColumns: [images.id, images.groupId],
    }),
    // Anlass aus derselben Gruppe. Vor dem Löschen eines Anlasses wird die
    // Zuordnung aufgehoben (visibility/occasions.ts).
    foreignKey({
      name: 'ideas_occasion_fk',
      columns: [t.occasionId, t.groupId],
      foreignColumns: [occasions.id, occasions.groupId],
    }),
    index('ideas_group_idx').on(t.groupId),
    index('ideas_image_idx').on(t.imageId),
    index('ideas_occasion_idx').on(t.occasionId),
    check('ideas_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('ideas_note_length', sql`${t.note} is null or char_length(${t.note}) <= 2000`),
    check('ideas_url_length', sql`${t.url} is null or char_length(${t.url}) <= 2000`),
    check('ideas_price_positive', sql`${t.priceCents} is null or ${t.priceCents} >= 0`),
    check('ideas_version_positive', sql`${t.version} >= 1`),
    check('ideas_given_only_ideas', sql`${t.givenAt} is null or ${t.kind} = 'idea'`),
  ],
)

/** Spalten und Schlüssel, die alle Zuordnungen „Idee ↔ Person“ teilen. */
function ideaMemberLink(name: string) {
  return pgTable(
    name,
    {
      ideaId: uuid('idea_id').notNull(),
      groupId: uuid('group_id').notNull(),
      memberId: uuid('member_id').notNull(),
    },
    (t) => [
      primaryKey({ columns: [t.ideaId, t.memberId] }),
      foreignKey({
        name: `${name}_idea_fk`,
        columns: [t.ideaId, t.groupId],
        foreignColumns: [ideas.id, ideas.groupId],
      }).onDelete('cascade'),
      foreignKey({
        name: `${name}_member_fk`,
        columns: [t.memberId, t.groupId],
        foreignColumns: [members.id, members.groupId],
      }).onDelete('cascade'),
      index(`${name}_member_idx`).on(t.memberId),
    ],
  )
}

export const ideaRecipients = ideaMemberLink('idea_recipients')

/**
 * Alle, die an einem Eintrag mitgewirkt haben (angelegt, geändert,
 * kommentiert, Veto, Kaufvermerk). Sie können nie Empfänger werden.
 */
export const ideaContributors = ideaMemberLink('idea_contributors')

export const vetoes = pgTable(
  'vetoes',
  {
    ideaId: uuid('idea_id').notNull(),
    groupId: uuid('group_id').notNull(),
    memberId: uuid('member_id').notNull(),
    reason: vetoReason('reason').notNull(),
    note: text('note'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.ideaId, t.memberId] }),
    foreignKey({
      name: 'vetoes_idea_fk',
      columns: [t.ideaId, t.groupId],
      foreignColumns: [ideas.id, ideas.groupId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'vetoes_member_fk',
      columns: [t.memberId, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }).onDelete('cascade'),
    check('vetoes_note_length', sql`${t.note} is null or char_length(${t.note}) <= 500`),
  ],
)

export const claims = pgTable(
  'claims',
  {
    ideaId: uuid('idea_id').primaryKey(),
    groupId: uuid('group_id').notNull(),
    memberId: uuid('member_id').notNull(),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'claims_idea_fk',
      columns: [t.ideaId, t.groupId],
      foreignColumns: [ideas.id, ideas.groupId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'claims_member_fk',
      columns: [t.memberId, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }).onDelete('cascade'),
    index('claims_member_idx').on(t.memberId),
  ],
)

export const comments = pgTable(
  'comments',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    ideaId: uuid('idea_id').notNull(),
    groupId: uuid('group_id').notNull(),
    memberId: uuid('member_id').notNull(),
    text: text('text').notNull(),
    editedAt: ts('edited_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'comments_idea_fk',
      columns: [t.ideaId, t.groupId],
      foreignColumns: [ideas.id, ideas.groupId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'comments_member_fk',
      columns: [t.memberId, t.groupId],
      foreignColumns: [members.id, members.groupId],
    }).onDelete('cascade'),
    index('comments_idea_idx').on(t.ideaId),
    check('comments_text_length', sql`char_length(${t.text}) between 1 and 2000`),
  ],
)
