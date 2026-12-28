# Spezifikation: Geschenkideen-App „Psst“

Psst ist eine Web-App, in der Gruppen das ganze Jahr über Geschenkideen
füreinander sammeln. „Psst“ ist ein Arbeitstitel. Frontend und Backend sind
getrennte Programme und sprechen nur über eine REST-Schnittstelle. Zuerst
nutzen Familie und Freunde die App. Später soll sie öffentlich werden und
eine native App bekommen, die dasselbe Backend verwendet.

Das muss die App gut können, in dieser Reihenfolge:

1. Eine Beobachtung sofort festhalten, auch unterwegs mit einer Hand
   („Ben hat von der blauen Teekanne geschwärmt“).
2. Geheim halten, was andere über eine Person eintragen.
3. Doppelte und unpassende Geschenke vermeiden.
4. Wichtelpartner auslosen.

## 1. Grundsätze

- Gebaut wird in Etappen (Abschnitt 12). Eine Etappe ist fertig, wenn Tests
  ihre Abnahmepunkte belegen und Typprüfung, Linter und alle Tests fehlerfrei
  laufen.
- Was diese Spezifikation offen lässt, steht mit Begründung in
  [entscheidungen.md](entscheidungen.md).
- Code, Datenbank und Schnittstelle sind auf Englisch benannt. Alle Texte in
  der App sind deutsch, per Du und liegen gesammelt in einer Sprachdatei.

## 2. Kernregel: Geheimhaltung

Ein Profil erfährt nie, was andere für dieses Profil eingetragen haben, und
auch nicht, dass es etwas gibt. Das entscheidet das Backend. Ausblenden im
Frontend genügt nicht, weil sich Antworten im Browser mitlesen lassen.

- Welches Profil anfragt, ergibt sich immer aus Sitzung und Gruppe, nie aus
  einem mitgeschickten Wert.
- Alle Lesezugriffe auf Ideen, Vorlieben, Vetos, Kaufvermerke, Kommentare
  und Bilder laufen durch ein einziges Modul (visibility). Es schließt jede
  Idee aus, bei der das anfragende Profil Empfänger ist. Keine andere Stelle
  fragt diese Tabellen direkt ab.
- Der Abruf einer verborgenen Idee antwortet genau wie der Abruf einer Idee,
  die es nicht gibt: 404 mit gleichem Inhalt.
- Zähler, Änderungszeiten, Suche, Papierkorb und Fehlermeldungen lassen
  Einträge über das anfragende Profil ebenfalls aus. Beim eigenen Profil
  fehlt das Feld für die Anzahl der Ideen ganz.
- Anlässe mit gefeierten Personen sind für genau diese Personen unsichtbar.
  Der eigene Geburtstag fehlt also in der eigenen Terminliste.
- Bilder liefert nur das Backend aus und prüft bei jedem Abruf erneut.
  Antworten mit Daten tragen Cache-Control: no-store, Bilder private,
  no-cache mit ETag.
- Der Service Worker speichert nur die App-Hülle. Beim Profilwechsel leert
  das Frontend alle Zwischenspeicher. Warten noch Einträge auf den Versand,
  fragt es vorher nach.
- Ein Los sieht nur, wer es gezogen hat. Das gilt auch für die Person, die
  die Auslosung startet. Es gibt keine Ansicht mit allen Losen.
- Protokolle enthalten keine Titel, Notizen, Kommentare oder Namen.

Der „Spicktest“ sichert das ab. Er legt Gruppen in beiden Modi an und
versieht jeden Eintrag mit einem Markierungstext je Empfänger. Dann ruft er
als jedes Profil alle lesenden Endpunkte auf, deren Liste er aus der
OpenAPI-Beschreibung ableitet. Er schlägt fehl, sobald eine Antwort einen
Markierungstext für das eigene Profil enthält. Außerdem vergleicht er die
Antworten für ein Profil mit und ohne Einträge über dieses Profil. Sie
müssen gleich sein. Neue Endpunkte sind so automatisch dabei.

