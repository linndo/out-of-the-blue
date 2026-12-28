import { z } from 'zod'

export * from './dates.ts'
export * from './draw.ts'

// ---------- Grundtypen ----------

export const GROUP_COLORS = [
  'raspberry',
  'tangerine',
  'honey',
  'pistachio',
  'fir',
  'lagoon',
  'blueberry',
  'plum',
] as const
export const GroupColor = z.enum(GROUP_COLORS).meta({ id: 'GroupColor' })
export type GroupColor = z.infer<typeof GroupColor>

export const GroupMode = z.enum(['friends', 'secret_santa']).meta({ id: 'GroupMode' })
export type GroupMode = z.infer<typeof GroupMode>

export const MemberRole = z.enum(['organizer', 'member']).meta({ id: 'MemberRole' })
export type MemberRole = z.infer<typeof MemberRole>

export const IdeaKind = z.enum(['idea', 'preference']).meta({ id: 'IdeaKind' })
export type IdeaKind = z.infer<typeof IdeaKind>

export const VetoReason = z.enum(['already_has', 'does_not_fit']).meta({ id: 'VetoReason' })
export type VetoReason = z.infer<typeof VetoReason>

export const OCCASION_TYPES = ['birthday', 'christmas', 'wedding', 'secret_santa', 'other'] as const
export const OccasionType = z.enum(OCCASION_TYPES).meta({ id: 'OccasionType' })
export type OccasionType = z.infer<typeof OccasionType>

/** Arten, die man selbst anlegt. Geburtstage berechnet das Backend aus den Profilen. */
export const StoredOccasionType = z
  .enum(['christmas', 'wedding', 'secret_santa', 'other'])
  .meta({ id: 'StoredOccasionType' })
export type StoredOccasionType = z.infer<typeof StoredOccasionType>

export const LIMITS = {
  groupName: 60,
  memberName: 40,
  title: 200,
  note: 2000,
  url: 2000,
  comment: 2000,
  email: 254,
  vetoNote: 500,
  maxPriceCents: 100_000_000,
  inviteCodeLength: 10,
  trashDays: 30,
  occasionTitle: 80,
  /** Gefeierte Personen je Anlass. */
  maxPeople: 40,
  maxParticipants: 60,
  maxExclusions: 300,
} as const

/** Zeichen für Einladungscodes: ohne 0/O, 1/I/L, 5/S, 2/Z, 8/B. */
export const INVITE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'

const Id = z.uuid()
const Timestamp = z.iso.datetime({ offset: true })
const Name = z.string().trim().min(1).max(LIMITS.memberName)
const Day = z.int().min(1).max(31)
const Month = z.int().min(1).max(12)
/** Kalendertag „JJJJ-MM-TT“ (Europe/Berlin, ohne Uhrzeit). */
export const CalendarDate = z.iso.date()
const Price = z.int().min(0).max(LIMITS.maxPriceCents)

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

/** Tag und Monat müssen zusammen passen (29.2. ist erlaubt). */
export function isValidBirthday(day: number | null, month: number | null): boolean {
  if (day === null && month === null) return true
  if (day === null || month === null) return false
  const max = DAYS_IN_MONTH[month - 1]
  return max !== undefined && day >= 1 && day <= max
}

export const InviteCode = z
  .string()
  .trim()
  .toUpperCase()
  .length(LIMITS.inviteCodeLength)
  .regex(new RegExp(`^[${INVITE_ALPHABET}]+$`))

const HttpUrl = z.url({ protocol: /^https?$/ }).max(LIMITS.url)

// ---------- Fehler (RFC 9457) ----------

export const Problem = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.int(),
    detail: z.string().optional(),
    code: z.string(),
  })
  .meta({ id: 'Problem' })
export type Problem = z.infer<typeof Problem>

// ---------- Personen ----------

export const MemberRef = z
  .object({
    id: Id,
    name: z.string(),
    removed: z.boolean(),
  })
  .meta({ id: 'MemberRef' })
export type MemberRef = z.infer<typeof MemberRef>

