// Die eine Sprachdatei: alle deutschen Texte der App, per Du, ohne „er/sie“.
// Das Backend nutzt den Abschnitt `problems` für Fehlermeldungen (RFC 9457),
// das Frontend alles.
import type { OccasionType, ProblemCode } from './index.ts'

type ProblemText = { title: string; detail: string }

export const problems: Record<ProblemCode, ProblemText> = {
  bad_request: {
    title: 'Da stimmt etwas nicht',
    detail: 'Prüf deine Eingaben und versuch es noch einmal.',
  },
  unauthenticated: {
    title: 'Nicht angemeldet',
    detail: 'Lade die Seite neu, dann meldet die App dich wieder an.',
  },
  forbidden: {
    title: 'Nicht erlaubt',
    detail: 'Das darfst du hier nicht. Lade die Seite neu, falls sich etwas geändert hat.',
  },
  not_found: {
    title: 'Nicht gefunden',
    detail: 'Das gibt es nicht (mehr). Geh zurück und lade die Seite neu.',
  },
  rate_limited: {
    title: 'Kurz durchatmen',
    detail:
      'Das waren gerade sehr viele Versuche. Warte ein paar Minuten und probier es dann noch einmal.',
  },
  name_taken: {
    title: 'Den Namen gibt es schon',
    detail: 'Häng einen Zusatz an, zum Beispiel „Anna K.“.',
  },
  profile_in_use: {
    title: 'Profil wird schon genutzt',
    detail: 'Ein anderes Gerät nutzt dieses Profil. Bestätige, dass du es wirklich bist.',
  },
  invalid_recipients: {
    title: 'Person nicht gefunden',
    detail: 'Wähl Personen aus dieser Gruppe aus.',
  },
  recipient_is_self: {
    title: 'Nicht für dich selbst',
    detail: 'Hier sammelst du nur für andere. Wähl jemand anderen aus.',
  },
  recipient_is_contributor: {
    title: 'Diese Person kennt den Eintrag schon',
    detail:
      'Wer an einem Eintrag mitgewirkt hat, kann ihn nicht bekommen. Wähl jemand anderen aus.',
  },
  version_conflict: {
    title: 'Gerade geändert',
    detail: 'Jemand hat das gerade geändert. Such dir aus, welche Fassung bleiben soll.',
  },
  already_claimed: {
    title: 'Schon vergeben',
    detail: 'Jemand kauft das schon. Such dir eine andere Idee aus.',
  },
  idea_vetoed: {
    title: 'Es gibt ein Veto',
    detail: 'Jemand meint, das passt nicht. Bestätige, wenn du es trotzdem kaufen willst.',
  },
  not_claimer: {
    title: 'Nicht dein Vermerk',
    detail: 'Zurücknehmen oder als verschenkt markieren kann nur, wer den Kauf vermerkt hat.',
  },
  not_claimed: {
    title: 'Noch nicht gekauft',
    detail: 'Vermerk zuerst, dass du es kaufst.',
  },
  not_author: {
    title: 'Nicht von dir',
    detail: 'Ändern und löschen kannst du nur deine eigenen Kommentare und Vetos.',
  },
  organizer_only: {
    title: 'Nur für die Gründung',
    detail: 'Das darf nur, wer die Gruppe gegründet hat.',
  },
  cannot_remove_organizer: {
    title: 'Geht nicht',
    detail: 'Wer die Gruppe gegründet hat, kann nicht entfernt werden.',
  },
  group_archived: {
    title: 'Gruppe archiviert',
    detail: 'Diese Gruppe kannst du nur noch ansehen.',
  },
  origin_rejected: {
    title: 'Anfrage abgelehnt',
    detail: 'Öffne die App direkt über ihre Adresse und versuch es noch einmal.',
  },
  invalid_image: {
    title: 'Bild nicht verfügbar',
    detail: 'Das Bild gibt es nicht mehr. Füg es noch einmal hinzu.',
  },
  image_unreadable: {
    title: 'Bild nicht lesbar',
    detail: 'Das sieht nicht nach einem Foto aus. Nimm ein JPEG-, PNG- oder WebP-Bild.',
  },
  image_too_large: {
    title: 'Bild zu groß',
    detail: 'Nimm ein kleineres Bild, höchstens 10 MB.',
  },
  url_not_allowed: {
    title: 'Link nicht erlaubt',
    detail: 'Für diese Adresse gibt es keine Vorschau. Du kannst den Link trotzdem speichern.',
  },
  invalid_occasion: {
    title: 'Anlass nicht gefunden',
    detail: 'Den Anlass gibt es nicht (mehr). Wähl einen anderen oder keinen.',
  },
  invalid_people: {
    title: 'Person nicht gefunden',
    detail: 'Wähl Personen aus dieser Gruppe aus.',
  },
  celebrated_is_self: {
    title: 'Nicht für dich selbst',
    detail:
      'Einen Anlass, an dem du gefeiert wirst, siehst du nicht. Lass dich weg, die anderen planen für dich.',
  },
  celebrated_is_creator: {
    title: 'Diese Person kennt den Anlass schon',
    detail:
      'Wer den Anlass angelegt hat, kann dort nicht gefeiert werden. Wähl jemand anderen aus.',
  },
  not_a_round: {
    title: 'Keine Wichtelrunde',
    detail: 'Auslosen geht nur bei einer Wichtelrunde.',
  },
  too_few_participants: {
    title: 'Zu wenige dabei',
    detail: 'Zum Wichteln braucht es mindestens drei Personen.',
  },
  invalid_exclusions: {
    title: 'Ausschluss passt nicht',
    detail: 'Ein Ausschluss verbindet zwei verschiedene Personen, die beide mitmachen.',
  },
  draw_impossible: {
    title: 'So geht es nicht auf',
    detail: 'So geht es nicht auf. Nimm einen Ausschluss heraus.',
  },
  already_drawn: {
    title: 'Schon ausgelost',
    detail: 'Ändern geht jetzt nur noch beim Neu-Auslosen durch die Gründung der Gruppe.',
  },
  round_exists: {
    title: 'Es gibt schon eine Wichtelrunde',
    detail: 'Je Gruppe gibt es nur eine kommende Wichtelrunde. Warte, bis sie vorbei ist.',
  },
  round_over: {
    title: 'Termin vorbei',
    detail: 'Diese Wichtelrunde ist schon vorbei. Leg eine neue an.',
  },
  account_required: {
    title: 'Erst anmelden',
    detail: 'Dafür brauchst du ein Konto. Melde dich mit deiner E-Mail-Adresse an.',
  },
  already_signed_in: {
    title: 'Schon angemeldet',
    detail: 'Dieses Gerät ist schon mit einem Konto angemeldet. Melde es erst ab.',
  },
  code_invalid: {
    title: 'Code stimmt nicht',
    detail:
      'Der Code stimmt nicht. Schau noch einmal in die E-Mail. Nach drei falschen Versuchen brauchst du einen neuen.',
  },
  code_expired: {
    title: 'Code gilt nicht mehr',
    detail: 'Dieser Code gilt nicht mehr. Lass dir einen neuen schicken.',
  },
  mail_unavailable: {
    title: 'E-Mail geht gerade nicht',
    detail: 'Wir können dir gerade keinen Code schicken. Versuch es später noch einmal.',
  },
  profile_secured: {
    title: 'Profil ist gesichert',
    detail:
      'Dieses Profil gehört zu einem Konto. Melde dich damit an, oder bitte die Person, die die Gruppe gegründet hat, es freizugeben.',
  },
  internal: {
    title: 'Hoppla',
    detail: 'Da ist etwas schiefgegangen. Versuch es gleich noch einmal.',
  },
}