## 3. Zugang

Der Einstieg kommt ohne Konto aus und bleibt bewusst einfach:

- Die App öffnet auf „Start“. Dort stehen alle Gruppen, bei denen man dabei
  ist, dazu „Gruppe gründen“ und „Einladungscode eingeben“.
- Beim ersten Öffnen bekommt das Gerät im Hintergrund eine Gast-Anmeldung
  (Better Auth, Plugin anonymous). Sie gilt ein Jahr ab der letzten Nutzung,
  weil viele nur ein paar Mal im Jahr vorbeischauen.
- Eingeladen wird per Link /e/{code} oder durch Abtippen des Codes. Der Code
  ist zufällig, zehn Zeichen lang und ohne verwechselbare Zeichen.
- Die Einladungsseite zeigt Gruppenname und alle Personen zum Antippen, dazu
  „Ich bin neu hier“.
- Die Wahl steht in member_access. Ein Gerät kann in mehreren Gruppen sein,
  je Gruppe mit einem Profil. Mehrere Geräte dürfen dasselbe Profil nutzen.
- Nutzt schon ein anderes Gerät das Profil, fragt die App einmal nach: „Bist
  du wirklich Anna?“ Danach lässt sie den Zugang zu. Das ist so gewollt.
- Wechseln geht im Profil: „Nicht Anna? Profil wechseln“.

Ab Etappe 4 gibt es zusätzlich ein Konto:

- Anmeldung mit sechsstelligem Code per E-Mail (Plugin emailOTP), bewusst
  ohne Anmeldelink: Auf dem iPhone öffnet er Safari statt der installierten
  Web-App, und beide teilen sich keinen Speicher.
- onLinkAccount übernimmt die Zugänge des Gasts in das Konto. Better Auth
  ruft es auch auf, wenn sich ein weiteres Gerät an einem bestehenden Konto
  anmeldet. Der Gast wird danach gelöscht, also vorher alles umhängen. Hat
  das Konto in einer Gruppe schon ein Profil, behält dieses Vorrang.
- „Profil sichern“ bindet ein Profil an das Konto. Ab dann lässt es sich nur
  noch mit diesem Konto nutzen, andere Zugänge darauf erlöschen sofort.

## 4. Gruppen und Personen

Es gibt zwei Modi, technisch aber nur eine Art Gruppe:

- friends: dauerhaft, für alle Anlässe. Eine Wichtelrunde lässt sich
  jederzeit starten.
- secret_santa: beginnt mit genau einer Wichtelrunde und deren Termin. Nach
  dem Termin bietet die App „Weiter sammeln“ (wird zur Freundesgruppe) und
  „Archivieren“ (nur noch lesen) an.

Weitere Regeln:

- Jede Gruppe hat einen Namen und eine der acht Farben aus Abschnitt 11.
- Jedes Profil darf weitere Personen anlegen, etwa Kinder oder Großeltern
  ohne Gerät. Das sind normale Profile, die noch niemand gewählt hat.
- Namen sind je Gruppe eindeutig. Bei Gleichheit bittet die App um einen
  Zusatz („Anna K.“).
- Der Geburtstag ist freiwillig und besteht nur aus Tag und Monat.
- Kommt eine Person dazu, sehen alle einen kurzen Hinweis.
- Nur wer die Gruppe gegründet hat (organizer), darf sie löschen, Personen
  entfernen, den Einladungscode erneuern, neu auslosen und gesicherte
  Profile wieder freigeben.
- Wird eine Person entfernt, bleiben ihre Einträge für andere erhalten.
  Einträge nur für sie verschwinden und werden nach 30 Tagen gelöscht. Ihre
  Kaufvermerke werden frei.

## 5. Ideen und Vorlieben