export const Member = z
  .object({
    id: Id,
    name: z.string(),
    birthDay: z.int().nullable(),
    birthMonth: z.int().nullable(),
    role: MemberRole,
    isMe: z.boolean(),
    hasDevice: z.boolean(),
    /** Mit einem Konto gesichert: nur noch damit nutzbar. Mit welchem, bleibt offen. */
    isSecured: z.boolean(),
    /** Fehlt beim eigenen Profil ganz. */
    openIdeaCount: z.int().optional(),
    /** Reihenfolge der Anlage, bestimmt die Schleifenfarbe. */
    colorIndex: z.int(),
    createdAt: Timestamp,
  })
  .meta({ id: 'Member' })
export type Member = z.infer<typeof Member>

const BirthdayFields = {
  birthDay: Day.nullable().optional(),
  birthMonth: Month.nullable().optional(),
}

function birthdayRefine(v: { birthDay?: number | null; birthMonth?: number | null }) {
  if (v.birthDay === undefined && v.birthMonth === undefined) return true
  return isValidBirthday(v.birthDay ?? null, v.birthMonth ?? null)
}

export const CreateMemberBody = z
  .object({ name: Name, ...BirthdayFields })
  .refine(birthdayRefine, { message: 'invalid_birthday', path: ['birthDay'] })
  .meta({ id: 'CreateMemberBody' })
export type CreateMemberBody = z.infer<typeof CreateMemberBody>

export const UpdateMemberBody = z
  .object({ name: Name.optional(), ...BirthdayFields })
  .refine(birthdayRefine, { message: 'invalid_birthday', path: ['birthDay'] })
  .meta({ id: 'UpdateMemberBody' })
export type UpdateMemberBody = z.infer<typeof UpdateMemberBody>

// ---------- Anlässe und Wichtelrunden ----------

const OccasionTitle = z.string().trim().min(1).max(LIMITS.occasionTitle)

/** Ein Ausschluss: Diese beiden ziehen sich nicht, in beide Richtungen. */
export const ExclusionPair = z.tuple([Id, Id]).meta({ id: 'ExclusionPair' })

/** Eintrag der Terminliste. Geburtstage sind berechnet und haben keine ID. */
export const OccasionSummary = z
  .object({
    id: Id.nullable(),
    type: OccasionType,
    /** Bei Geburtstagen null; die App schreibt „Bens Geburtstag“. */
    title: z.string().nullable(),
    date: CalendarDate,
    /** Tage bis zum Termin, vom heutigen Tag in Berlin aus (heute = 0). */
    daysUntil: z.int(),
    /** Gefeierte Personen; leer heißt: für alle. */
    people: z.array(MemberRef),
    budgetCents: z.int().nullable(),
  })
  .meta({ id: 'OccasionSummary' })
export type OccasionSummary = z.infer<typeof OccasionSummary>

export const OccasionList = z
  .object({
    upcoming: z.array(OccasionSummary),
    /** Gespeicherte Anlässe der letzten zwölf Monate, neueste zuerst. */
    past: z.array(OccasionSummary),
  })
  .meta({ id: 'OccasionList' })
export type OccasionList = z.infer<typeof OccasionList>

/** Wichtelrunde. Wer wen gezogen hat, steht hier nie: das sieht nur, wer zog. */
export const DrawInfo = z
  .object({
    participants: z.array(MemberRef),
    exclusions: z.array(ExclusionPair),
    drawnAt: Timestamp.nullable(),
    /** Wie oft ausgelost wurde. Ab 2 sehen alle „Es wurde neu ausgelost“. */
    drawCount: z.int(),
    isParticipant: z.boolean(),
  })
  .meta({ id: 'DrawInfo' })
export type DrawInfo = z.infer<typeof DrawInfo>

