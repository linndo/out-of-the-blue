# Entscheidungen

Kleine Entscheidungen, die die Spezifikation offen lässt. Neueste unten.

## Vor Etappe 1

### Geheimhaltung und Datenmodell

1. **Wer mitgewirkt hat, kann nicht Empfänger werden.** Die Spezifikation
   verbietet als Empfänger alle, die einen Eintrag angelegt, geändert,
   kommentiert oder mit Veto versehen haben. `updated_by` merkt sich aber nur
   die letzte Änderung. Deshalb gibt es zusätzlich die Tabelle
   `idea_contributors (idea_id, member_id)`. Wer einen Kaufvermerk setzt, wird
   dort auch eingetragen, denn wer kauft, kennt die Idee.
2. **Zugriff auf geheime Tabellen erzwingt der Linter.** Die Tabellenobjekte
   für `ideas`, `idea_recipients`, `idea_contributors`, `vetoes`, `claims`,
   `comments` und `images` darf nur `apps/api/src/visibility/` importieren
   (Biome `noRestrictedImports` mit Ausnahme für diesen Ordner). Auch
   schreibende Zugriffe liegen dort, damit jede Änderung vorher die
   Sichtbarkeit prüft.
3. **Spicktest je Etappe.** In Etappe 1 deckt er Freundesgruppen ab. Den
   Modus secret_santa nimmt er in Etappe 3 auf, sobald es ihn gibt. Die
   Spalte `groups.mode` gibt es von Anfang an.
4. **IDs.** Der Server vergibt UUIDv7 (`uuidv7()` aus PostgreSQL 18, nach
   Zeit sortierbar). Geräte vergeben ab Etappe 2 UUIDv4
   (`crypto.randomUUID()`). Beides sind gültige UUIDs.

### Gruppen und Personen

5. **Profile bearbeiten** (Name, Geburtstag) darf jedes Profil der Gruppe,
   wie bei Ideen. Entfernen darf nur der organizer. Der organizer kann sich
   nicht selbst entfernen.
6. **Gruppe verlassen.** Ein Gerät kann eine Gruppe verlassen. Dabei
   verschwindet nur sein Eintrag in `member_access`, das Profil bleibt.

### Technik

7. **Datenbanktreiber:** node-postgres (`pg`). Better Auth und Drizzle
   unterstützen ihn beide.
8. **Secure-Cookie nur über HTTPS.** In der Entwicklung läuft alles über
   `http://localhost` (Vite leitet `/api` weiter). WebKit in Playwright nimmt
   dort keine Secure-Cookies an. Das Flag hängt deshalb an der Basis-URL: Im
   Betrieb mit Caddy und HTTPS ist es immer gesetzt.
9. **Ratenbegrenzung und Aufräumjobs laufen im Backend-Prozess** (im
   Speicher bzw. per Zeitgeber), also ohne zusätzlichen Dienst (Abschnitt 13).
   Bei mehreren Backend-Instanzen müsste man das später umstellen.

### Aussehen (aus den Entwürfen in `docs/entwuerfe/`)

10. **Farbnamen in der App:** Himbeere, Mandarine, Honig, Pistazie, Tanne,
    Lagune, Blaubeere, Pflaume. Im Code heißen sie wie in der Spezifikation.
11. **Schleifenfarben:** Eine Schleife nimmt eine der anderen sieben
    Gruppenfarben, und zwar in der Variante des jeweils anderen Modus: Im
    hellen Modus sind Schleifen pastellig, im dunklen kräftig, so wie in den
    Entwürfen. Wer welche Farbe bekommt, ergibt sich fest aus der Reihenfolge,
    in der die Profile angelegt wurden. Entfernte Profile zählen dabei mit,
    damit sich keine Farbe verschiebt. Eine eigene Spalte ist dafür nicht
    nötig.
12. **Deckel** = Korpusfarbe, etwas aufgehellt (`color-mix` mit Weiß).
13. **Anhänger-Buchstabe:** Der erste Buchstabe des Namens. Wörter wie
    „Oma“, „Opa“, „Tante“ und „Onkel“ am Anfang werden übersprungen, so wird
    „Oma Käthe“ zu „K“ wie im Entwurf.