- Idee (idea): konkretes Geschenk. Pflicht sind nur Titel und mindestens
  eine Person. Freiwillig sind Notiz, Link, Preis, Foto und Anlass.
- Vorliebe (preference): Hinweis ohne konkretes Geschenk, etwa „mag
  Lavendel“ oder „Schuhgröße 38“. Vorlieben stehen oben auf der Seite der
  Person. „Idee daraus machen“ öffnet das Formular mit übernommenem Text.
- Ein Eintrag kann mehreren Personen gelten, etwa einem Brautpaar. Er ist
  dann vor allen diesen Personen verborgen. Empfänger kann nicht sein, wer
  den Eintrag angelegt, geändert, kommentiert oder mit Veto versehen hat.
- Bearbeiten und löschen darf jedes Profil, das den Eintrag sieht. Die App
  zeigt, wer zuletzt geändert hat. Gelöschtes lässt sich 30 Tage lang
  wiederherstellen.
- Gleichzeitiges Bearbeiten erkennt das Backend an einer Versionsnummer und
  antwortet mit 409. Die App zeigt dann beide Fassungen zur Auswahl.
- Veto: Grund „hat schon“ (already_has) oder „passt nicht“ (does_not_fit),
  auf Wunsch mit Notiz, immer mit Namen. Die Idee rutscht ans Ende und ist
  durchgestrichen, bleibt aber sichtbar, damit sie niemand noch einmal
  einträgt. Kaufen geht nach einer Rückfrage trotzdem. Zurücknehmen kann ein
  Veto nur, wer es gesetzt hat.
- Gekauft: höchstens ein Vermerk je Idee, auch wenn zwei Personen im selben
  Moment tippen. Zurücknehmen kann ihn nur, wer ihn gesetzt hat.
- Der Kaufvermerk zeigt den Namen („Mila kauft“). Er ist anonym
  („vergeben“), wenn die Gruppe im Modus secret_santa ist oder die kaufende
  Person den Empfänger in einer laufenden Wichtelrunde gezogen hat, denn
  sonst verrät er das Los. Die Antwort enthält dann weder Name noch ID, nur
  ein Kennzeichen für den eigenen Vermerk. Ein anonymer Vermerk bleibt
  anonym.
- Ein Kaufvermerk ändert weder „zuletzt geändert“ noch die Versionsnummer.
- Verschenkt: Wer gekauft hat, tippt nach dem Anlass auf „Verschenkt“. Die
  Idee wandert mit Jahr in die Liste „Schon verschenkt“.
- Kommentare gehören zur Idee. Eigene lassen sich ändern und löschen.

## 6. Schnelles Festhalten, der wichtigste Ablauf

- Ein großer Plus-Knopf ist auf jeder Seite erreichbar. Er öffnet „Was ist
  dir aufgefallen?“ mit dem Cursor im Textfeld. Außerhalb einer Gruppe ist
  die zuletzt benutzte vorgewählt, andere lassen sich antippen.
- Personen erscheinen als Päckchen, zuletzt benutzte zuerst. Antippen wählt
  aus, noch einmal antippen wählt ab, mehrere sind erlaubt. Auf der Seite
  einer Person ist diese schon ausgewählt.
- Darunter liegen der Umschalter Idee/Vorliebe, Foto und Link. Eine Adresse
  im Textfeld erkennt die App von selbst als Link.
- Vom Öffnen bis zum Speichern reichen drei Tipper plus Text.
- Der Knopf sagt, was passiert: „Für Ben speichern“. Danach folgt kurz „Für
  Ben gespeichert“ mit „Ändern“, falls die falsche Person gewählt war.
- „Schon notiert für Ben“ zeigt beim Tippen ähnliche Einträge, auch solche
  mit Veto und schon Verschenktes.
- Ohne Empfang landet der Eintrag in IndexedDB und trägt den Hinweis „wartet
  auf Empfang“. Die App sendet ihn beim nächsten Öffnen oder sobald das Netz
  zurück ist, denn Hintergrund-Synchronisierung gibt es auf dem iPhone
  nicht. Das Gerät vergibt die ID (UUID), damit nichts doppelt ankommt.