export const Occasion = z
  .object({
    id: Id,
    groupId: Id,
    type: StoredOccasionType,
    title: z.string(),
    date: CalendarDate,
    daysUntil: z.int(),
    /** Der Termin ist vorbei (Ende des Tages in Berlin). */
    isPast: z.boolean(),
    budgetCents: z.int().nullable(),
    people: z.array(MemberRef),
    createdBy: MemberRef,
    createdAt: Timestamp,
    /** Nur bei Wichtelrunden. */
    draw: DrawInfo.nullable(),
  })
  .meta({ id: 'Occasion' })
export type Occasion = z.infer<typeof Occasion>

/** Kurzform für Ideen, die einem Anlass zugeordnet sind. */
export const OccasionRef = z
  .object({ id: Id, type: StoredOccasionType, title: z.string(), date: CalendarDate })
  .meta({ id: 'OccasionRef' })
export type OccasionRef = z.infer<typeof OccasionRef>

const PeopleIds = z.array(Id).max(LIMITS.maxPeople)
const ParticipantIds = z.array(Id).max(LIMITS.maxParticipants)
const Exclusions = z.array(ExclusionPair).max(LIMITS.maxExclusions)

export const CreateOccasionBody = z
  .object({
    type: StoredOccasionType,
    title: OccasionTitle,
    date: CalendarDate,
    budgetCents: Price.nullable().optional(),
    /** Gefeierte Personen; leer oder weggelassen: für alle. Nicht bei Wichtelrunden. */
    peopleIds: PeopleIds.optional(),
    /** Nur bei Wichtelrunden. */
    participantIds: ParticipantIds.optional(),
    exclusions: Exclusions.optional(),
  })
  .meta({ id: 'CreateOccasionBody' })
export type CreateOccasionBody = z.infer<typeof CreateOccasionBody>

export const UpdateOccasionBody = z
  .object({
    title: OccasionTitle.optional(),
    date: CalendarDate.optional(),
    budgetCents: Price.nullable().optional(),
    peopleIds: PeopleIds.optional(),
    participantIds: ParticipantIds.optional(),
  })
  .meta({ id: 'UpdateOccasionBody' })
export type UpdateOccasionBody = z.infer<typeof UpdateOccasionBody>

export const ExclusionsBody = z.object({ exclusions: Exclusions }).meta({ id: 'ExclusionsBody' })
export type ExclusionsBody = z.infer<typeof ExclusionsBody>

/** Neu auslosen (organizer) darf dabei Teilnehmende und Ausschlüsse anpassen. */
export const DrawBody = z
  .object({ participantIds: ParticipantIds.optional(), exclusions: Exclusions.optional() })
  .meta({ id: 'DrawBody' })
export type DrawBody = z.infer<typeof DrawBody>

/** Das eigene Los. Ein fremdes gibt es über keinen Endpunkt. */
export const MyDraw = z
  .object({
    occasionId: Id,
    title: z.string(),
    date: CalendarDate,
    budgetCents: z.int().nullable(),
    recipient: MemberRef,
    /** Wann das Päckchen zum ersten Mal geöffnet wurde. */
    openedAt: Timestamp.nullable(),
    drawCount: z.int(),
  })
  .meta({ id: 'MyDraw' })
export type MyDraw = z.infer<typeof MyDraw>

/** Die laufende oder zuletzt vergangene Wichtelrunde einer Gruppe. */
export const RoundInfo = z
  .object({
    occasionId: Id,
    title: z.string(),
    date: CalendarDate,
    daysUntil: z.int(),
    isPast: z.boolean(),
    drawnAt: Timestamp.nullable(),
    drawCount: z.int(),
    isParticipant: z.boolean(),
  })
  .meta({ id: 'RoundInfo' })
export type RoundInfo = z.infer<typeof RoundInfo>

// ---------- Gruppen ----------

export const GroupSummary = z
  .object({
    id: Id,
    name: z.string(),
    color: GroupColor,
    mode: GroupMode,
    archivedAt: Timestamp.nullable(),
    me: z.object({ id: Id, name: z.string() }),
  })
  .meta({ id: 'GroupSummary' })
export type GroupSummary = z.infer<typeof GroupSummary>

