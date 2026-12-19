# Polier

Software fürs Handwerk von BidCraft: von der Anfrage bis zur Rechnung. Dieser Stand ist der Neubau von Grund auf, ohne Code aus dem bisherigen Lovable-Projekt.

## Was drin ist

| Bereich | Umfang |
| --- | --- |
| Konto und Betrieb | Registrierung, Onboarding, 30-Tage-Test, Lesemodus nach Testende, Rollen Inhaber, Büro, Monteur, Einladung per E-Mail-Adresse |
| Vertrieb | Kunden mit Import, Archiv, eigenen Feldern und Steuerschuldumkehr, Objekte mit eigener Liste und Detailseite, Anfrage-Pipeline (Kanban mit Wert, Wahrscheinlichkeit und gewichteten Summen, Verlustgründen und Auswertung je Quelle; mit dem Versand eines Angebots entsteht die Anfrage von selbst), Katalog mit Starter-Katalog je Gewerk, Kalkulation, Sets und Import. Angebote und Nachträge mit Positionseditor: Unterpositionen, Alternativ- und Bedarfspositionen, Rabatt und Nachlass, Textbausteine, Vorlagen, Kopie, Papierkorb, Druckansicht, Nachfassen |
| Aufmaß | Räume mit Länge, Breite, Höhe, Zuschlägen und Abzügen für Türen, Fenster und Öffnungen, wahlweise nach VOB übermessen, Fotos je Raum, Aufmaßblatt zum Drucken. Leistungen je Raum aus dem Katalog oder als freie Zeile, die Menge kommt aus Wand-, Decken- oder Grundfläche, Umfang, Zählung oder einer Formel. Blitzangebot aus diesen Zeilen oder direkt aus dem Katalog |
| Kundenseiten ohne Konto | Angebot per Link ansehen, mit Unterschrift annehmen oder ablehnen, Öffnungen im Verlauf, Rechnung mit GiroCode und XRechnung zum Herunterladen, Projektseite zum laufenden Auftrag (Stand, kommende Einsätze, freigegebene Protokolle), Abschlussbericht zum Auftrag, Bewertung mit Sternen. Öffentliche Buchungsseite für Termine. Übersicht aller Kundenlinks mit Sperren und Verlängern |
| Baustelle | Aufträge mit Abnahme und Gewährleistung (BGB, VOB), Plantafel mit Fahrzeugen, Geräten, Urlaub und Krankheit, Tagesrouten mit Übergabe an die Navigation, Zeiterfassung mit Stempeluhr (auch ohne Netz), Freigabe der Zeiten, Stundenzettel und Tagesbericht mit Unterschrift, Meine Woche für Monteure, Bautagebuch, Mängel, Material buchen, Fotos und Dateien |
| Protokolle | Vorlagen mit frei definierten Feldern (sieben mitgeliefert), Ausfüllen auf dem Handy, Mängelliste, Fotos, Unterschrift von Monteur und Kunde, Abschluss, Druck |
| Fuhrpark und Partner | Fahrzeuge und Geräte mit Prüftermin, Subunternehmer mit Nachweisen (Freistellung nach § 48b, A1, Unbedenklichkeit, Haftpflicht) und Einsätzen je Auftrag |
| Einkauf | Lieferanten, Bestellungen mit Wareneingang auch in Teilen, Lager mit Mindestmenge, Bestellvorschlag aus dem angenommenen Angebot |
| Kaufmännisch | Rechnung, Abschlag, Teil- und Schlussrechnung, Gutschrift, Storno, Festschreibung mit fortlaufender Nummer, Skonto, Sicherheitseinbehalt, Lohnanteil nach § 35a, Zahlungen, drei Mahnstufen mit Schreiben, XRechnung, DATEV-Buchungsstapel. Offene Posten nach Alter, Kontoauszug als CSV einlesen und Zahlungen zuordnen. Eingangsrechnungen mit Beleg |
| Kosten | Kostensatz je Stunde, Nachkalkulation je Auftrag mit Soll und Ist je Kostenart, Auswertung in vier Ansichten: Aufträge mit Deckungsbeitrag, Marge und Betriebskosten, Verlauf je Monat, Umsatz je Kunde, Stunden je Mitarbeiter; CSV-Export je Ansicht |
| Service | Wartungsverträge mit Fälligkeitsautomatik und Termin in der Plantafel, Anlagen, Gewährleistung mit Fristen aus der Abnahme und von Hand, Nachfassen mit Wiedervorlagen zu Angebot, Rechnung und Wartung, Nachrichten aus Vorlagen für E-Mail und WhatsApp (mit Mail-Zugang verschickt Polier die E-Mail selbst), Bewertungen, Online-Termine mit Terminarten. Regeln und Freigaben: Fünf feste Regeln legen dir vor, wann eine Nachricht fällig ist (Anfrage, Angebot, offene Rechnung, Bewertung, Wartung), verschickt wird erst nach deinem Ja. Nur die Wartung kündigt Polier auf Wunsch von selbst an, mit festem Text |
| Übersicht | Dashboard als Startseite für alle Rollen mit den Ansichten Baustelle, Büro und Inhaber, Zeitraum Monat, Quartal, Jahr und Kacheln zum Ein- und Ausblenden. Suche über alles (⌘K) |
| Öffentlich | Landing, Funktionsseite, Seite für Maler und Preisseite, auf dem Server gerendert. Die App lässt sich auf dem Handy installieren |