- Fotos verkleinert der Browser auf höchstens 1600 Pixel. Das Backend
  kodiert sie neu und entfernt alle Metadaten, auch den Aufnahmeort.
- Link-Vorschau: Das Backend liest Titel und Bild aus den Open-Graph-Angaben
  und speichert das Bild selbst. Manche Shops sperren automatische Abrufe.
  Dann bleibt der Link mit dem Namen der Website stehen, ohne Fehlermeldung.
- Der Abruf fremder Seiten ist abgesichert: nur http und https, keine
  internen Adressen, höchstens drei Weiterleitungen, fünf Sekunden, zwei
  Megabyte für Seiten und fünf für Bilder. Geprüft wird die aufgelöste
  IP-Adresse, zu der die Verbindung dann auch wirklich geht, und zwar nach
  jeder Weiterleitung neu.

## 7. Anlässe

- Arten: birthday, christmas, wedding, secret_santa, other. Geburtstage
  berechnet das Backend jedes Jahr aus den Profilen, ohne sie zu speichern.
  Der 29. Februar zählt in Jahren ohne Schalttag als 28. Februar.
- Ein Anlass hat Titel, Datum und auf Wunsch gefeierte Personen. Ohne
  Angabe gilt er für alle.
- Die Gruppenseite zeigt oben den nächsten Anlass, eine eigene Seite alle
  kommenden nach Datum.
- Die Seite eines Anlasses zeigt die gefeierten Personen mit ihren offenen
  Ideen, passend zugeordnete zuerst.
- Termine sind reine Kalendertage in der Zeitzone Europe/Berlin.

## 8. Wichtelrunde

- Angaben: Termin, auf Wunsch Budget, mindestens drei Teilnehmende und
  Ausschlüsse als Paare, die in beide Richtungen gelten. Anlegen und
  erstmals auslosen darf jedes Profil. Je Gruppe läuft höchstens eine
  Runde, und zwar von der Auslosung bis zum Ende des Termins.
- Jede Person zieht genau eine andere, wird genau einmal gezogen und nie von
  jemandem aus einem gemeinsamen Ausschluss.
- Das Backend lost mit crypto.randomInt: zufällig mischen, bis alle Regeln
  passen, höchstens 1.000 Versuche. Danach entscheidet ein bipartites
  Matching (Kuhn), ob es eine Lösung gibt, und liefert sie.
- Geht es nicht auf, sagt die App das schon beim Festlegen der Ausschlüsse:
  „So geht es nicht auf. Nimm einen Ausschluss heraus.“
- Nach der Auslosung wartet auf jede teilnehmende Person ein Päckchen.
  Antippen öffnet es und zeigt Name, Budget, Termin und den Weg zu den
  Ideen. „Los wieder zudecken“ verbirgt alles.
- Für Personen ohne Gerät wählt jemand deren Profil und schaut nach. Dafür
  braucht es keine eigene Funktion.
- Kommt jemand dazu oder springt ab, lost der organizer neu aus. Alle Lose
  verfallen, alle sehen den Hinweis „Es wurde neu ausgelost“.

## 9. Datenmodell (PostgreSQL)

IDs sind UUIDs, Zeitpunkte timestamptz, Termine date. Dazu kommen die
Tabellen von Better Auth (user, session, account, verification).

groups             id, name, mode, color, invite_code (eindeutig),
                   archived_at, created_at
members            id, group_id, name, birth_day, birth_month, role,
                   account_user_id, removed_at, created_at
member_access      user_id, group_id, member_id, last_used_at
                   (eindeutig je user_id und group_id)
ideas              id, group_id, kind, title, note, url, price_cents,
                   image_id, occasion_id, created_by, updated_by,
                   version, given_at, deleted_at, created_at, updated_at