14. **Personenseite der Gruppe:** Ein Raster aus Päckchen, drei je Zeile bei
    360 px. Das eigene steht als „Deins / bleibt zu“ darin, am Ende kommt
    „Person hinzufügen“. Die übrigen Listen (Ideen, Kommentare, Papierkorb)
    sind Zeilen.
15. **Untere Leiste:** „Gruppe“ · Plus-Knopf · „Anlässe“. Bis Etappe 3 steht
    rechts statt „Anlässe“ der Eintrag „Einstellungen“.

## Während Etappe 1

### Geheimhaltung und Daten

16. **Empfänger ist nie Mitwirkender, auch in der Datenbank.** Ein Trigger
    (`drizzle/0001_recipient_not_contributor.sql`) lehnt ab, wenn ein Profil
    zugleich Empfänger und Mitwirkender derselben Idee wäre. Die API prüft
    das vorher und antwortet mit einer verständlichen Meldung.
17. **Verweise bleiben in der Gruppe.** Verknüpfungstabellen tragen
    zusätzlich `group_id`; zusammengesetzte Fremdschlüssel
    `(member_id, group_id)` verhindern, dass eine Idee auf ein Profil einer
    fremden Gruppe zeigt.
18. **Was die Version einer Idee erhöht:** Bearbeiten, Löschen und
    Wiederherstellen. Veto, Kaufvermerk, „verschenkt“ und Kommentare ändern
    weder Version noch „zuletzt bearbeitet von“, damit sie keine
    Bearbeitungskonflikte auslösen.
19. **„Doch nicht kaufen“ nimmt auch „verschenkt“ zurück.**
20. **Aus Idee wird keine Vorliebe, solange jemand sie kauft oder sie
    verschenkt ist.** Sonst verschwände ein Kaufvermerk unbemerkt.
21. **Einträge ohne verbliebene Empfänger** (alle entfernt) verschwinden
    sofort aus allen Ansichten und werden nach 30 Tagen gelöscht, wie der
    Papierkorb.
22. **„Offene Ideen“ auf einem Päckchen** zählt Ideen, die weder verschenkt
    noch gelöscht sind und kein Veto haben. Vorlieben zählen nicht mit.
23. **Doppelt senden legt nichts doppelt an.** Das Gerät vergibt die ID einer
    neuen Idee; kommt dieselbe ID noch einmal vom selben Profil, antwortet
    die API mit der vorhandenen Idee (200 statt 201).

### Schnittstelle

24. **Alle Texte in `packages/contract/src/de.ts`.** API und Web nutzen
    dieselbe Datei; Fehlermeldungen der API (Problem Details mit `code`)
    stehen dort ebenfalls auf Deutsch.
25. **Löschen antwortet mit 204 ohne Inhalt.** In der Routendefinition steht
    die 204-Antwort direkt, nicht über ein zusammengesetztes Objekt, sonst
    verliert der typisierte Client die Methode.
26. **Gruppe verlassen:** `DELETE /api/groups/{id}/access` löscht nur den
    Zugang dieses Geräts; das Profil bleibt.
27. **Profil wechseln** nutzt denselben Weg wie der Beitritt
    (`POST /api/invites/{code}/join`) und ersetzt den Zugang des Geräts.
28. **„Neu dabei“-Hinweis** rechnet das Frontend aus: Es merkt sich im
    Gerät, welche Profile es schon gesehen hat. Die API braucht dafür nichts.

### Technik

29. **Kein Build-Schritt fürs Backend.** Node 26 führt TypeScript direkt
    aus (Typen werden entfernt). Deshalb `erasableSyntaxOnly` und Importe mit
    `.ts`-Endung.
30. **Ende-zu-Ende-Tests auf eigenen Ports** (API 3100, Web 5174) und eigener
    Datenbank `psst_e2e`, damit sie neben `pnpm dev` laufen. Einer der drei
    Browser ist WebKit in iPhone-Größe.
