import {
  BarChart3,
  BookOpenCheck,
  Boxes,
  CalendarClock,
  CalendarRange,
  CircleCheckBig,
  Camera,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  Filter,
  HardHat,
  Handshake,
  LayoutDashboard,
  Link2,
  ListChecks,
  MapPinned,
  PackageCheck,
  QrCode,
  Receipt,
  Ruler,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Star,
  Truck,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

// Was Polier kann, geordnet wie das Menü der App. Hier steht nur, was gebaut,
// getestet und im Browser durchlaufen ist. Kommt etwas dazu, kommt es hierher;
// fällt etwas weg, fliegt es hier raus.

export interface Funktion {
  icon: LucideIcon
  titel: string
  text: string
}

export interface Bereich {
  id: string
  name: string
  titel: string
  text: string
  funktionen: Funktion[]
}

export const BEREICHE: Bereich[] = [
  {
    id: 'vertrieb',
    name: 'Vertrieb',
    titel: 'Aus der Anfrage wird ein Auftrag.',
    text: 'Keine Zettel, kein Suchen im Postfach. Jede Anfrage hat ihren Platz, jedes Angebot seinen Stand.',
    funktionen: [
      { icon: Filter, titel: 'Pipeline', text: 'Jede Anfrage steht auf dem Brett, mit Wert, Quelle und Wahrscheinlichkeit. Du siehst, was zu holen ist und was liegen bleibt.' },
      { icon: FileText, titel: 'Angebote', text: 'Positionen aus dem Katalog, Unterpositionen, Alternativ- und Bedarfspositionen, Rabatt und Nachlass. Vorlagen und Textbausteine sparen das Tippen.' },
      { icon: SlidersHorizontal, titel: 'Kalkulation', text: 'Einkauf, Aufschlag und Minuten je Position. Du kennst deine Marge, bevor das Angebot rausgeht.' },
      { icon: FileSignature, titel: 'Nachträge', text: 'Was auf der Baustelle dazukommt, wird ein Nachtrag am Auftrag. Mit eigener Nummer und eigener Annahme.' },
      { icon: Users, titel: 'Kunden und Objekte', text: 'Kundenakte mit Verlauf, Objekte mit Anlagen, Aufträgen und Protokollen. Import aus Excel oder CSV, mit Dublettenprüfung.' },
      { icon: BookOpenCheck, titel: 'Katalog', text: 'Leistungen und Material mit Preis, Lieferant und Artikelnummer. Starter-Katalog für dein Gewerk, Sets aus mehreren Positionen, Import.' },
    ],
  },
  {
    id: 'baustelle',
    name: 'Baustelle',
    titel: 'Wer ist wo, was ist gemacht, was fehlt noch.',
    text: 'Das Büro plant, die Baustelle dokumentiert. Beide sehen denselben Auftrag.',
    funktionen: [
      { icon: HardHat, titel: 'Aufträge', text: 'Aus dem angenommenen Angebot wird der Auftrag. Bautagebuch, Mängel, Material, Zeiten und Kosten hängen dran. Die Nachkalkulation zeigt Soll und Ist.' },
      { icon: CalendarRange, titel: 'Plantafel', text: 'Wochenplan je Mitarbeiter mit Einsätzen, Besichtigungen, Wartung, Urlaub und Krankheit. Fahrzeuge und Geräte planst du mit ein. Ist ein Fahrzeug schon verplant, sagt Polier es dir.' },
      { icon: Clock, titel: 'Zeiterfassung', text: 'Stempeluhr am Handy, die auch ohne Netz weiterläuft. Zeiten werden eingereicht und freigegeben, der Stundenzettel kommt aus dem Drucker.' },
      { icon: Ruler, titel: 'Aufmaß', text: 'Räume mit Länge, Breite, Höhe und Abzügen, auf Wunsch nach VOB übermessen. Leistungen je Raum, daraus entsteht das Angebot.' },
      { icon: ClipboardCheck, titel: 'Protokolle', text: 'Abnahme, Übergabe, Prüfung. Vorlagen mit eigenen Feldern, Mängelliste, Fotos und beiden Unterschriften, ausgefüllt am Handy.' },
      { icon: Camera, titel: 'Bautagebuch und Mängel', text: 'Einträge mit Fotos, dazu der Tagesbericht mit Unterschrift von Monteur und Kunde. Mängel mit Foto und Frist, bis sie behoben sind.' },
      { icon: Smartphone, titel: 'Meine Woche', text: 'Monteure sehen ihre Einsätze, die Route des Tages und das Fahrzeug. Fotos landen mit einem Tipp am Auftrag.' },
      { icon: MapPinned, titel: 'Tagesrouten', text: 'Die Termine eines Tages in deiner Reihenfolge. Ein Tipp öffnet die Strecke in Google Maps.' },
      { icon: Truck, titel: 'Fahrzeuge und Geräte', text: 'Mit Status und Prüftermin. Polier zeigt, was fällig wird, bevor es abläuft.' },
      { icon: Handshake, titel: 'Subunternehmer', text: 'Nachweise mit Ablaufdatum und Ampel: Freistellung nach § 48b, A1, Unbedenklichkeit, Haftpflicht. Einsätze je Auftrag mit Soll und Ist.' },
    ],
  },
  {
    id: 'kaufmaennisch',
    name: 'Kaufmännisch',
    titel: 'Geld rein, Belege sauber.',
    text: 'Vom Abschlag bis zum Export für den Steuerberater. Ohne Excel dazwischen.',
    funktionen: [
      { icon: Receipt, titel: 'Rechnungen', text: 'Abschlag, Teil- und Schlussrechnung, Gutschrift und Storno. Skonto, Sicherheitseinbehalt, Lohnanteil nach § 35a und Steuerschuldumkehr nach § 13b.' },
      { icon: FileCheck2, titel: 'E-Rechnung und DATEV', text: 'Jede Rechnung als XRechnung, die dein Kunde auch über seinen Link laden kann. Der Export im DATEV-Format geht an deinen Steuerberater.' },
      { icon: Wallet, titel: 'Zahlungen und Mahnungen', text: 'Offene Posten nach Alter und je Kunde, Mahnwesen in drei Stufen. Den Kontoauszug liest du als CSV ein, Polier schlägt die passende Rechnung vor.' },
      { icon: PackageCheck, titel: 'Bestellungen', text: 'Lieferanten, Bestellungen mit eigener Nummer, Wareneingang auch in Teilen. Aus dem angenommenen Angebot schlägt Polier die Bestellung vor.' },
      { icon: Boxes, titel: 'Lager', text: 'Bestand mit Mindestmenge und Lagerort. Was auf der Baustelle verbraucht wird, bucht der Monteur am Auftrag.' },
      { icon: FileSpreadsheet, titel: 'Eingangsrechnungen', text: 'Mit Beleg, Kostenart und Zuordnung zu Auftrag und Bestellung. So stimmen die Kosten in der Nachkalkulation.' },
      { icon: BarChart3, titel: 'Auswertung', text: 'Deckungsbeitrag je Auftrag, Verlauf je Monat, Umsatz je Kunde, Stunden je Mitarbeiter. Jede Ansicht gibt es als CSV.' },
      { icon: LayoutDashboard, titel: 'Dashboard', text: 'Ansichten für Baustelle, Büro und Inhaber. Forderungen nach Alter, Liquidität für 30, 60 und 90 Tage, Auslastung der nächsten Wochen.' },
    ],
  },
  {
    id: 'service',
    name: 'Service',
    titel: 'Kunden, die wiederkommen.',
    text: 'Wartung, Fristen und Nachfassen laufen nicht mehr über den Kalender im Kopf.',
    funktionen: [
      { icon: Wrench, titel: 'Wartung', text: 'Verträge mit Fälligkeit und Anlagen. Der Termin wandert aus dem Vertrag in die Plantafel, das Protokoll hängt danach an der Wartung.' },
      { icon: ShieldCheck, titel: 'Gewährleistung', text: 'Fristen nach VOB oder BGB, gerechnet ab der Abnahme. Eine Ampel zeigt, was bald abläuft.' },
      { icon: Send, titel: 'Nachfassen', text: 'Wiedervorlagen zu Angebot, Anfrage, Auftrag und Rechnung. Polier füllt die Nachricht aus deiner Vorlage, du schickst sie per Mail oder WhatsApp.' },
      { icon: Star, titel: 'Bewertungen', text: 'Nach dem Auftrag bekommt dein Kunde einen Link, vergibt Sterne und schreibt dir. Von dort geht es weiter zu deinem Google-Profil.' },
      { icon: CircleCheckBig, titel: 'Regeln und Freigaben', text: 'Du legst fest, wann Polier dir etwas vorlegt: die Erinnerung an die offene Rechnung, die Nachfrage zum Angebot, die Bitte um eine Bewertung. Raus geht nur, was du freigibst.' },
      { icon: CalendarClock, titel: 'Online-Termine', text: 'Eigene Buchungsseite mit Terminarten, Dauer und Puffer. Frei ist, was Wochenplan und Plantafel hergeben.' },
    ],
  },
  {
    id: 'kundenseiten',
    name: 'Für deine Kunden',
    titel: 'Dein Kunde braucht kein Konto.',
    text: 'Ein Link reicht. Er öffnet ihn am Handy, du siehst, wann.',
    funktionen: [
      { icon: FileSignature, titel: 'Angebot online', text: 'Ansehen, mit Unterschrift annehmen oder ablehnen. Aus der Annahme wird der Auftrag.' },
      { icon: QrCode, titel: 'Rechnung mit GiroCode', text: 'Die Rechnung per Link. Dein Kunde scannt den Code mit seiner Banking-App und überweist.' },
      { icon: ListChecks, titel: 'Projektseite', text: 'Stand des Auftrags, die nächsten Einsätze und die Protokolle, die du freigibst.' },
      { icon: Camera, titel: 'Abschlussbericht', text: 'Was gemacht wurde, mit den Fotos, die du auswählst.' },
      { icon: Link2, titel: 'Kundenlinks', text: 'Alle Links an einem Ort: Ablauf, Zugriffe, Sperren und Verlängern.' },
    ],
  },
  {
    id: 'betrieb',
    name: 'Betrieb',
    titel: 'Passt sich deinem Betrieb an.',
    text: 'Polier läuft im Browser, auf dem Rechner im Büro und auf dem Handy auf der Baustelle.',
    funktionen: [
      { icon: Users, titel: 'Rollen', text: 'Inhaber, Büro, Monteur. Angebote, Rechnungen und Auswertung bleiben im Büro.' },
      { icon: Smartphone, titel: 'Auf dem Handy', text: 'Polier lässt sich wie eine App installieren. Stempeln, Bautagebuch, Fotos und das Ausfüllen eines offenen Protokolls gehen auch ohne Netz, Polier trägt nach.' },
      { icon: SlidersHorizontal, titel: 'Eigene Felder und Nummern', text: 'Eigene Felder an Kunde, Objekt und Auftrag. Nummernkreise je Belegart, Textbausteine für Angebot und Rechnung.' },
      { icon: ShieldCheck, titel: 'Storno statt Löschen', text: 'Rechnungen werden festgeschrieben und per Storno korrigiert. Änderungen und Buchungen stehen im Verlauf der Rechnung.' },
    ],
  },
]

/** Was Polier noch nicht selbst erledigt. Steht auf der Funktionsseite, damit niemand im Test danach sucht. */
export const NOCH_NICHT = [
  { titel: 'Mails verschickst du selbst', text: 'Angebote, Rechnungen und Kundenlinks gehen über dein Mailprogramm oder WhatsApp raus. Polier bereitet den Text vor.' },
  { titel: 'Kontoauszug als Datei', text: 'Zahlungen holt Polier noch nicht von der Bank ab. Du liest den Kontoauszug als CSV ein.' },
  { titel: 'Überweisen statt Karte', text: 'Online bezahlen kann dein Kunde noch nicht. Auf der Rechnung steht der GiroCode für die Banking-App.' },
] as const