## Was noch fehlt

Maßstab ist das Polier, das in Produktion läuft. Der Abgleich je Modul und der Bauplan in fünf Wellen stehen in [docs/umfang.md](docs/umfang.md). Die größten Lücken:

- **Der Polier (KI-Assistent)** mit Tagesbriefing, Angebotsassistent, Blitzangebot aus Text und Bild und Regeln in Klartext: nicht gebaut. Die Landing bewirbt ihn deshalb nicht. Regeln gibt es als feste Auswahl mit Vorschlag und Freigabe; von selbst schreibt Polier nur bei der Regel „Wartung ankündigen", wenn du es dort einschaltest.
- **Ganze Bereiche**: Posteingang, Visualisierung.
- **Stripe**: Der Test läuft lokal, der Lesemodus greift. Checkout, Webhook und Platzabrechnung fehlen, `abos` wird noch von niemandem auf „aktiv" gesetzt. Online-Zahlung im Kundenportal fehlt ebenfalls.
- **E-Mail**: Der Versand ist gebaut und lokal bis ins Postfach geprüft, läuft aber erst mit hinterlegtem Mail-Zugang (siehe unten). Dann verschickt Polier Nachrichten aus Vorlagen, das Angebot, die Links zu Bewertung, Abschlussbericht und Projektseite und die Bestellung an den Lieferanten selbst, die Rechnungsmail auf Wunsch mit der XRechnung als Anhang; ohne Zugang öffnet sich wie bisher das Mailprogramm. Zu Online-Terminen schreibt Polier dem Kunden auf Wunsch von selbst: Bestätigung, Erinnerung und Absage. Dem Betrieb meldet Polier auf Wunsch, wenn ein Kunde online bucht oder absagt. An Termine aus der Plantafel erinnert Polier den Kunden, wenn du es am Termin einschaltest (1, 2 oder 3 Tage vorher). An die fällige Wartung erinnert Polier den Kunden, wenn du die Regel „Wartung ankündigen" auf „Von selbst schreiben" stellst; einzelne Verträge lassen sich ausnehmen. Es fehlen: Mails zum Testende, PDF-Anhänge, Rückläufer. Polier empfängt keine Mails.
- **Bank und Buchhaltung**: kein automatischer Bankabruf, keine Übertragung an Lexware Office. Kontoauszug als CSV, DATEV-Export und XRechnung stehen. Eingangsrechnungen werden von Hand erfasst, Belege liest noch niemand aus.
- **ZUGFeRD-PDF**: Es gibt XRechnung als XML und den Druck als PDF über den Browser, aber kein PDF mit eingebettetem XML.
- **Aufmaß** kennt nur rechteckige Räume. L-Formen, Schrägen und Nischen gehen über Zuschläge in m², nicht über eigene Geometrie. Der Anschluss für Laser-Entfernungsmesser fehlt.
- **Fotos** hängen an Auftrag, Bautagebuch, Mangel, Aufmaß, Objekt, Protokoll, Fahrzeug, Subunternehmer, Bestellung und Eingangsrechnung. An Kunde, Anfrage, Angebot und Rechnung lässt das Schema sie zu, die Oberfläche zeigt sie dort noch nicht. Auf den Kundenseiten erscheinen Fotos nur im Abschlussbericht. Protokolle sieht der Kunde erst nach Freigabe auf der Projektseite, dort ohne ihre Fotos.
- **Offline**: Ohne Netz gehen die Stempeluhr, neue Einträge ins Bautagebuch, Fotos und das Ausfüllen eines schon geöffneten Protokolls samt Unterschriften und Abschluss; Polier trägt nach. Hat inzwischen jemand anderes das Protokoll geändert, wird nichts überschrieben, du entscheidest. Alles andere braucht Netz, auch das Anlegen eines neuen Protokolls; ein Neuladen ohne Netz zeigt eine Hinweisseite.
- **Importe** lesen Excel-Dateien (.xlsx, das erste sichtbare Blatt mit Inhalt), CSV und aus Excel kopierten Text. Das alte Format .xls, OpenDocument und Numbers gehen nicht. Der Excel-Leser ist mit Dateien aus zwei Bibliotheken geprüft, noch nicht mit einer Datei direkt aus Excel.
- **Datenübernahme** aus dem bisherigen Polier: nicht gebaut. Das Schema ist neu geschnitten, eine Übernahme braucht ein eigenes Skript.