31. **Seed über die echten Endpunkte.** `pnpm seed` ruft die App im Prozess
    auf, so gelten alle Regeln. Danach löscht es seine Gast-Konten, damit
    alle Profile frei sind und sich über den Link übernehmen lassen.
32. **Schriften nur mit lateinischen Zeichen** (latin, latin-ext). Die
    koreanischen Teile von Bagel Fat One hätten das CSS verfünffacht.

## Etappe 2

### Fotos

33. **Fotos liegen als WebP auf der Platte** unter `<Gruppe>/<Bild>.webp`
    (Ordner `STORAGE_DIR`, Standard `apps/api/storage`). Das Backend kodiert
    jedes Bild mit sharp neu (gedreht nach EXIF, höchstens 1600 px, Qualität
    80) und schreibt dabei keine Metadaten. Gruppe löschen löscht den Ordner.
34. **Bilder sind geheim wie Ideen** (`images` in `visibility/`). Sichtbar ist
    ein Bild über eine sichtbare Idee oder, solange es an keiner hängt, nur
    für die Person, die es hochgeladen hat. Sonst 404, byte-gleich mit „gibt
    es nicht“. Auslieferung mit `private, no-cache` und ETag = Bild-ID; 304
    erst nach der Prüfung.
35. **Das Gerät vergibt die Bild-ID**, das Hochladen ist damit wiederholbar.
    Nicht verwendete Bilder räumt der Server nach einem Tag weg.
36. **Hochladen höchstens 10 MB**, nur JPEG, PNG, WebP. Je Profil 120 Uploads
    und 60 Link-Vorschauen in 15 Minuten.

### Link-Vorschau

37. **Vorschauen werden zwischengespeichert** (`link_previews`, je Adresse):
    gelungene 7 Tage, blockierte oder gescheiterte 1 Tag. Das Vorschaubild
    wird als normales Bild der Gruppe gespeichert, nie direkt vom Shop geladen.
38. **Eigener kleiner HTML-Leser** statt Bibliothek: nur `<head>`, Open Graph,
    Twitter und `<title>`, Zeichensatz aus Header oder Meta-Tag.
39. **Abrufregeln:** Nur Ports 80, 443, 8080, 8443 (oder keiner). Löst ein
    Name auch nur auf eine interne Adresse auf, wird abgelehnt. IPv6 nur aus
    dem öffentlichen Bereich 2000::/3 ohne Dokumentations-, Teredo- und
    6to4-Netze. Die Verbindung geht an genau die geprüfte Adresse; jede
    Weiterleitung wird neu geprüft. Interne Ziele: 422 `url_not_allowed`.
    Alles andere, was scheitert: 200 mit dem Namen der Website, ohne Fehler.
40. **Adresse im Textfeld:** Eingefügt wird sie sofort zum Link, getippt erst,
    wenn danach etwas kommt (Leerzeichen, neue Zeile). Steht sie beim
    Speichern noch am Ende, wird sie dann zum Link. Auch „www.…“ ohne
    `https://` zählt.

### Ohne Empfang

41. **Jeder neue Eintrag geht über die Ablage im Gerät** (IndexedDB, eigener
    kleiner Zugriff statt Bibliothek), auch mit Netz: erst sichern, dann
    senden. Das Gerät vergibt Ideen- und Bild-ID; das Backend legt bei
    Wiederholung nichts doppelt an. Gesendet wird beim Öffnen, wenn das Netz
    zurückkommt, beim Zurückkehren in die App und alle 30 Sekunden.
42. **Gemerkte Einträge gehören zum Profil**, unter dem sie entstanden. Hat
    das Gerät inzwischen ein anderes Profil, werden sie verworfen, nie unter
    dem neuen Namen gesendet. Lehnt das Backend einen Eintrag ab, bleibt er
    mit „Nicht gesendet“ und „Verwerfen“ stehen.
43. **Die Gruppe wird im Gerät gemerkt** (localStorage, je Gruppe), damit die
    App ohne Netz mit dem letzten Stand öffnet. Ideenlisten und Bilder hält
    das Gerät nicht vor; ohne Netz steht statt des Bilds eine ruhige Fläche.

