<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="128" height="128" alt="Mail Merge Icon">
</p>

# Mail Merge

Adressverwaltung für Vereine: Mitglieder und Kontakte pflegen, Briefe, Umschläge
und Etiketten drucken, Newsletter verschicken. Als Programm für den Mac, ohne
Cloud und ohne Abo.

Entstanden ist Mail Merge für einen Kunstverein, der seine Mitgliederliste nicht
mehr in drei Tabellen und einem Newsletter-Dienst gleichzeitig pflegen wollte.

## Was die App kann

**Kontakte und Mitglieder**
- Personen und Institutionen mit Anschrift, Telefon, E-Mail und Notizen
- Mitgliedsdaten: Mitgliedsnummer, Eintritt, Status, Beitrag, SEPA-Mandat
- Paarmitgliedschaften: zwei Personen an einer Adresse bekommen eine Sendung
- Listen, um Kontakte zu gruppieren (z. B. „Mitglieder“, „Presse“, „Förderer“)

**Import und Export**
- CSV-Dateien einlesen; Trennzeichen und Spalten werden erkannt
- Dubletten werden beim Import gefunden und lassen sich zusammenführen
- Ein erneuter Import derselben Liste aktualisiert vorhandene Kontakte
- Export als CSV oder TSV

**Post**
- Vorlagen für Umschläge, Etiketten und Serienbriefe mit Platzhaltern
- Umschläge direkt auf dem Drucker ausgeben, Etikettenbögen als PDF

**E-Mail-Newsletter**
- Baukasten für Mails mit Text, Bildern, Buttons und Logo
- Versand über das eigene Postfach des Vereins (SMTP), persönlich angesprochen
- Sofort senden oder für später planen
- Abmeldungen und unzustellbare Adressen werden aus dem Posteingang erkannt
  und beim nächsten Versand automatisch ausgelassen
- Übersicht über alle Sendungen: wer hat was bekommen, was kam zurück

## Installation

Mail Merge läuft auf macOS (Apple Silicon und Intel).

1. Auf der [Releases-Seite](https://github.com/roadmaus/mailmerge/releases/latest)
   die Datei `Mail.Merge_…_universal.dmg` herunterladen.
2. Die Datei öffnen und „Mail Merge“ in den Ordner „Programme“ ziehen.
3. Die App starten.

Neue Versionen meldet die App beim Start von selbst. Ein Klick auf
„Installieren“ genügt; die eigenen Daten bleiben dabei erhalten. Von Hand
lässt sich unter **Einstellungen → Darstellung → Aktualisierungen** nachsehen.

## Erste Schritte

1. **Kontakte holen.** Unter „Import“ eine CSV-Datei auswählen, die Zuordnung
   der Spalten prüfen und eine Liste als Ziel wählen. Wer bei null anfängt,
   legt Kontakte unter „Kontakte“ einzeln an.
2. **Listen anlegen.** Unter „Listen“ entstehen die Gruppen, an die später
   Post oder Newsletter gehen.
3. **E-Mail einrichten** (nur für Newsletter). Unter „Einstellungen“ die
   Zugangsdaten des Vereinspostfachs eintragen: SMTP für den Versand, IMAP für
   Abmeldungen und Rückläufer. Mit einer Test-E-Mail prüfen, ob es klappt.
4. **Loslegen.** Unter „Briefe“ oder „E-Mail“ eine Vorlage wählen, anpassen
   und an eine Liste schicken.

## Gut zu wissen beim Newsletter

- **Die App verschickt selbst.** Für einen geplanten Versand muss sie zum
  geplanten Zeitpunkt geöffnet sein. War sie es nicht, fragt sie beim nächsten
  Start nach, statt verspätet zu senden.
- **Mailanbieter begrenzen den Versand.** Viele Postfächer erlauben nur eine
  bestimmte Zahl an Mails pro Stunde. Die Pause zwischen zwei Mails lässt sich
  im Sendedialog einstellen; bricht der Anbieter ab, kann der Rest später
  nachgeschickt werden.
- **Abmelden geht per Mail.** Jeder Newsletter enthält einen Abmeldelink, der
  eine Mail an den Verein öffnet. Die App liest diese Mails und trägt die
  Abmeldung ein.
- **Öffnungen und Klicks werden nicht gemessen.** Das ist Absicht: Es gibt
  keinen Server, der mitliest.

## Wo liegen die Daten?

Alles bleibt auf dem eigenen Rechner. Es gibt kein Benutzerkonto und keinen
Server des Herstellers.

| Was | Wo |
| --- | --- |
| Kontakte, Listen, Vorlagen, Versandprotokoll | `~/Library/Application Support/de.kunstverein.mailmerge/adressmanager.sqlite` |
| Passwort des Postfachs | macOS-Schlüsselbund |

Das Netz braucht die App nur für den Mailversand über das eingetragene
Postfach und für die Suche nach Updates bei GitHub.

**Datensicherung:** Die Datei `adressmanager.sqlite` enthält alle Daten. Wer
sie regelmäßig kopiert oder Time Machine nutzt, ist auf der sicheren Seite.
Vor jedem Update legt die App zusätzlich selbst eine Sicherungskopie im
selben Ordner an.

## Fragen und Fehler

Fehler und Wünsche bitte als
[Issue](https://github.com/roadmaus/mailmerge/issues) melden. Bitte keine
echten Adressdaten in Issues oder Screenshots posten.

---

## Development

The UI is German; code and docs are English.

**Stack:** Tauri 2 (Rust, SQLite via rusqlite) and React 19 with TypeScript,
Vite, Tailwind CSS 4 and shadcn/ui. The frontend is a thin client; business
logic lives in `src-tauri/src/lib.rs`.

**Prerequisites:** Node.js 20+, a stable Rust toolchain, Xcode command line
tools.

```sh
npm install
npm run tauri dev      # run the desktop app
npm run build          # type-check and build the frontend
npm run lint
cd src-tauri && cargo test
```

Releases are built, signed and notarized by GitHub Actions when a `v*` tag is
pushed; see [docs/AUTO_UPDATE.md](docs/AUTO_UPDATE.md).

Never commit real contact data. Exports and databases belong outside the
repository; spreadsheet, CSV and SQLite files are ignored by git.

## License

[MIT](LICENSE). The franking marks in `public/frankierwelle/` are Deutsche
Post material and are not covered by this license.