idea_recipients    idea_id, member_id
vetoes             idea_id, member_id, reason, note, created_at
claims             idea_id (Primärschlüssel), member_id, is_anonymous,
                   created_at
comments           id, idea_id, member_id, text, edited_at, created_at
occasions          id, group_id, type, title, date, budget_cents,
                   created_by, created_at
occasion_people    occasion_id, member_id
draw_participants  occasion_id, member_id
draw_exclusions    occasion_id, member_a, member_b
draw_assignments   occasion_id, giver_id, recipient_id, opened_at
images             id, group_id, storage_key, width, height, created_by,
                   created_at
link_previews      url, title, image_url, status, fetched_at

Was die Datenbank selbst prüfen kann, sichert sie auch ab: Fremdschlüssel,
eindeutige Schlüssel, giver_id und recipient_id je Anlass eindeutig und nie
gleich.

## 10. Technik

Versionen mit Stand 21.12.2026.

- Gemeinsam: TypeScript 7.1, Zod 4.6, pnpm-Workspace, Biome 2.6 für Linter
  und Formatierung. typescript-eslint und openapi-typescript unterstützten
  TypeScript 7 zu diesem Zeitpunkt noch nicht.
- Frontend (apps/web): React 19.3, Vite 8.4, TanStack Router 1 und Query 5,
  Tailwind CSS 4.3, React Aria Components 1, Motion 15, vite-plugin-pwa 2.
  Reine Browser-App ohne eigene Serverlogik, damit sie sich später mit
  Capacitor für die App-Stores verpacken lässt.
- Backend (apps/api): Node.js 26 LTS, Hono 5 mit @hono/zod-openapi 1.6,
  Drizzle ORM 0.45, PostgreSQL 18, Better Auth 1.7, sharp 0.35.
- Vertrag (packages/contract): Zod-Schemas für alle Ein- und Ausgaben. Das
  Frontend nutzt den typisierten Hono-Client und importiert vom Backend nur
  Typen. Die OpenAPI-Beschreibung liegt unter /api/openapi.json.
- Tests: Vitest 5 gegen eine echte PostgreSQL-Datenbank in Docker,
  fast-check 5 für die Auslosung, Playwright 1.66 für ganze Abläufe.
- Aktualität: Ansichten laden beim Zurückkehren und alle 30 Sekunden neu.
  WebSockets sind nicht nötig.
- Fehler folgen RFC 9457 (application/problem+json). Der deutsche Text sagt,
  was zu tun ist.
- Sicherheit: Sitzung als Cookie (HttpOnly, Secure, SameSite=Lax), Backend
  unter /api auf derselben Domain, Prüfung der Herkunft bei schreibenden
  Anfragen, Content-Security-Policy, Ratenbegrenzung für Einladungscodes,
  E-Mail-Codes, Link-Vorschau und Uploads.
- Betrieb: Docker Compose mit Caddy (liefert das Frontend aus, leitet /api
  weiter, besorgt HTTPS), Backend und PostgreSQL. Bilder liegen in einem
  Volume hinter einer Speicherklasse, die sich später gegen S3 tauschen
  lässt. Dazu jede Nacht ein Backup von Datenbank und Bildern samt
  getesteter Anleitung zum Zurückspielen.
- Entwicklung: Ein Befehl startet alles, ein zweiter legt die Beispielgruppe
  „Familie Keller“ mit Anna, Ben, Jörg, Mila und Oma Käthe an.
- GitHub Actions prüft Typen, Linter und Tests bei jedem Push.

Endpunkte im Überblick (vollständig unter /api/openapi.json):