export const GroupDetail = z
  .object({
    id: Id,
    name: z.string(),
    color: GroupColor,
    mode: GroupMode,
    inviteCode: z.string(),
    archivedAt: Timestamp.nullable(),
    createdAt: Timestamp,
    me: z.object({ id: Id, name: z.string(), role: MemberRole }),
    members: z.array(Member),
    /** Nächster Anlass, den dieses Profil sehen darf (eigener Geburtstag fehlt). */
    nextOccasion: OccasionSummary.nullable(),
    round: RoundInfo.nullable(),
  })
  .meta({ id: 'GroupDetail' })
export type GroupDetail = z.infer<typeof GroupDetail>

export const CreateGroupBody = z
  .object({
    name: z.string().trim().min(1).max(LIMITS.groupName),
    color: GroupColor,
    myName: Name,
    /** Weggelassen: Freundesgruppe. */
    mode: GroupMode.optional(),
    /** Pflicht bei einer Wichtelgruppe: Sie beginnt mit genau einer Runde. */
    round: z
      .object({
        title: OccasionTitle,
        date: CalendarDate,
        budgetCents: Price.nullable().optional(),
      })
      .optional(),
  })
  .refine((v) => (v.mode === 'secret_santa') === (v.round !== undefined), {
    message: 'round_for_secret_santa',
    path: ['round'],
  })
  .meta({ id: 'CreateGroupBody' })
export type CreateGroupBody = z.infer<typeof CreateGroupBody>

export const UpdateGroupBody = z
  .object({
    name: z.string().trim().min(1).max(LIMITS.groupName).optional(),
    color: GroupColor.optional(),
    /** „Weiter sammeln“: aus der Wichtelgruppe wird eine Freundesgruppe. */
    mode: z.literal('friends').optional(),
    /** „Archivieren“ (nur noch lesen) bzw. wieder aufnehmen. */
    archived: z.boolean().optional(),
  })
  .meta({ id: 'UpdateGroupBody' })
export type UpdateGroupBody = z.infer<typeof UpdateGroupBody>

// ---------- Einladungen ----------

export const InviteInfo = z
  .object({
    groupId: Id,
    name: z.string(),
    color: GroupColor,
    mode: GroupMode,
    members: z.array(
      z.object({
        id: Id,
        name: z.string(),
        inUse: z.boolean(),
        /** Mit einem anderen Konto gesichert, also hier nicht wählbar. */
        isLocked: z.boolean(),
        colorIndex: z.int(),
      }),
    ),
    myMemberId: Id.nullable(),
  })
  .meta({ id: 'InviteInfo' })
export type InviteInfo = z.infer<typeof InviteInfo>

export const JoinBody = z
  .object({
    memberId: Id.optional(),
    newMember: CreateMemberBody.optional(),
    /** Bestätigt „Bist du wirklich …?“, wenn ein anderes Gerät das Profil nutzt. */
    confirmInUse: z.boolean().optional(),
  })
  .refine((v) => (v.memberId === undefined) !== (v.newMember === undefined), {
    message: 'member_or_new_member',
  })
  .meta({ id: 'JoinBody' })
export type JoinBody = z.infer<typeof JoinBody>

export const JoinResult = z.object({ groupId: Id, memberId: Id }).meta({ id: 'JoinResult' })
export type JoinResult = z.infer<typeof JoinResult>

// ---------- Konto ----------

const Email = z.string().trim().toLowerCase().max(LIMITS.email).pipe(z.email())

/** Das Konto dieses Geräts. Ohne Anmeldung (Gast) ist die Adresse null. */
export const Account = z.object({ email: z.string().nullable() }).meta({ id: 'Account' })
export type Account = z.infer<typeof Account>

export const RequestCodeBody = z.object({ email: Email }).meta({ id: 'RequestCodeBody' })
export type RequestCodeBody = z.infer<typeof RequestCodeBody>

export const SignInBody = z
  .object({ email: Email, code: z.string().regex(/^\d{6}$/) })
  .meta({ id: 'SignInBody' })