## Technik

- TanStack Start (React 19, Vite) auf Cloudflare Workers. Öffentliche Seiten rendert der Server, der angemeldete Bereich läuft im Browser.
- Supabase: Postgres mit RLS, Auth, Storage. Die Fachlogik mit Folgen (Nummernvergabe, Festschreiben, Storno, Annahme, Mahnung, Portal) liegt als Funktion in der Datenbank.
- Tailwind 4 mit den Tokens aus dem Brand Guide, eigene Komponenten auf Radix, Schriften im Paket statt von fremden Servern.
- Vitest für Rechenkern und Exporte, Integrationstests gegen die lokale Supabase.

Mehr dazu in [docs/architektur.md](docs/architektur.md), zur E-Rechnung in [docs/e-rechnung.md](docs/e-rechnung.md), zum Umfang in [docs/umfang.md](docs/umfang.md).

## Loslegen

Voraussetzungen: Node 22, pnpm, Docker.

```bash
pnpm install
```

```bash
cp .env.example .env
```

```bash
pnpm db:start
```

`pnpm db:start` gibt die lokalen Schlüssel aus. Trag `ANON_KEY` als `VITE_SUPABASE_ANON_KEY` und `SERVICE_ROLE_KEY` als `SUPABASE_SERVICE_ROLE_KEY` in die `.env` ein. Dann:

```bash
pnpm db:demo
```

```bash
pnpm dev
```

```bash
pnpm funktionen
```

startet die Serverfunktionen (bisher `mail-senden`). Ihre Mails landen im Mailpit der lokalen Supabase unter http://127.0.0.1:54324; ins Internet geht nichts. Ohne diesen Befehl bietet die App kein „Senden" an und öffnet stattdessen das Mailprogramm.

Die Mails zu Online-Terminen (Bestätigung, Erinnerung, Absage), die Erinnerung an Termine aus der Plantafel und die Erinnerung an die fällige Wartung verschickt die Datenbank über diese Funktion. Dafür braucht sie drei Angaben, die nicht im Repository stehen. Lokal:

```bash
set -a; . ./.env; set +a
psql "$SUPABASE_DB_URL" -v schluessel="$VITE_SUPABASE_ANON_KEY" <<'SQL'
insert into intern.einstellungen (name, wert) values
  ('app_url', 'http://localhost:3000'),
  ('versand_url', 'http://kong:8000/functions/v1/mail-senden'),
  ('versand_schluessel', :'schluessel')
on conflict (name) do update set wert = excluded.wert;
SQL
```

Danach lassen sich unter Online-Termine, Einstellungen die Schalter „Kunden bekommen E-Mails zu ihrem Termin" und „Neue Online-Termine und Absagen per E-Mail melden" setzen, im Termin-Dialog der Plantafel lässt sich „Erinnerung an den Kunden" wählen, und unter Regeln lässt sich „Wartung ankündigen" auf „Von selbst schreiben" stellen. `supabase db reset` leert die Tabelle wieder.

Die App läuft auf http://localhost:3000. `pnpm db:demo` legt den Betrieb „Malermeister Kett" an und nennt am Ende die drei Konten (Inhaber, Büro, Monteur) samt Passwort und einen Portal-Link.

## Gehostetes Supabase-Projekt

Für Staging und Produktion läuft dasselbe Schema in einem Supabase-Projekt. So hängt die App daran:

1. `.env.production` anlegen (nicht im Repo) mit `VITE_SUPABASE_URL` (Projekt-URL) und `VITE_SUPABASE_ANON_KEY` (der Publishable Key, `sb_publishable_…`). Beide Werte sind öffentlich. Secret- und Service-Role-Keys gehören nie ins Frontend und nie in eine Variable mit `VITE_`.
2. Migrationen in der Reihenfolge der Dateinamen einspielen. Die Migrationshistorie im Projekt trägt dieselben Versionsnummern wie die Dateien in `supabase/migrations/`, `supabase db push` spielt deshalb nur Neues ein.
3. `pnpm build` baut gegen das gehostete Projekt.

```bash
pnpm exec vite dev --mode production --port 3001
```

startet die App lokal gegen das gehostete Projekt.

Was nicht in den Migrationen steckt und im Supabase-Dashboard eingestellt wird:

- **Authentication, URL Configuration**: Site URL und Redirect URLs auf die Adresse der App. Sonst führen die Links in Bestätigungs- und Passwort-Mails ins Leere.
- **Authentication, SMTP**: eigener Mailversand. Ohne ihn verschickt Supabase Mails nur an Mitglieder der eigenen Organisation, neue Kunden können sich dann nicht registrieren.
- **Authentication, Passwörter**: Mindestlänge 10 wie lokal.
- **Edge Functions**: `supabase functions deploy mail-senden` bringt die Serverfunktion ins Projekt.
- **Edge Functions, Secrets** für den Mailversand: `MAIL_SMTP_HOST`, `MAIL_SMTP_PORT` (465 oder 2525; 25 und 587 sind dort gesperrt), `MAIL_SMTP_SICHERHEIT` (`tls` bei 465, sonst `starttls`), `MAIL_SMTP_NUTZER`, `MAIL_SMTP_PASSWORT`, `MAIL_ABSENDER` (Adresse, deren Domain beim Mail-Dienst freigegeben ist). Solange `MAIL_SMTP_HOST` oder `MAIL_ABSENDER` fehlt, meldet die Funktion „nicht bereit" und die App bietet kein „Senden" an.
- **Mails zu Online-Terminen**: dieselben drei Zeilen in `intern.einstellungen` wie lokal, im SQL-Editor: `app_url` ist die öffentliche Adresse der App, `versand_url` die Adresse der Funktion `mail-senden` im Projekt, `versand_schluessel` der öffentliche Schlüssel des Projekts (kein geheimer). Solange `app_url` oder `versand_url` fehlt, verschickt Polier nichts von selbst.
- **Edge Functions, Secrets**: `ANTHROPIC_API_KEY` für den Assistenten, sobald es ihn gibt.

`pnpm db:demo` verweigert alles außer der lokalen Datenbank: Die Demo-Konten haben ein bekanntes Passwort.

## Befehle

| Befehl | Zweck |
| --- | --- |
| `pnpm dev` | Entwicklungsserver |
| `pnpm build` | Produktions-Build für Cloudflare Workers |
| `pnpm typecheck` | Typprüfung |
| `pnpm test` | alle Tests (brauchen die lokale Supabase und die Serverfunktionen) |
| `pnpm test:unit` | nur Fachlogik ohne Datenbank: Rechenkern, Exporte, Kontoauszug, Nachkalkulation, Importe, Dashboard, Design-Tokens |
| `pnpm test:db` | nur Integrationstests: Mandantentrennung, Rollen, Lesemodus, Kernkette, Einkauf und Kosten, Kundenseiten, Zeiten und Berichte, Belege, Stammdaten |
| `pnpm test:funktionen` | Durchlauf mit Serverfunktionen: Mail vormerken, verschicken, im lokalen Postfach nachlesen (braucht `pnpm funktionen`) |
| `pnpm funktionen` | Serverfunktionen lokal starten, Mails gehen ins Mailpit |
| `pnpm db:reset` | Datenbank neu aus den Migrationen aufbauen |
| `pnpm db:types` | TypeScript-Typen aus dem Schema erzeugen |
| `pnpm db:demo` | Demo-Betrieb anlegen (nur lokal) |

## Aufbau

```
src/
  routes/          Seiten. _app/ ist der angemeldete Bereich, portal.$token und termin.$slug sind die Kundenseiten
  features/        je Modul: abfragen.ts (Lesen und Schreiben), Dialoge, Fachlogik
  components/      ui/ (Design-System), shell/ (Rahmen, Navigation, Suche), landing/
  lib/             Supabase-Client, Kontext und Rollen, Rechenkern (geld.ts), Formate, Farbwerte
supabase/
  migrations/      das Schema, je Fachgebiet eine Datei
  functions/       Serverfunktionen (Deno), ohne fremde Pakete
tests/db/          Integrationstests gegen die lokale Supabase
tests/funktionen/  Durchläufe mit Serverfunktionen und lokalem Postfach
scripts/           Demo-Daten, Beispiel-XRechnungen
```

## Vor dem ersten echten Kunden

- In Supabase die E-Mail-Bestätigung einschalten (lokal ist sie aus). Die Einladung von Mitarbeitern verknüpft nur bestätigte Adressen.
- Stripe anbinden, sonst endet jeder Test im Lesemodus.
- XRechnung mit dem KoSIT-Validator prüfen und den DATEV-Export einmal vom Steuerberater einlesen lassen. Beides ist hier nur so weit geprüft, wie es [docs/e-rechnung.md](docs/e-rechnung.md) beschreibt.
- Eigene Rechtstexte (AGB, Datenschutz, AVV) verlinken. Die Fußzeile zeigt bisher auf bidcraft.de.