GET/POST           /groups
GET/PATCH/DELETE   /groups/{id}
POST               /groups/{id}/invite-code     Code erneuern
GET                /invites/{code}              Name, Modus, Personen
POST               /invites/{code}/join         Profil wählen, anlegen
POST               /groups/{id}/members
PATCH/DELETE       /members/{id}
POST               /members/{id}/secure         Etappe 4
POST               /members/{id}/release        Etappe 4
GET                /members/{id}/ideas          eigenes Profil: 404
POST               /groups/{id}/ideas
GET/PATCH/DELETE   /ideas/{id}
POST               /ideas/{id}/restore
PUT/DELETE         /ideas/{id}/veto
PUT/DELETE         /ideas/{id}/claim
POST               /ideas/{id}/given
GET/POST           /ideas/{id}/comments
GET                /ideas/{id}/image
POST               /images, /link-previews
GET/POST           /groups/{id}/occasions
PUT                /occasions/{id}/exclusions
POST               /occasions/{id}/draw
GET                /occasions/{id}/my-draw

## 11. Design

Warm und verspielt, aber für Erwachsene. Leitmotiv: Jede Person ist ein
Geschenkpäckchen. Alle lassen sich öffnen, nur das eigene bleibt zu. So
versteht man die Kernregel ohne Erklärung. Bei Fragen zum Aussehen gelten die
Entwürfe in [entwuerfe/](entwuerfe).

- Päckchen sind eine eigene SVG-Komponente: Korpus und Deckel in der
  Gruppenfarbe, Schleife in einer eigenen Farbe je Person, Anhänger mit dem
  Anfangsbuchstaben.
- Das eigene Päckchen ist weiß mit farbiger Kontur, kreuzweise verschnürt
  und trägt „Du“. Darunter steht „Deins, bleibt zu“. Beim Antippen wackelt
  es kurz und öffnet das eigene Profil.
- Alles behält seinen Platz. Die untere Leiste ist auf jeder Seite gleich:
  Start · Plus · Profil. Der Kopf einer Gruppe ist auf allen ihren Seiten
  gleich: Name, Knopf „Einladen“, nächster Anlass und die Reiter Personen,
  Anlässe, Einstellungen. Unterseiten haben oben links einen Weg zurück.
- Farbe und Muster haben getrennte Aufgaben. Die Farbe kommt von der Gruppe
  (Kopfbereich, Knöpfe, Päckchen). Das Muster im Kopfbereich kommt vom
  nächsten Anlass: Konfetti beim Geburtstag, Sterne beim Wichteln,
  Tannenzweige an Weihnachten, Girlanden bei Hochzeiten, sonst ruhige
  Punkte. Muster laufen nie hinter Text.

Gruppenfarben (hell / dunkel):

raspberry  #C2255C / #FF8FB3     fir        #1B6E52 / #79D3AE
tangerine  #B84A00 / #FFB066     lagoon     #0B6E86 / #74CFE4
honey      #F5BE2E / #F6CB52     blueberry  #4450B8 / #A9B3FF
pistachio  #4B7A1E / #B5DB7A     plum       #8436A8 / #DDA2F5

- Hell: Schrift #33203A, leise Schrift #6E5A73, Flächen weiß. Der Grund ist
  Weiß mit 7 % Gruppenfarbe (color-mix in oklab). Auf der Gruppenfarbe steht
  weiße Schrift. Ausnahme honey: dort steht #33203A auf Gelb, für Text und
  Linien gilt #7D5800.
- Dunkel: Grund #1D1424, Flächen #2A1E33, Linien #43324D, Schrift #FBEFF3,
  leise Schrift #BFA9C4. Auf der Gruppenfarbe steht #1D1424. Der Modus folgt
  dem Gerät und lässt sich umschalten.
- Veto: Stempel, leicht gedreht, #A61E1E hell, #FF9C94 dunkel. Gekauft:
  gefülltes Schild in fir.
- Schrift: Bagel Fat One nur ab 24 Pixeln (Namen, Überschriften, Los),
  Figtree für alles andere, nie unter 14 Pixeln. Beide über Fontsource
  selbst ausliefern.
