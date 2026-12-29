# Betrieb auf dem eigenen PC

`pnpm server` macht diesen PC zum Server, mit eigenen, echten Daten. Mit den
Testdaten aus `pnpm dev`, `pnpm lan` und `pnpm seed` hat er nichts zu tun.

Das ist eine Zwischenlösung für den eigenen Kreis. Die App ist nur erreichbar,
solange der PC läuft. Ein gemieteter Server mit Caddy (Spezifikation 10) kann
später dieselben Daten übernehmen.

## Starten und beenden

1. Docker Desktop starten.
2. Im Projektordner `pnpm server` eingeben und das Fenster offen lassen.
3. Die angezeigte Adresse öffnen, z. B. `http://192.168.178.29:4300`. Sie gilt
   für alle Geräte im selben WLAN.

Beenden mit Strg + C. Der PC darf nicht in den Ruhezustand gehen, solange die
App erreichbar sein soll.

**Die Adresse sollte gleich bleiben.** Anmeldungen hängen an der Adresse. Ändert
sie sich, muss jedes Gerät den Einladungslink neu öffnen und sein Profil wieder
auswählen. Deshalb im Router einstellen, dass der PC immer dieselbe
IPv4-Adresse bekommt.

## Wo was liegt

| Was                                     | Wo                                       |
| --------------------------------------- | ---------------------------------------- |
| Einstellungen, Bilder, Backups          | `psst-server` im eigenen Benutzerordner  |
| Datenbank                               | Docker-Volume `psst-server_db`           |

`server.env` in diesem Ordner enthält die Einstellungen und zwei geheime
Schlüssel. Datei und Backups nicht weitergeben: Wer sie hat, kann alle Einträge
lesen.

## Backup

Der Server legt bei jedem Start und jede Nacht nach 3 Uhr ein Backup an. Sofort
geht es mit `pnpm server backup`, auch während der Server läuft.

Ein Backup enthält Datenbank, Bilder und Einstellungen. Nach 14 Tagen löscht der
Server es, die neuesten sieben bleiben immer. Was in der App gelöscht wurde,
steht so lange noch in den Backups.

**Auf ein anderes Laufwerk legen:** Sonst sind bei einem Defekt der Festplatte
auch die Backups weg. In `server.env` eintragen und den Server neu starten:

```
BACKUP_DIR=E:\psst-backups
```

## Zurückspielen

1. Den Server mit Strg + C beenden.
2. `pnpm server restore` zeigt alle Backups.
3. `pnpm server restore 2026-12-29_030012` spielt eines davon zurück. Der Stand
   von eben wird vorher gesichert, das Zurückspielen lässt sich also auf
   demselben Weg rückgängig machen.
4. `pnpm server` starten. Alle Geräte sind weiter angemeldet.

**Auf einem anderen Computer:** Projekt einrichten (README) und den vollständigen
Pfad des Backup-Ordners angeben, z. B.
`pnpm server restore E:\psst-backups\2026-12-29_030012`. `BACKUP_DIR` und
`PUBLIC_URL` stehen danach nicht in der neuen `server.env`, bei Bedarf dort
eintragen.

`pnpm test:server` prüft Backup und Zurückspielen mit einer echten Datenbank in
einem eigenen Container. Der Test gehört zu `pnpm check`.

## Neue Fassung der App

Server beenden, neuen Stand holen, `pnpm install`, `pnpm server`. Vor dem Start
entsteht ein Backup, die Datenbank passt sich danach von selbst an.

## Von unterwegs erreichbar machen (noch nicht eingerichtet)

Dafür braucht es eine Adresse mit HTTPS. Erst damit gehen auch das Teilen-Menü,
die App als Symbol auf dem Startbildschirm und das Öffnen ohne Netz.

Der Server ist darauf vorbereitet: Ein Programm auf diesem PC nimmt die Anfragen
unter der HTTPS-Adresse an und leitet sie an `http://127.0.0.1:4300` weiter. In
`server.env` kommt die Adresse dazu:

```
PUBLIC_URL=https://…
```

Der Server ist dann nur noch über diese Adresse erreichbar. Das Programm muss
`X-Forwarded-For` selbst setzen und darf den Wert der Besucher nicht übernehmen,
sonst lassen sich die Mengenbegrenzungen umgehen.

## Was noch fehlt

- **Konto und „Profil sichern“** brauchen einen Anbieter für den Versand von
  E-Mails (Entscheidung 69). Bis dahin meldet die App, dass E-Mail gerade nicht
  geht.
- **Automatischer Start** mit Windows ist nicht eingerichtet.
- **Bevor Fremde die App nutzen:** Impressum, Datenschutz und die übrigen Punkte
  aus Etappe 5.