// ---------- Hilfen für Sätze ----------

/** „Ben“, „Ben und Mila“, „Ben, Mila und Jörg“ */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`
}

const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? ''
}

export function formatPrice(cents: number): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(cents / 100)
}

/** Budget ohne Nachkommastellen, wenn es glatt ist: „20 €“, „12,50 €“. */
export function formatBudget(cents: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100)
}

/** Genitiv eines Namens: „Bens“, „Oma Käthes“, aber „Hans’“ und „Felix’“. */
export function possessive(name: string): string {
  const trimmed = name.trim()
  return /(s|ß|x|z|ce)$/i.test(trimmed) ? `${trimmed}’` : `${trimmed}s`
}

/** „heute“, „morgen“, „übermorgen“, „in 5 Tagen“, „in 3 Wochen“, „in 4 Monaten“. */
export function inDays(days: number): string {
  if (days <= 0) return 'heute'
  if (days === 1) return 'morgen'
  if (days === 2) return 'übermorgen'
  if (days < 14) return `in ${days} Tagen`
  if (days < 60) return `in ${Math.round(days / 7)} Wochen`
  return `in ${Math.max(2, Math.round(days / 30.44))} Monaten`
}

/** „gestern“, „vorgestern“, „vor 5 Tagen“, „vor 3 Wochen“, „vor 4 Monaten“. */
export function daysAgo(days: number): string {
  if (days <= 0) return 'heute'
  if (days === 1) return 'gestern'
  if (days === 2) return 'vorgestern'
  if (days < 14) return `vor ${days} Tagen`
  if (days < 60) return `vor ${Math.round(days / 7)} Wochen`
  return `vor ${Math.max(2, Math.round(days / 30.44))} Monaten`
}

/** Kalendertag „2026-12-18“ als „18. Dezember“, in einem anderen Jahr mit Jahreszahl. */
export function formatDay(date: string, today?: string): string {
  const [year, month, day] = date.split('-').map(Number)
  const text = `${day}. ${monthName(month ?? 1)}`
  return today !== undefined && today.slice(0, 4) !== date.slice(0, 4) ? `${text} ${year}` : text
}

/** „gerade eben“, „vor 5 Minuten“, „vor 3 Tagen“, sonst Datum. */
export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return 'gerade eben'
  const rtf = new Intl.RelativeTimeFormat('de', { numeric: 'auto' })
  if (seconds < 3600) return rtf.format(-Math.round(seconds / 60), 'minute')
  if (seconds < 86_400) return rtf.format(-Math.round(seconds / 3600), 'hour')
  if (seconds < 30 * 86_400) return rtf.format(-Math.round(seconds / 86_400), 'day')
  return new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso))
}

// ---------- Texte der App ----------

export const ui = {
  appName: 'Psst',
  appDescription: 'Geschenkideen für deine Leute, das ganze Jahr über.',
  colors: {
    raspberry: 'Himbeere',
    tangerine: 'Mandarine',
    honey: 'Honig',
    pistachio: 'Pistazie',
    fir: 'Tanne',
    lagoon: 'Lagune',
    blueberry: 'Blaubeere',
    plum: 'Pflaume',
  },
  common: {
    back: 'Zurück',
    close: 'Schließen',
    cancel: 'Abbrechen',
    save: 'Speichern',
    saving: 'Speichert …',
    delete: 'Löschen',
    edit: 'Bearbeiten',
    undo: 'Rückgängig',
    loading: 'Lädt …',
    retry: 'Noch einmal versuchen',
    offline: 'Keine Verbindung. Versuch es gleich noch einmal.',
    name: 'Name',
    birthday: 'Geburtstag (freiwillig)',
    day: 'Tag',
    month: 'Monat',
    removedSuffix: '(nicht mehr dabei)',
    priceInvalid: 'Schreib den Betrag als Zahl, zum Beispiel 20 oder 12,50.',
  },
  /** Die Leiste unten, auf jeder Seite gleich. */
  nav: {
    label: 'Hauptmenü',
    home: 'Start',
    profile: 'Profil',
  },
  start: {
    tagline: 'Geschenkideen sammeln, das ganze Jahr. Heimlich.',
    createGroup: 'Gruppe gründen',
    enterCode: 'Einladungscode eingeben',
    yourGroups: 'Deine Gruppen',
    asName: (name: string) => `als ${name}`,
    archived: 'archiviert',
    signIn: 'Mit Konto anmelden',
  },
  profile: {
    title: 'Dein Profil',
    inGroup: (name: string, group: string) => `${name} in „${group}“`,
    whichGroup: 'In welcher Gruppe?',
    perGroup: 'In jeder Gruppe hast du ein eigenes Profil.',
    noGroup: 'Dein Profil entsteht, sobald du bei einer Gruppe dabei bist.',
    notYou: (name: string) => `Nicht ${name}? Profil wechseln`,
    saved: 'Gespeichert',
    appearance: 'Darstellung',
    themeSystem: 'Wie Gerät',
    themeLight: 'Hell',
    themeDark: 'Dunkel',
    install: 'Auf den Startbildschirm',
    installHint: 'Dann öffnest du Psst wie eine App, auch ohne Netz.',
    installButton: 'Psst installieren',
    installIos: 'Tippe in Safari unten auf „Teilen“ und dann auf „Zum Home-Bildschirm“.',
    installed: 'Psst ist auf diesem Gerät installiert.',
  },
  account: {
    title: 'Konto',
    signInTitle: 'Anmelden',
    signInText:
      'Mit einem Konto findest du deine Gruppen auf jedem Gerät wieder. Du brauchst nur eine E-Mail-Adresse, kein Passwort.',
    secureTitle: (name: string) => `Profil ${name} sichern?`,
    pendingTitle: 'Es wartet noch etwas auf Empfang',
    pendingText: (n: number) =>
      n === 1
        ? 'Ein Eintrag ist noch nicht verschickt. Hat dein Konto in dieser Gruppe ein anderes Profil, geht er verloren.'
        : `${n} Einträge sind noch nicht verschickt. Hat dein Konto in diesen Gruppen ein anderes Profil, gehen sie verloren.`,
    pendingYes: 'Trotzdem anmelden',
    lockedTitle: (name: string) => `${name} ist gesichert`,
    lockedText: 'Dieses Profil gehört zu einem Konto. Ist es deins? Dann melde dich an.',
    lockedOther:
      'Dieses Profil gehört zu einem anderen Konto. Wer die Gruppe gegründet hat, kann es wieder freigeben.',
    email: 'E-Mail-Adresse',
    emailPlaceholder: 'anna@example.com',
    emailInvalid: 'Prüf deine E-Mail-Adresse noch einmal.',
    sendCode: 'Code schicken',
    codeSent: (email: string) => `Wir haben einen Code an ${email} geschickt.`,
    codeHint: 'Er gilt zehn Minuten. Nichts angekommen? Schau auch im Spam-Ordner nach.',
    code: 'Code aus der E-Mail',
    submit: 'Anmelden',
    newCode: 'Neuen Code schicken',
    newCodeSent: 'Neuer Code ist unterwegs',
    otherEmail: 'Andere E-Mail-Adresse',
    signedIn: 'Du bist angemeldet',
    signedInAs: (email: string) => `Angemeldet als ${email}`,
    nowSomeoneElse: (name: string) =>
      `Dein Konto hat hier schon ein Profil. Du bist jetzt ${name}.`,
    guestText:
      'Sichere dein Profil mit deiner E-Mail-Adresse. Dann kommst du auf jedem Gerät an deine Gruppen, und niemand sonst kann es nutzen.',
    unsecuredText:
      'Dein Profil ist noch nicht gesichert. Wer den Einladungslink hat, kann es wählen.',
    securedText: 'Dein Profil ist gesichert. Nur mit deinem Konto lässt es sich nutzen.',
    secure: 'Profil sichern',
    secureConfirmText:
      'Ab dann geht es nur noch mit deinem Konto. Andere Geräte, die dieses Profil ohne dein Konto nutzen, verlieren sofort den Zugang.',
    secured: 'Profil gesichert',
    manage: 'Konto verwalten',
    signOut: 'Abmelden',
    signOutTitle: 'Auf diesem Gerät abmelden?',
    signOutText:
      'Deine Gruppen verschwinden von diesem Gerät. Melde dich wieder an, dann sind sie zurück.',
    signOutPending: (n: number) =>
      n === 1
        ? 'Ein Eintrag wartet noch auf Empfang und geht verloren.'
        : `${n} Einträge warten noch auf Empfang und gehen verloren.`,
    signedOut: 'Abgemeldet',
    delete: 'Konto löschen',
    deleteTitle: 'Konto wirklich löschen?',
    deleteText:
      'Wir löschen deine E-Mail-Adresse und geben deine Profile frei. Deine Gruppen und Einträge bleiben, auf diesem Gerät machst du ohne Konto weiter. Andere Geräte werden abgemeldet.',
    deleted: 'Konto gelöscht',
  },
  mail: {
    subject: (code: string) => `${code} ist dein Code für Psst`,
    text: (code: string) =>
      `Hallo!\n\nDein Code für Psst: ${code}\n\nGib ihn in der App ein. Er gilt zehn Minuten.\n\nDu wolltest dich gar nicht anmelden? Dann ignorier diese E-Mail einfach und gib den Code an niemanden weiter.\n`,
  },
  newGroup: {
    title: 'Gruppe gründen',
    groupName: 'Name der Gruppe',
    groupNamePlaceholder: 'Familie Keller',
    myName: 'Dein Name',
    myNamePlaceholder: 'Anna',
    submit: 'Gruppe gründen',
    mode: 'Art der Gruppe',
    modeFriends: 'Freundesgruppe',
    modeSanta: 'Wichtelgruppe',
    modeFriendsHint: 'Für alle Anlässe, das ganze Jahr über.',
    modeSantaHint: 'Für eine Wichtelrunde mit Termin. Danach entscheidet ihr, wie es weitergeht.',
    roundDate: 'Termin der Wichtelrunde',
    roundBudget: 'Budget je Geschenk (freiwillig)',
  },
  enterCode: {
    title: 'Einladungscode',
    hint: 'Zehn Zeichen, Groß- und Kleinschreibung ist egal.',
    label: 'Code',
    submit: 'Weiter',
    invalid: 'Der Code hat zehn Zeichen. Prüf ihn noch einmal.',
  },
  invite: {
    whoAreYou: 'Wer bist du?',
    tapYourself: 'Tipp auf dein Päckchen.',
    imNew: 'Ich bin neu hier',
    yourName: 'Dein Name',
    join: 'Mitmachen',
    alreadyMember: (name: string) => `Du bist hier schon als ${name} dabei.`,
    continue: 'Weiter zur Gruppe',
    reallyTitle: (name: string) => `Bist du wirklich ${name}?`,
    reallyText: (name: string) =>
      `Ein anderes Gerät nutzt schon das Profil von ${name}. Wähl es nur, wenn du ${name} bist.`,
    reallyYes: (name: string) => `Ja, ich bin ${name}`,
    notFound: 'Diesen Code kennen wir nicht. Frag nach einem neuen Link.',
    switchTitle: 'Profil wechseln',
    pendingTitle: 'Gemerkte Einträge verwerfen?',
    pendingText: (n: number) =>
      n === 1
        ? 'Ein Eintrag wartet noch auf Empfang. Wechselst du das Profil, geht er verloren.'
        : `${n} Einträge warten noch auf Empfang. Wechselst du das Profil, gehen sie verloren.`,
    pendingYes: 'Trotzdem wechseln',
  },
  group: {
    navPeople: 'Personen',
    navOccasions: 'Anlässe',
    navSettings: 'Einstellungen',
    add: 'Was ist dir aufgefallen?',
    subtitlePeople: (n: number) => (n === 1 ? 'Nur du bisher' : `${n} Personen`),
    /** Kopfzeile: „Bens Geburtstag ist in 3 Wochen“. */
    nextOccasion: (title: string, days: number) => `${title} ist ${inDays(days)}`,
    openIdeas: (n: number) => (n === 1 ? '1 Idee' : `${n} Ideen`),
    yours: 'Deins',
    yoursClosed: 'bleibt zu',
    you: 'Du',
    addPerson: 'Person',
    addPersonSub: 'hinzufügen',
    addPersonTitle: 'Person hinzufügen',
    withoutDevice: 'Ohne eigenes Gerät',
    withoutDeviceHint: 'Zum Beispiel Kinder oder Großeltern. Sie müssen nichts tun.',
    addPersonSubmit: 'Hinzufügen',
    joined: (names: string[]) =>
      names.length === 1 ? `${names[0]} ist neu dabei.` : `${nameList(names)} sind neu dabei.`,
    pickPerson: 'Wähl links eine Person aus.',
    emptyGroup: 'Noch niemand außer dir. Lade die anderen ein!',
    invite: 'Einladen',
    inviteHint: 'Schick den Link an alle, die mitmachen sollen.',
    code: 'Code',
    copyLink: 'Link kopieren',
    copied: 'Link kopiert',
    share: 'Teilen',
    shareText: (group: string) => `Mach mit bei „${group}“ in Psst`,
    renewCode: 'Code erneuern',
    renewCodeHint: 'Der alte Link funktioniert danach nicht mehr.',
    renewed: 'Neuer Code ist da',
  },
  capture: {
    title: 'Was ist dir aufgefallen?',
    placeholder: 'Zum Beispiel: Ben hat von der blauen Teekanne geschwärmt',
    textLabel: 'Was ist dir aufgefallen?',
    forWhom: 'Für wen?',
    whichGroup: 'In welcher Gruppe?',
    idea: 'Idee',
    preference: 'Vorliebe',
    kindLabel: 'Art',
    link: 'Link',
    linkLabel: 'Link (freiwillig)',
    saveFor: (names: string[]) =>
      names.length > 3
        ? `Für ${names.length} Personen speichern`
        : `Für ${nameList(names)} speichern`,
    chooseFirst: 'Wähl erst eine Person',
    writeFirst: 'Schreib erst etwas',
    saved: (names: string[]) =>
      names.length > 3
        ? `Für ${names.length} Personen gespeichert`
        : `Für ${nameList(names)} gespeichert`,
    change: 'Ändern',
    noOthers:
      'Noch niemand da, für den du sammeln kannst. Leg eine Person an oder lade jemanden ein.',
    photo: 'Foto',
    photoLabel: 'Foto hinzufügen',
    removePhoto: 'Foto entfernen',
    removeLink: 'Link entfernen',
    photoUnreadable: 'Dieses Bild kann die App nicht lesen. Nimm ein anderes Foto.',
    notStored:
      'Dein Gerät konnte den Eintrag nicht sichern. Versuch es noch einmal oder ohne Foto.',
    previewLoading: 'Vorschau lädt …',
    savedOffline: (names: string[]) =>
      names.length > 3
        ? `Für ${names.length} Personen gemerkt, wartet auf Empfang`
        : `Für ${nameList(names)} gemerkt, wartet auf Empfang`,
    alreadyNoted: (names: string[]) =>
      names.length > 3
        ? 'Schon notiert für diese Personen'
        : `Schon notiert für ${nameList(names)}`,
  },
  outbox: {
    waiting: 'wartet auf Empfang',
    discard: 'Verwerfen',
    pending: (n: number) =>
      n === 1 ? '1 Eintrag wartet auf Empfang' : `${n} Einträge warten auf Empfang`,
    arrived: (n: number) =>
      n === 1 ? 'Gemerkter Eintrag ist angekommen' : `${n} gemerkte Einträge sind angekommen`,
  },
  person: {
    birthday: (day: number, month: number) => `Geburtstag am ${day}. ${monthName(month)}`,
    preferences: 'Vorlieben',
    ideas: 'Ideen',
    given: 'Schon verschenkt',
    makeIdea: 'Idee daraus machen',
    empty: (name: string) => `Noch nichts für ${name} notiert. Was ist dir aufgefallen?`,
    emptyAction: 'Etwas notieren',
  },
  idea: {
    kindIdea: 'Idee',
    kindPreference: 'Vorliebe',
    for: 'Für',
    note: 'Notiz',
    link: 'Link',
    price: 'Preis',
    pricePlaceholder: 'z. B. 25',
    photo: 'Foto',
    photoAlt: (title: string) => `Foto zu „${title}“`,
    addPhoto: 'Foto hinzufügen',
    changePhoto: 'Anderes Foto',
    removePhoto: 'Foto entfernen',
    lastChanged: (name: string, when: string) => `Zuletzt geändert von ${name}, ${when}`,
    createdBy: (name: string) => `Notiert von ${name}`,
    claimedBy: (name: string) => `${name} kauft`,
    claimedByMe: 'Du kaufst',
    claimedAnonymous: 'vergeben',
    claim: 'Ich kaufe das',
    unclaim: 'Doch nicht kaufen',
    markGiven: 'Verschenkt',
    givenIn: (year: number) => `Verschenkt ${year}`,
    vetoAlreadyHas: (names: string[]) => `hat ${nameList(names)} schon`,
    vetoDoesNotFit: 'passt nicht',
    vetoBy: (name: string) => `Veto von ${name}`,
    vetoAction: 'Veto',
    vetoTitle: 'Was spricht dagegen?',
    vetoNote: 'Notiz (freiwillig)',
    vetoSubmit: 'Veto einlegen',
    vetoRemove: 'Veto zurücknehmen',
    claimDespiteVetoTitle: 'Trotzdem kaufen?',
    claimDespiteVetoText: 'Es gibt ein Veto. Du kannst die Idee trotzdem kaufen.',
    claimDespiteVetoYes: 'Trotzdem kaufen',
    deleted: 'Gelöscht',
    inTrash: 'Liegt im Papierkorb.',
    restore: 'Wiederherstellen',
    editTitle: 'Bearbeiten',
    title: 'Titel',
    recipients: 'Für wen?',
    conflictTitle: 'Gerade geändert',
    conflictText: (name: string) => `${name} hat das gerade geändert. Welche Fassung soll bleiben?`,
    conflictMine: 'Deine Fassung',
    conflictTheirs: (name: string) => `Fassung von ${name}`,
    conflictKeepMine: 'Meine behalten',
    conflictKeepTheirs: 'Diese behalten',
    comments: 'Kommentare',
    commentPlaceholder: 'Kommentar schreiben',
    commentSend: 'Senden',
    commentEdited: 'geändert',
    noComments: 'Noch keine Kommentare.',
    commentCount: (n: number) => (n === 1 ? '1 Kommentar' : `${n} Kommentare`),
    occasion: 'Anlass',
    noOccasion: 'Kein Anlass',
  },
  occasions: {
    title: 'Anlässe',
    upcoming: 'Demnächst',
    past: 'Vorbei',
    empty: 'Noch keine Anlässe. Leg einen an oder trag bei den Personen Geburtstage ein.',
    add: 'Anlass anlegen',
    addTitle: 'Neuer Anlass',
    editTitle: 'Anlass bearbeiten',
    types: {
      birthday: 'Geburtstag',
      christmas: 'Weihnachten',
      wedding: 'Hochzeit',
      secret_santa: 'Wichtelrunde',
      other: 'Anderer Anlass',
    } satisfies Record<OccasionType, string>,
    birthdayOf: (name: string) => `${possessive(name)} Geburtstag`,
    kind: 'Art',
    titleLabel: 'Titel',
    titlePlaceholder: 'Zum Beispiel: Sommerfest',
    date: 'Datum',
    people: 'Wer wird gefeiert? (freiwillig)',
    peopleHint: 'Wer gefeiert wird, sieht den Anlass nicht. Ohne Auswahl gilt er für alle.',
    forAll: 'Für alle',
    forPeople: (names: string[]) => `Für ${nameList(names)}`,
    budget: (budget: string) => `bis ${budget}`,
    when: (days: number) => (days < 0 ? daysAgo(-days) : inDays(days)),
    create: 'Anlegen',
    remove: 'Anlass löschen',
    removeTitle: 'Anlass löschen?',
    removeText: 'Zugeordnete Ideen bleiben erhalten, nur ohne Anlass.',
    removed: 'Anlass gelöscht',
    fits: 'passt zum Anlass',
    noIdeasFor: (name: string) => `Noch nichts für ${name} notiert. Was ist dir aufgefallen?`,
    noteFor: (name: string) => `Etwas für ${name} notieren`,
    moreIdeas: (n: number) => (n === 1 ? '1 weitere Idee' : `${n} weitere Ideen`),
  },
  round: {
    title: 'Wichtelrunde',
    start: 'Wichtelrunde starten',
    startTitle: 'Neue Wichtelrunde',
    titleDefault: 'Wichteln',
    date: 'Termin',
    budget: 'Budget je Geschenk (freiwillig)',
    budgetPlaceholder: 'z. B. 20',
    budgetAndDate: (budget: string | null, date: string) =>
      budget ? `bis ${budget}, am ${date}` : `am ${date}`,
    participants: 'Wer macht mit?',
    participantsHint: 'Mindestens drei Personen. Neue in der Gruppe machen automatisch mit.',
    participantCount: (n: number) => (n === 1 ? '1 Person macht mit' : `${n} Personen machen mit`),
    exclusions: 'Wer zieht sich nicht?',
    exclusionsHint: 'Zum Beispiel Paare. Ein Ausschluss gilt in beide Richtungen.',
    exclusionNone: 'Keine Ausschlüsse.',
    exclusionAdd: 'Ausschluss hinzufügen',
    exclusionFirst: 'Erste Person',
    exclusionSecond: 'Zweite Person',
    exclusionPick: 'Person wählen',
    exclusionPair: (a: string, b: string) => `${a} und ${b}`,
    exclusionRemove: (a: string, b: string) => `Ausschluss ${a} und ${b} herausnehmen`,
    impossible: 'So geht es nicht auf. Nimm einen Ausschluss heraus.',
    tooFew: 'Zum Wichteln braucht es mindestens drei Personen.',
    draw: 'Auslosen',
    drawing: 'Lost aus …',
    drawHint: 'Danach wartet auf alle, die mitmachen, ein Päckchen mit ihrem Los.',
    redraw: 'Neu auslosen',
    redrawTitle: 'Neu auslosen',
    redrawText: 'Alle Lose verfallen. Alle sehen den Hinweis „Es wurde neu ausgelost“.',
    redrawHint: 'Kommt jemand dazu oder springt ab, lost du hier neu aus.',
    redrawn: 'Es wurde neu ausgelost.',
    redrawnBanner: 'Es wurde neu ausgelost. Dein neues Los wartet.',
    drawn: 'Ausgelost',
    drawnNote: 'Ausgelost. Jedes Los sieht nur, wer es zieht.',
    yourLos: 'Dein Los wartet',
    tapToOpen: 'Antippen zum Öffnen',
    openLos: 'Los öffnen',
    youGive: 'Du beschenkst',
    ideasFor: (n: number, name: string) =>
      n === 0
        ? `Ideen für ${name} ansehen`
        : n === 1
          ? `1 Idee für ${name} ansehen`
          : `${n} Ideen für ${name} ansehen`,
    cover: 'Los wieder zudecken',
    shuffling: 'Die Päckchen werden gemischt …',
    notParticipant: 'Du machst bei dieser Runde nicht mit.',
    notParticipantHint: (name: string) =>
      `Möchtest du mitmachen? Dann bitte ${name}, neu auszulosen.`,
    onlyOrganizer: (name: string) => `Nach dem Auslosen ändert nur noch ${name} etwas.`,
    over: 'Die Wichtelrunde ist vorbei.',
    whatNext: 'Wie geht es weiter?',
    keepCollecting: 'Weiter sammeln',
    keepCollectingHint: 'Die Gruppe bleibt und wird zur Freundesgruppe.',
    archive: 'Archivieren',
    archiveHint: 'Alles bleibt lesbar, ändern kann dann niemand mehr.',
    archived: 'Archiviert. Hier lässt sich nur noch lesen.',
    archivedDone: 'Gruppe archiviert',
    reopened: 'Ihr sammelt weiter',
    upcoming: (when: string) => `Wichtelrunde ${when}, noch nicht ausgelost`,
    toRound: 'Zur Wichtelrunde',
  },
  trash: {
    title: 'Papierkorb',
    hint: (days: number) => `Gelöschtes bleibt ${days} Tage hier, dann ist es weg.`,
    empty: 'Der Papierkorb ist leer.',
    deletedBy: (name: string, when: string) => `Gelöscht von ${name}, ${when}`,
    restored: 'Wiederhergestellt',
  },
  settings: {
    title: 'Einstellungen',
    group: 'Gruppe',
    groupName: 'Name der Gruppe',
    color: 'Farbe',
    people: 'Personen',
    remove: 'Entfernen',
    removeTitle: (name: string) => `${name} entfernen?`,
    removeText:
      'Einträge für andere bleiben erhalten. Einträge nur für diese Person verschwinden, ihre Kaufvermerke werden frei.',
    removed: (name: string) => `${name} ist nicht mehr dabei`,
    trash: 'Papierkorb',
    leave: 'Gruppe auf diesem Gerät verlassen',
    leaveTitle: 'Gruppe verlassen?',
    leaveText: 'Dein Profil bleibt erhalten. Mit dem Einladungslink kommst du jederzeit zurück.',
    leaveTextPending: (n: number) =>
      `Dein Profil bleibt erhalten. ${n === 1 ? 'Ein Eintrag wartet noch auf Empfang und geht verloren.' : `${n} Einträge warten noch auf Empfang und gehen verloren.`}`,
    deleteGroup: 'Gruppe löschen',
    deleteTitle: 'Gruppe wirklich löschen?',
    deleteText: 'Alle Ideen, Vorlieben und Kommentare sind dann für alle weg.',
    organizer: 'hat die Gruppe gegründet',
    noDevice: 'ohne Gerät',
    isSecured: 'gesichert',
    release: 'Freigeben',
    releaseOf: (name: string) => `Profil von ${name} freigeben`,
    releaseTitle: (name: string) => `Profil von ${name} freigeben?`,
    releaseText:
      'Danach lässt sich das Profil wieder ohne Konto wählen, zum Beispiel wenn jemand nicht mehr an die eigene E-Mail kommt.',
    released: (name: string) => `Profil von ${name} ist freigegeben`,
  },
} as const