### Ähnliche Einträge

44. **„Schon notiert“ rechnet das Frontend aus** aus den Ideen, die es für
    die gewählten Personen ohnehin laden darf, plus wartenden Einträgen.
    Wörter ab drei Buchstaben, gleicher Wortanfang oder Teil eines
    zusammengesetzten Worts ab vier Buchstaben; Umlaute und Großschreibung
    egal. Keine neue API, also nichts, was Geheimes verraten könnte.

### Symbol auf dem Startbildschirm

45. **vite-plugin-pwa mit Workbox (generateSW).** Vorgehalten wird nur die App
    selbst; `/api` ist ausgenommen (Daten `no-store`, Bilder privat). Neue
    Fassungen übernehmen sofort (`autoUpdate`, `clientsClaim`).
46. **Der Service Worker läuft nur im gebauten Stand,** nicht in `pnpm dev`.
    Zum Ausprobieren: `pnpm preview` (baut und startet auf Port 4173). Die
    Ende-zu-Ende-Tests laufen deshalb gegen den gebauten Stand.
47. **Symbole einmalig aus dem Favicon erzeugt** (192, 512, maskierbar 512,
    Apple 180) und als PNG eingecheckt. Getestet wird vorerst nur am PC
    (Chrome auf localhost); am Telefon mit dem echten Server.

## Etappe 3

### Anlässe

48. **Geburtstage kommen ohne ID und Titel** (`id: null`, `title: null`).
    Das Frontend schreibt „Bens Geburtstag“. Geburtstage haben keine eigene
    Seite, sondern führen zur Person. Wer entfernt wurde, hat keinen mehr.
49. **Gefeierte Personen:** Wer einen Anlass anlegt oder ändert, kann sich
    nicht selbst eintragen (`celebrated_is_self`) und auch nicht das Profil,
    das ihn angelegt hat (`celebrated_is_creator`). Sonst wäre der Anlass für
    genau dieses Profil plötzlich weg. Wichtelrunden haben keine gefeierten
    Personen (`invalid_people`).
50. **Ideen einem Anlass zuordnen** geht nur mit sichtbaren Anlässen, sonst
    422 `invalid_occasion`, gleich wie bei einer unbekannten ID. Sieht ein
    Profil den Anlass nicht, steht in der Idee `occasion: null`. Wird ein
    Anlass gelöscht, verlieren die Ideen nur die Zuordnung. Das Frontend
    schickt `occasionId` beim Bearbeiten nur, wenn sie sich geändert hat,
    damit eine unsichtbare Zuordnung nicht nebenbei verloren geht.
51. **Offene Ideen** auf der Seite eines Anlasses: nicht verschenkt und ohne
    Veto, wie beim Zähler auf den Päckchen. Gekaufte bleiben mit Vermerk
    stehen, damit niemand doppelt kauft. Je Person fünf, passend zugeordnete
    zuerst, der Rest über „weitere Ideen“.
52. **Muster im Kopf** sind SVG-Kacheln in Bändern oben, unten und rechts.
    Titel und Untertitel nehmen höchstens drei Viertel der Breite ein, so
    liegt nie ein Muster hinter Text. Unterseiten zeigen nur das rechte Band.
    Ohne kommenden Anlass: ruhige Punkte.
53. **Vergangene Anlässe** der letzten zwölf Monate stehen unter „Vorbei“,
    neueste zuerst.
54. **Die Uhr ist austauschbar** (`Deps.clock`), damit Tests Termine,
    Tagesgrenzen in Europe/Berlin und Schaltjahre festlegen können.

### Wichteln

55. **Eine Runde zur Zeit:** Je Gruppe gibt es höchstens eine kommende
    Runde, ausgelost oder nicht (Sperre auf der Gruppenzeile, sonst 409
    `round_exists`). Das ist etwas strenger als die Spezifikation und
    vermeidet zwei offene Runden nebeneinander. Termine in der Vergangenheit
    und Auslosen nach dem Termin: 409 `round_over`.
