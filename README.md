# Polier

Software fürs Handwerk von BidCraft: von der Anfrage bis zur Rechnung. Dieser Stand ist der Neubau von Grund auf, ohne Code aus dem bisherigen Lovable-Projekt.

## Was drin ist

| Bereich | Umfang |
| --- | --- |
| Konto und Betrieb | Registrierung, Onboarding, 30-Tage-Test, Lesemodus nach Testende, Rollen Inhaber, Büro, Monteur, Einladung per E-Mail-Adresse |
| Vertrieb | Kunden, Objekte mit eigener Liste und Detailseite, Anfrage-Pipeline (Kanban mit Verlustgründen und Auswertung je Quelle), Katalog mit Starter-Katalog je Gewerk, Angebote und Nachträge mit Positionseditor, Druckansicht, Nachfassen |
| Aufmaß | Räume mit Länge, Breite, Höhe, Zuschlägen und Abzügen für Türen, Fenster und Öffnungen, wahlweise nach VOB übermessen, Fotos je Raum, Aufmaßblatt zum Drucken. Blitzangebot: Leistungen aus dem Katalog wählen, die Mengen kommen aus den Flächen |
| Kundenportal | Angebot per Link ohne Konto ansehen, mit Unterschrift annehmen oder ablehnen, Öffnungen im Verlauf, Rechnung mit GiroCode. Übersicht aller Kundenlinks mit Sperren und Verlängern |
| Baustelle | Aufträge mit Abnahme und Gewährleistung (BGB, VOB), Plantafel mit Fahrzeugen und Geräten, Zeiterfassung mit Stempeluhr, Meine Woche für Monteure, Bautagebuch, Mängel, Material buchen, Fotos und Dateien |
| Protokolle | Vorlagen mit frei definierten Feldern (sieben mitgeliefert), Ausfüllen auf dem Handy, Mängelliste, Fotos, Unterschrift von Monteur und Kunde, Abschluss, Druck |
| Fuhrpark und Partner | Fahrzeuge und Geräte mit Prüftermin, Subunternehmer mit Nachweisen (Freistellung nach § 48b, A1, Unbedenklichkeit, Haftpflicht) und Einsätzen je Auftrag |
| Einkauf | Lieferanten, Bestellungen mit Wareneingang auch in Teilen, Lager mit Mindestmenge, Bestellvorschlag aus dem angenommenen Angebot |
| Kaufmännisch | Rechnung, Abschlag, Schlussrechnung, Storno, Festschreibung mit fortlaufender Nummer, Zahlungen, drei Mahnstufen mit Schreiben, XRechnung, DATEV-Buchungsstapel. Offene Posten nach Alter, Kontoauszug als CSV einlesen und Zahlungen zuordnen. Eingangsrechnungen mit Beleg |
| Kosten | Kostensatz je Stunde, Nachkalkulation je Auftrag mit Soll und Ist je Kostenart, Auswertung mit Deckungsbeitrag, Marge und Betriebskosten, CSV-Export |
| Service | Wartungsverträge mit Fälligkeitsautomatik, Anlagen, Gewährleistung mit Fristen aus der Abnahme und von Hand |
| Übersicht | Dashboard mit Kennzahlen, Umsatzverlauf und offenen Punkten, Suche über alles (⌘K) |
| Öffentlich | Landing und Preisseite, auf dem Server gerendert |

## Was noch fehlt

Maßstab ist das Polier, das in Produktion läuft. Der Abgleich je Modul und der Bauplan in fünf Wellen stehen in [docs/umfang.md](docs/umfang.md). Die größten Lücken:

- **Der Polier (KI-Assistent)** mit Tagesbriefing, Angebotsassistent, Blitzangebot aus Text und Bild, Regeln und Freigaben: nicht gebaut. Die Landing bewirbt ihn deshalb nicht.
- **Ganze Bereiche**: Posteingang, Visualisierung, Tagesrouten, Bewertungen, Online-Termine.
- **Stripe**: Der Test läuft lokal, der Lesemodus greift. Checkout, Webhook und Platzabrechnung fehlen, `abos` wird noch von niemandem auf „aktiv" gesetzt. Online-Zahlung im Kundenportal fehlt ebenfalls.
- **E-Mail**: Polier verschickt und empfängt keine Mails. Angebote gehen als Link über das eigene Mailprogramm raus.
- **Bank und Buchhaltung**: kein automatischer Bankabruf, keine Übertragung an Lexware Office. Kontoauszug als CSV, DATEV-Export und XRechnung stehen. Eingangsrechnungen werden von Hand erfasst, Belege liest noch niemand aus.
- **ZUGFeRD-PDF**: Es gibt XRechnung als XML und den Druck als PDF über den Browser, aber kein PDF mit eingebettetem XML.
- **Aufmaß** kennt nur rechteckige Räume. L-Formen, Schrägen und Nischen gehen über Zuschläge in m², nicht über eigene Geometrie. Zeilen mit Katalogbezug und der Laser-Anschluss fehlen.
- **Fotos** hängen an Auftrag, Bautagebuch, Mangel, Aufmaß, Objekt, Protokoll, Fahrzeug, Subunternehmer, Bestellung und Eingangsrechnung. An Kunde, Anfrage, Angebot und Rechnung lässt das Schema sie zu, die Oberfläche zeigt sie dort noch nicht. Im Kundenportal erscheinen keine Fotos und keine Protokolle.
- **App und Offline**: nicht installierbar, kein Puffer ohne Netz.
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
- **Edge Functions, Secrets**: `ANTHROPIC_API_KEY` für den Assistenten, sobald es ihn gibt.

`pnpm db:demo` verweigert alles außer der lokalen Datenbank: Die Demo-Konten haben ein bekanntes Passwort.

## Befehle

| Befehl | Zweck |
| --- | --- |
| `pnpm dev` | Entwicklungsserver |
| `pnpm build` | Produktions-Build für Cloudflare Workers |
| `pnpm typecheck` | Typprüfung |
| `pnpm test` | alle Tests (die Integrationstests brauchen die lokale Supabase) |
| `pnpm test:unit` | nur Rechenkern, Exporte, Kontoauszug, Nachkalkulation, Design-Tokens |
| `pnpm test:db` | nur Integrationstests: Mandantentrennung, Rollen, Lesemodus, Kernkette, Einkauf und Kosten |
| `pnpm db:reset` | Datenbank neu aus den Migrationen aufbauen |
| `pnpm db:types` | TypeScript-Typen aus dem Schema erzeugen |
| `pnpm db:demo` | Demo-Betrieb anlegen (nur lokal) |

## Aufbau

```
src/
  routes/          Seiten. _app/ ist der angemeldete Bereich, portal.$token das Kundenportal
  features/        je Modul: abfragen.ts (Lesen und Schreiben), Dialoge, Fachlogik
  components/      ui/ (Design-System), shell/ (Rahmen, Navigation, Suche), landing/
  lib/             Supabase-Client, Kontext und Rollen, Rechenkern (geld.ts), Formate, Farbwerte
supabase/
  migrations/      das Schema, je Fachgebiet eine Datei
tests/db/          Integrationstests gegen die lokale Supabase
scripts/           Demo-Daten, Beispiel-XRechnungen
```

## Vor dem ersten echten Kunden

- In Supabase die E-Mail-Bestätigung einschalten (lokal ist sie aus). Die Einladung von Mitarbeitern verknüpft nur bestätigte Adressen.
- Stripe anbinden, sonst endet jeder Test im Lesemodus.
- XRechnung mit dem KoSIT-Validator prüfen und den DATEV-Export einmal vom Steuerberater einlesen lassen. Beides ist hier nur so weit geprüft, wie es [docs/e-rechnung.md](docs/e-rechnung.md) beschreibt.
- Eigene Rechtstexte (AGB, Datenschutz, AVV) verlinken. Die Fußzeile zeigt bisher auf bidcraft.de.