export type SignInBody = z.infer<typeof SignInBody>

// ---------- Ideen und Vorlieben ----------

export const Veto = z
  .object({
    member: MemberRef,
    reason: VetoReason,
    note: z.string().nullable(),
    isMine: z.boolean(),
    createdAt: Timestamp,
  })
  .meta({ id: 'Veto' })
export type Veto = z.infer<typeof Veto>

/**
 * Kaufvermerk. Ist er anonym, enthält er weder Name noch ID der kaufenden
 * Person, nur das Kennzeichen isMine.
 */
export const Claim = z
  .discriminatedUnion('isAnonymous', [
    z.object({
      isAnonymous: z.literal(false),
      isMine: z.boolean(),
      member: MemberRef,
      createdAt: Timestamp,
    }),
    z.object({
      isAnonymous: z.literal(true),
      isMine: z.boolean(),
    }),
  ])
  .meta({ id: 'Claim' })
export type Claim = z.infer<typeof Claim>

export const ImageInfo = z
  .object({ id: Id, width: z.int(), height: z.int() })
  .meta({ id: 'ImageInfo' })
export type ImageInfo = z.infer<typeof ImageInfo>

export const Idea = z
  .object({
    id: Id,
    groupId: Id,
    kind: IdeaKind,
    title: z.string(),
    note: z.string().nullable(),
    url: z.string().nullable(),
    priceCents: z.int().nullable(),
    /** Foto oder Vorschaubild, abrufbar unter /api/ideas/{id}/image. */
    image: ImageInfo.nullable(),
    /** Zugeordneter Anlass; null auch, wenn das Profil ihn nicht sehen darf. */
    occasion: OccasionRef.nullable(),
    recipients: z.array(MemberRef),
    createdBy: MemberRef,
    updatedBy: MemberRef,
    createdAt: Timestamp,
    updatedAt: Timestamp,
    version: z.int(),
    givenAt: Timestamp.nullable(),
    deletedAt: Timestamp.nullable(),
    vetoes: z.array(Veto),
    claim: Claim.nullable(),
    commentCount: z.int(),
  })
  .meta({ id: 'Idea' })
export type Idea = z.infer<typeof Idea>

export const MemberIdeas = z
  .object({
    member: Member,
    preferences: z.array(Idea),
    ideas: z.array(Idea),
    given: z.array(Idea),
  })
  .meta({ id: 'MemberIdeas' })
export type MemberIdeas = z.infer<typeof MemberIdeas>

export const Trash = z
  .object({ items: z.array(Idea), retentionDays: z.int() })
  .meta({ id: 'Trash' })
export type Trash = z.infer<typeof Trash>

const Title = z.string().trim().min(1).max(LIMITS.title)
const Note = z.string().trim().max(LIMITS.note)

export const CreateIdeaBody = z
  .object({
    /** Vom Gerät vergeben, damit ein wiederholter Versand nichts doppelt anlegt. */
    id: Id.optional(),
    kind: IdeaKind,
    title: Title,
    note: Note.nullable().optional(),
    url: HttpUrl.nullable().optional(),
    priceCents: Price.nullable().optional(),
    imageId: Id.nullable().optional(),
    occasionId: Id.nullable().optional(),
    recipientIds: z.array(Id).min(1).max(20),
  })
  .meta({ id: 'CreateIdeaBody' })
export type CreateIdeaBody = z.infer<typeof CreateIdeaBody>

export const UpdateIdeaBody = z
  .object({
    version: z.int().min(1),
    kind: IdeaKind.optional(),
    title: Title.optional(),
    note: Note.nullable().optional(),
    url: HttpUrl.nullable().optional(),
    priceCents: Price.nullable().optional(),
    imageId: Id.nullable().optional(),
    occasionId: Id.nullable().optional(),
    recipientIds: z.array(Id).min(1).max(20).optional(),
  })
  .meta({ id: 'UpdateIdeaBody' })
export type UpdateIdeaBody = z.infer<typeof UpdateIdeaBody>