56. **Teilnehmende:** Anfangs alle aktiven Personen, auch solche ohne Gerät.
    Im Modus secret_santa kommen Neue automatisch in die noch nicht
    ausgeloste Runde. Vor dem Auslosen darf jedes Profil Teilnehmende und
    Ausschlüsse ändern. Danach ändert nur die Gründung etwas: Titel, Termin
    und Budget direkt, Teilnehmende und Ausschlüsse nur über „Neu auslosen“
    (sonst 409 `already_drawn`).
57. **Ob es aufgeht, wird bei jeder Änderung geprüft** (ab drei Personen),
    sonst 422 `draw_impossible` mit dem Satz aus der Spezifikation. Das
    Frontend nutzt dieselbe Prüfung (`canDraw` aus dem Vertrag) schon beim
    Auswählen und lässt einen unmöglichen Ausschluss gar nicht erst zu.
58. **Auslosen:** bis zu 1.000 Mischversuche (Fisher-Yates mit
    `crypto.randomInt`), danach Kuhn-Matching in zufälliger Reihenfolge.
    Die Ausschlüsse werden je Auslosung einmal aufbereitet, nicht je Versuch.
59. **Neu auslosen** erhöht `draw_count`. Alle Lose verfallen, auch
    „geöffnet“ beginnt neu. Das Frontend merkt sich je Runde den zuletzt
    gesehenen Stand (localStorage `psst.draws.<Gruppe>`) und zeigt daraus
    „Es wurde neu ausgelost“. „Gruppe vergessen“ löscht auch das.
60. **Anonyme Kaufvermerke machen nicht zu Mitwirkenden** (Änderung zu 1).
    Sonst verriete die Prüfung der Empfänger, wer gekauft hat. Nach dem
    Zurücknehmen bleibt keine Spur.
61. **„Weiter sammeln“ und „Archivieren“** darf jedes Profil. Eine
    archivierte Gruppe ist schreibgeschützt (403 `group_archived`).
    `mode: 'friends'` oder `archived: false` öffnet sie wieder.
62. **Neue Wichtelgruppe:** Die Runde heißt „Wichteln“. Termin und Budget
    kommen aus dem Formular zum Gründen.
63. **Weitere geheime Tabellen:** `occasions`, `occasion_people`,
    `draw_participants`, `draw_exclusions` und `draw_assignments` liest und
    schreibt nur `visibility/` (Biome-Regel wie bei 2). Die Welt des
    Spicktests hat jetzt eine ausgeloste Wichtelgruppe, Anlässe mit dem
    prüfenden Gerät als gefeierter Person und Ideen, die solchen Anlässen
    zugeordnet sind.
64. **fast-check** (nur Entwicklung) erzeugt die 1.000 Zufallsrunden. Die
    Regelprüfung und das Matching im Test sind eigener Code, unabhängig von
    dem der App, dazu ein Vergleich mit Ausprobieren aller Möglichkeiten bis
    sieben Personen.

### Oberfläche und Technik

65. **Einstellungen über das eigene Päckchen** („Deins, bleibt zu“). Die
    untere Leiste zeigt wie im Entwurf „Gruppe · + · Anlässe“, die aktive
    Seite dunkel.
66. **Profilwechsel mit wartenden Einträgen** fragt vorher („Trotzdem
    wechseln“). Beim Verlassen der Gruppe nennt die Rückfrage die Zahl der
    wartenden Einträge.
67. **Änderungen ohne Felder** (PATCH mit leerem Inhalt) antworten mit dem
    unveränderten Stand statt mit einem Fehler 500.
68. **Ende-zu-Ende-Tests bauen nach `dist-e2e`** und starten mit
    `--bypass-lock` (Ergänzung zu 30). So bleibt ein laufendes
    `pnpm preview` (Ordner `dist`, Port 4173) unberührt.

## Etappe 4

### Anmelden

69. **E-Mail-Anbieter noch offen.** `mailer.ts` ist austauschbar. In der Entwicklung steht der Code im Terminal, im Betrieb
    antwortet der Versand mit 503 `mail_unavailable`, bis ein Anbieter
    gewählt ist. Codes landen im Betrieb nie im Protokoll.