- Form: abgestufte Rundungen (Plus-Knopf 30, Textfeld 22, Knopf 20,
  Auswahlfeld 14), keine Schatten, Flächen trennen sich durch Farbe. Der
  Kopfbereich endet in einer Wellenkante. Listen sind Zeilen, keine
  Kartenstapel.
- Bewegung nur als Antwort auf eine Handlung. Die große Ausnahme ist das
  Auslosen: Päckchen mischen sich, eines springt auf, der Name erscheint.
  Bei prefers-reduced-motion erscheint der Name ohne Bewegung.
- Texte: kurz und konkret. Die App kennt kein Geschlecht, also ohne „er“ und
  „sie“ formulieren („hat Ben schon“). Leere Seiten laden zum Handeln ein:
  „Noch nichts für Jörg notiert. Was ist dir aufgefallen?“
- Gestaltet ist zuerst für 360 Pixel Breite. Am Computer stehen Personenliste und
  Personenseite nebeneinander.
- Bedienbar mit Tastatur und Screenreader, sichtbarer Fokus, Tippflächen ab
  44 Pixeln, Kontrast mindestens 4,5:1.

## 12. Etappen und Abnahme

Etappe 1, Kern: Freundesgruppen, Einladung, Profilwahl, Personen ohne Gerät,
Ideen und Vorlieben als Text, mehrere Empfänger, Bearbeiten, Papierkorb,
Veto, Gekauft, Verschenkt, Kommentare, Gruppenfarben, Dunkelmodus.
- Drei Browser treten per Link bei, sammeln gemeinsam und sehen Änderungen
  der anderen nach spätestens 30 Sekunden.
- Der Spicktest läuft für alle Endpunkte fehlerfrei.
- Zwei gleichzeitige Kaufvermerke ergeben genau einen.
- Eine Idee für zwei Personen ist vor beiden verborgen.

Etappe 2, schnelles Sammeln: Foto, Link-Vorschau, Einträge ohne Empfang,
ähnliche Einträge beim Tippen, Symbol auf dem Startbildschirm.
- Drei Tipper plus Text reichen, Playwright zählt mit.
- Ein ohne Netz gespeicherter Eintrag kommt später genau einmal an.
- Ein Foto mit Standortdaten liegt ohne Metadaten auf dem Server.
- Link-Vorschauen auf interne Adressen werden abgelehnt.

Etappe 3, Anlässe und Wichteln: Geburtstage, eigene Anlässe, Muster je
Anlass, Wichtelgruppen, Wichtelrunden, Ausschlüsse, Auslosung mit Animation.
- 1.000 zufällige Runden mit 3 bis 40 Personen verletzen keine Regel,
  unlösbare Fälle meldet die App vorab.
- Kein Profil kann ein fremdes Los abrufen, auch der organizer nicht.
- Kaufvermerke verraten beim Wichteln keinen Namen, auch nicht in der
  rohen Antwort der Schnittstelle.

Etappe 4, Konto: E-Mail-Code, Profil sichern, mehrere Geräte, Freigabe durch
den organizer.
- Ein gesichertes Profil ist ohne Anmeldung nicht wählbar, bisherige
  Gast-Zugänge darauf sind sofort beendet.
- Nach der Anmeldung auf einem zweiten Gerät sind alle eigenen Gruppen da.
- Konto löschen entfernt die E-Mail-Adresse und gibt die Profile frei.

Etappe 5 ist noch nicht gebaut, bleibt aber möglich: öffentliche Nutzung mit
Impressum, Datenschutzerklärung, Datenexport und Meldefunktion, die
Gruppeneinstellung „nur mit Konto“ und eine native App.

## 13. Bewusst nicht dabei

Teilen aus anderen Apps, selbst gebaute Charaktere, Push-Nachrichten, Chat,
eigene Wunschlisten (niemand trägt etwas für sich selbst ein), Werbung,
Shop-Anbindung, mehrere Backend-Dienste.