export const VersionConflict = Problem.extend({ current: Idea }).meta({ id: 'VersionConflict' })
export type VersionConflict = z.infer<typeof VersionConflict>

export const VetoBody = z
  .object({
    reason: VetoReason,
    note: z.string().trim().max(LIMITS.vetoNote).nullable().optional(),
  })
  .meta({ id: 'VetoBody' })
export type VetoBody = z.infer<typeof VetoBody>

export const ClaimBody = z
  .object({
    /** Bestätigt die Rückfrage, wenn die Idee ein Veto hat. */
    confirmVeto: z.boolean().optional(),
  })
  .meta({ id: 'ClaimBody' })
export type ClaimBody = z.infer<typeof ClaimBody>

// ---------- Kommentare ----------

export const Comment = z
  .object({
    id: Id,
    ideaId: Id,
    member: MemberRef,
    text: z.string(),
    isMine: z.boolean(),
    createdAt: Timestamp,
    editedAt: Timestamp.nullable(),
  })
  .meta({ id: 'Comment' })
export type Comment = z.infer<typeof Comment>

export const CommentList = z.object({ items: z.array(Comment) }).meta({ id: 'CommentList' })
export type CommentList = z.infer<typeof CommentList>

export const CommentBody = z
  .object({ text: z.string().trim().min(1).max(LIMITS.comment) })
  .meta({ id: 'CommentBody' })
export type CommentBody = z.infer<typeof CommentBody>

// ---------- Bilder und Link-Vorschau ----------

export const IMAGE_LIMITS = {
  /** Längste Seite nach dem Verkleinern im Browser und im Backend. */
  maxEdge: 1600,
  /** Größte Datei, die das Backend annimmt. */
  maxUploadBytes: 10 * 1024 * 1024,
} as const

export const UploadImageQuery = z
  .object({
    groupId: Id,
    /** Vom Gerät vergeben, damit ein wiederholter Versand nichts doppelt anlegt. */
    id: Id.optional(),
  })
  .meta({ id: 'UploadImageQuery' })

export const LinkPreviewBody = z
  .object({ groupId: Id, url: HttpUrl })
  .meta({ id: 'LinkPreviewBody' })
export type LinkPreviewBody = z.infer<typeof LinkPreviewBody>

export const LinkPreview = z
  .object({
    url: z.string(),
    /** Fehlt, wenn die Seite keinen Titel nennt oder den Abruf sperrt. */
    title: z.string().nullable(),
    siteName: z.string(),
    /** Gespeichertes Vorschaubild, unter /api/images/{id} abrufbar, solange es an keiner Idee hängt. */
    image: ImageInfo.nullable(),
  })
  .meta({ id: 'LinkPreview' })
export type LinkPreview = z.infer<typeof LinkPreview>

// ---------- Fehlercodes ----------

/** Maschinenlesbare Codes in Problem.code. Die Texte dazu stehen in de.ts. */
export const PROBLEM_CODES = [
  'bad_request',
  'unauthenticated',
  'forbidden',
  'not_found',
  'rate_limited',
  'name_taken',
  'profile_in_use',
  'invalid_recipients',
  'recipient_is_self',
  'recipient_is_contributor',
  'version_conflict',
  'already_claimed',
  'idea_vetoed',
  'not_claimer',
  'not_claimed',
  'not_author',
  'organizer_only',
  'cannot_remove_organizer',
  'group_archived',
  'origin_rejected',
  'invalid_image',
  'image_unreadable',
  'image_too_large',
  'url_not_allowed',
  'invalid_occasion',
  'invalid_people',
  'celebrated_is_self',
  'celebrated_is_creator',
  'not_a_round',
  'too_few_participants',
  'invalid_exclusions',
  'draw_impossible',
  'already_drawn',
  'round_exists',
  'round_over',
  'account_required',
  'already_signed_in',
  'code_invalid',
  'code_expired',
  'mail_unavailable',
  'profile_secured',
  'internal',
] as const
export type ProblemCode = (typeof PROBLEM_CODES)[number]