70. **Eigene Endpunkte `/api/account`** vor Better Auth, mit deutschen
    Fehlern. Von `/api/auth/*` sind nur Gast-Anmeldung und Sitzung
    erreichbar. Wir verschicken selbst, weil Better Auth Fehler beim Versand
    verschluckt und samt Adresse protokollieren könnte.
71. **Code:** sechs Ziffern, zehn Minuten gültig, drei Versuche, nur als
    Prüfwert gespeichert. Grenzen: je IP 10 Codes und 20 Anmeldungen in 15
    Minuten, je Adresse 5 in 15 Minuten und 20 am Tag. Die Antwort ist gleich,
    ob es das Konto gibt oder nicht. Abgelaufene Codes löscht das Aufräumen.
72. **Umhängen:** Bei der Anmeldung gehen die Zugänge des Gasts auf das Konto
    über. Ein Zugang des Kontos in derselben Gruppe hat Vorrang, ebenso ein
    gesichertes Profil, dessen Gruppe das Konto verlassen hatte.

### Gesicherte Profile

73. **Sichern** geht nur für das eigene Profil. Alle anderen Zugänge darauf
    werden gelöscht; zusätzlich prüft jeder Zugriff, ob das Profil zum Konto
    passt. Je Gruppe sichert ein Konto ein Profil (Index in Migration 0004),
    ein zweites Sichern gibt das erste frei.
74. **Sichtbar für die Gruppe** ist nur „gesichert“, nie die Adresse.
75. **Freigeben** (nur organizer) lässt vorhandene Zugänge bestehen. Auch wer
    die Gruppe gegründet hat, kann das eigene Profil freigeben. Wer sonst
    freigeben will, löscht das Konto oder fragt in der Gruppe.
76. **Konto löschen** macht aus dem Konto wieder einen Gast ohne Adresse.
    Dieses Gerät behält seine Gruppen, alle anderen werden abgemeldet.
    Einträge bleiben.
77. **Abmelden** gibt es nur mit Konto; ein Gast käme nie zurück.

### Oberfläche und Tests

78. **Zwischenspeicher:** An- und Abmelden leeren alles. Wechselt das Profil
    auf einem anderen Gerät oder endet ein Zugang, leert die App beim nächsten
    Laden der Gruppe (höchstens 30 Sekunden). Wartende Einträge werden vor dem
    Anmelden verschickt; klappt das nicht, fragt die App nach.
79. **Ende-zu-Ende-Tests** lesen den Code aus einer Datei (`MAIL_FILE`, nur
    Entwicklung).
80. **Zufallsfehler in einem Test aus Etappe 3 behoben:** Er scheiterte, wenn
    Anna zufällig Jörg gezogen hatte. Die App war richtig, der Test nicht.

## Aufräumen vor der Veröffentlichung

81. **Archivierte Gruppe:** Die App zeigt nur noch, was erlaubt ist: ansehen,
    einladen, verlassen, löschen, Personen freigeben oder entfernen. Knöpfe
    zum Ändern fehlen, statt eine Fehlermeldung zu bringen.
82. **„Ich kaufe das“ sperrt die Idee** wie jede andere Änderung. Sonst könnte
    ein Kaufvermerk an einer Idee hängen, die im selben Moment gelöscht oder
    zur Vorliebe wird.
83. **Link-Vorschauen** löscht das Aufräumen nach sieben Tagen. So lange
    gelten sie; danach fragt die App die Seite ohnehin neu ab.

## Test im WLAN

84. **`pnpm lan`** macht die gebaute App für Geräte im selben Netz erreichbar
    (Web 4200, API 3200, dieselbe Datenbank wie `pnpm dev`). Ohne HTTPS
    sperren Browser einige Funktionen: Für IDs und das Kopieren gibt es
    Ausweichwege (`lib/browser.ts`). Teilen-Menü, Symbol auf dem
    Startbildschirm als App und Öffnen ohne Netz gehen erst mit HTTPS.

## Neue Menüführung

Anlass war der erste Test auf dem Handy: Einladen war in der Gruppe nicht zu
finden, und aus der Gruppe führte kein Weg zu den anderen Gruppen.

85. **Untere Leiste „Start · Plus · Profil“** auf jeder Seite, auch in der
    Gruppe. Sie ersetzt „Gruppe · Plus · Anlässe“ (15, 65) und weicht damit
    vom Entwurf ab. In archivierten Gruppen und ohne Gruppe fehlt das Plus.
86. **Die App öffnet auf „Start“** mit allen eigenen Gruppen. Der Sprung in
    die zuletzt benutzte Gruppe entfällt. Damit es bei drei Tippern bleibt,
    geht das Plus auch dort; die zuletzt benutzte Gruppe ist vorgewählt. Die
    Liste der Gruppen merkt sich das Gerät, damit Start ohne Netz öffnet.
87. **Der Kopf der Gruppe ist auf allen Seiten gleich hoch**, mit den Reitern
    „Personen · Anlässe · Einstellungen“. Das Muster liegt nur noch in einem
    Streifen oben, statt zusätzlich unten und rechts. Kopf und Leiste nutzen
    auch die Seiten außerhalb der Gruppe.
88. **„Einladen“ steht immer im Kopf der Gruppe.** Der Knopf und das
    Päckchen „Person hinzufügen“ öffnen dasselbe Blatt: zuerst Link und Code,
    darunter das Anlegen ohne eigenes Gerät. „Code erneuern“ steht ebenfalls
    dort, nicht mehr in den Einstellungen.
89. **Eigene Seite „Profil“** (`/profil`) mit Name, Geburtstag,
    Profilwechsel, Konto, Darstellung und Installation. Profile gelten weiter
    je Gruppe: Wer in mehreren ist, wählt oben die Gruppe. Das eigene Päckchen
    führt hierher. Die Einstellungen enthalten nur noch, was die Gruppe
    betrifft.
90. **Zurück geht immer eine Ebene höher** und nennt das Ziel („‹ Personen“,
    „‹ Ben“), statt dem Verlauf des Browsers zu folgen.

## Eigener PC als Server

91. **Zuerst der eigene PC**, noch ohne Domain und gemieteten Server. `pnpm
    server` startet die App im Betriebsmodus (Port 4300) mit eigener Datenbank
    in einem eigenen Container (Port 5434), eigenen Bildern und eigenen
    Schlüsseln. Anleitung: `betrieb.md`. Caddy (Spezifikation 10) kommt mit dem
    gemieteten Server.
92. **Die API liefert die gebaute App mit aus** (`web.ts`), solange kein eigener
    Webserver davorsteht, samt Sicherheitsregeln für den Browser (CSP). Die
    e2e-Tests laufen auf demselben Weg.
93. **Einstellungen, Bilder und Backups** liegen außerhalb des Projekts im
    Benutzerordner. So geraten sie nicht ins Repository und verschwinden nicht,
    wenn jemand das Projekt aufräumt.
94. **Backup jede Nacht nach 3 Uhr und bei jedem Start**, also auch vor jeder
    Anpassung der Datenbank an eine neue Fassung.
    Aufbewahrt werden 14 Tage, mindestens aber sieben Stück. Der Schlüssel für
    die Anmeldungen gehört dazu: Ohne ihn wären alle Gäste abgemeldet.
95. **Adresse der Besucher:** Ohne Proxy gilt für die Mengenbegrenzung die
    Adresse der Verbindung, nicht `X-Forwarded-For`. Diesen Wert könnte sonst
    jedes Gerät frei erfinden.
96. **Die Datenbank der Entwicklung** ist nur noch auf dem eigenen Computer
    erreichbar, nicht mehr im ganzen Netz. Ihr Passwort steht öffentlich im
    Code.
97. **Eigener Cookie-Name im Betrieb** (`psst` statt `better-auth`): Browser
    trennen Cookies nicht nach Port. Sonst würden sich `pnpm server` und
    `pnpm lan` auf demselben PC gegenseitig abmelden.
