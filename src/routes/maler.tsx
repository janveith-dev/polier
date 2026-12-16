import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight, BookOpenCheck, CalendarRange, Camera, ClipboardCheck, FileText, PackageCheck, Receipt, Users, type LucideIcon } from 'lucide-react'
import { AufmassAnsicht } from '#/components/landing/aufmass-ansicht'
import { Abschnitt, AbschnittKopf, LandingRahmen } from '#/components/landing/rahmen'
import { AbschlussCta, PreisTeaser } from '#/components/landing/sektionen'
import { KnopfLink } from '#/components/ui/knopf'
import { TARIF, preis } from '#/features/einstellungen/preise'
import { UEBERMESSEN_BIS_M2 } from '#/features/aufmass/rechnen'
import { menge as mengeText } from '#/lib/geld'
import { TRIAL_TAGE } from '#/lib/kontext'

const TITEL = 'Software für Maler und Lackierer – Polier | Aufmaß, Angebot, Rechnung'
const BESCHREIBUNG =
  'Aufmaß am Handy, Angebot aus den Flächen, Rechnung als XRechnung. Polier rechnet Wand, Decke und Boden aus deinen Maßen, auf Wunsch nach VOB übermessen. 30 Tage kostenlos testen.'

const GRENZE = mengeText(UEBERMESSEN_BIS_M2)

const FAQ = [
  {
    frage: 'Rechnet Polier das Aufmaß nach VOB?',
    antwort: `Das entscheidest du je Aufmaß. Mit dem Haken „Nach VOB übermessen“ zieht Polier Öffnungen bis ${GRENZE} m² Einzelgröße nicht ab (VOB/C DIN 18363). Ohne Haken werden alle Öffnungen abgezogen.`,
  },
  {
    frage: 'Was ist mit Räumen, die nicht rechteckig sind?',
    antwort:
      'Polier rechnet jeden Raum als Rechteck aus Länge, Breite und Höhe. Nischen, Schrägen und Vorsprünge trägst du als Zuschlag in m² ein, mit Minus ziehst du ab. Für alles andere gibt es an jeder Leistung die Formel.',
  },
  {
    frage: 'Kann mein Geselle das Aufmaß aufnehmen?',
    antwort: 'Ja. Monteure nehmen Räume, Abzüge, Fotos und Leistungen auf. Den Katalog sehen sie dabei ohne Preise, Angebote sehen sie gar nicht.',
  },
  {
    frage: 'Kann ich meinen Laser-Entfernungsmesser anschließen?',
    antwort: 'Noch nicht. Die Maße tippst du ein, am besten gleich vor Ort am Handy.',
  },
  {
    frage: 'Wer steht für die Flächen gerade?',
    antwort: 'Du. Polier rechnet aus deinen Maßen und zeigt die Rechnung auf dem Aufmaßblatt, damit du sie nachvollziehen kannst. Ob die Maße stimmen, prüfst und verantwortest du.',
  },
  {
    frage: 'Was kostet Polier?',
    antwort: `${preis(TARIF.planMonat)} netto im Monat je Betrieb, ein Nutzer ist enthalten. Jeder weitere Nutzer kostet ${preis(TARIF.platzMonat)} netto im Monat. Das Aufmaß ist wie alle Funktionen dabei.`,
  },
]

export const Route = createFileRoute('/maler')({
  head: () => ({
    meta: [
      { title: TITEL },
      { name: 'description', content: BESCHREIBUNG },
      { property: 'og:title', content: TITEL },
      { property: 'og:description', content: BESCHREIBUNG },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: 'de_DE' },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.frage, acceptedAnswer: { '@type': 'Answer', text: f.antwort } })),
        }),
      },
    ],
  }),
  component: Maler,
})

const SCHRITTE = [
  { titel: 'Raum aufnehmen', text: 'Länge, Breite, Höhe. Türen und Fenster ziehst du mit einem Tipp ab, Nischen und Schrägen kommen als Zuschlag dazu.' },
  { titel: 'Leistungen zuordnen', text: 'Wände streichen, Decke streichen, Türen lackieren. Du wählst aus deinem Katalog, die Menge kommt aus der Fläche. Im nächsten Raum übernimmst du die Leistungen mit einem Tipp.' },
  { titel: 'Angebot anlegen', text: 'Das Blitzangebot setzt Mengen und Katalogpreise ein, auf Wunsch nach Räumen gegliedert. Du gehst einmal drüber und schickst den Link.' },
  { titel: 'Kunde unterschreibt', text: 'Am Handy, ohne Konto. Du siehst, wann er das Angebot geöffnet hat. Aus der Annahme wird der Auftrag.' },
]

const REGELN = [
  { formel: 'Wand', text: 'Umfang × Höhe, plus Zuschlag, minus Türen, Fenster und Öffnungen.' },
  { formel: 'Decke', text: 'Länge × Breite, plus Zuschlag für Schrägen oder Versprünge.' },
  { formel: 'Boden', text: 'Länge × Breite.' },
  { formel: 'Umfang', text: 'Einmal um den Raum, abzüglich der Türbreiten. Passt für Sockelleisten.' },
  { formel: 'VOB', text: `Auf Wunsch werden Öffnungen bis ${GRENZE} m² übermessen und nicht abgezogen (DIN 18363).` },
  { formel: 'Formel', text: 'Für alles, was keine ganze Fläche ist. „L × H“ ist die Akzentwand, „(L + B) × 2 × 0,3“ der Fries.' },
]

const DAZU: { icon: LucideIcon; titel: string; text: string }[] = [
  { icon: BookOpenCheck, titel: 'Starter-Katalog für Maler', text: 'Abdecken, Spachteln, Tiefgrund, Streichen, Tapezieren, Lackieren. Die üblichen Leistungen lädst du mit einem Klick, die Preise stellst du auf deine um.' },
  { icon: Users, titel: 'Geselle misst, Büro kalkuliert', text: 'Dein Geselle nimmt das Aufmaß auf und wählt die Leistungen, ohne Preise zu sehen. Das Angebot macht das Büro.' },
  { icon: Camera, titel: 'Fotos am Raum', text: 'Untergrund, Schäden, Farbton. Die Fotos hängen direkt am Raum, aufgenommen mit der Handykamera.' },
  { icon: FileText, titel: 'Zwei Qualitäten, ein Angebot', text: 'Alternativ- und Bedarfspositionen stehen im Angebot, ohne die Summe zu verändern. Dazu Rabatt je Position und Nachlass aufs Ganze.' },
  { icon: CalendarRange, titel: 'Plantafel und Stempeluhr', text: 'Du planst, wer wann wo streicht. Die Zeiten stempelt das Team am Handy, direkt auf den Auftrag.' },
  { icon: PackageCheck, titel: 'Material bestellen', text: 'Aus dem angenommenen Angebot schlägt Polier die Bestellung vor. Das Lager kennt die Mindestmenge für Farbe und Vlies.' },
  { icon: ClipboardCheck, titel: 'Übergabe mit Unterschrift', text: 'Die Vorlage „Übergabe Malerarbeiten“ ist dabei. Mängelliste, Fotos und beide Unterschriften am Handy.' },
  { icon: Receipt, titel: 'Abschlag und Schlussrechnung', text: 'Als XRechnung, mit Lohnanteil nach § 35a für Privatkunden und Steuerschuldumkehr nach § 13b am Bau.' },
]

function Maler() {
  return (
    <LandingRahmen>
      <section className="bg-graphit text-white">
        <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 pb-14 pt-14 sm:px-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:pb-20 lg:pt-20">
          <div>
            <p className="eyebrow !text-mass">Für Maler und Lackierer</p>
            <h1 className="mt-3 text-[48px] leading-[0.98] sm:text-[64px]">
              Zweimal messen, <span className="block text-signal">einmal streichen.</span>
            </h1>
            <p className="mt-5 font-display text-[26px] font-semibold leading-tight text-white/90">Aufmaß am Handy. Angebot am selben Abend.</p>
            <p className="mt-3 max-w-lg text-lg text-white/70">
              Polier rechnet Wand, Decke und Boden aus deinen Maßen, ordnet die Leistungen zu und macht daraus das Angebot. Ohne Zettel, ohne Abtippen, ohne Excel.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <KnopfLink to="/registrieren">
                {TRIAL_TAGE} Tage kostenlos testen
                <ArrowRight className="h-4 w-4" />
              </KnopfLink>
              <Link to="/funktionen" className="inline-flex h-10 items-center justify-center gap-2 rounded-knopf border border-white/30 px-4 text-[15px] font-semibold text-white hover:bg-white/10">
                Alle Funktionen
              </Link>
            </div>
            <p className="mt-4 text-sm text-white/60">Ohne Zahlungsmittel. Den Starter-Katalog für Maler lädst du mit einem Klick.</p>
          </div>
          <AufmassAnsicht />
        </div>
        <div className="masskante" aria-hidden />
      </section>

      <Abschnitt className="bg-white">
        <AbschnittKopf kicker="Ablauf" titel="Vom Aufmaß zum Auftrag in vier Schritten." />
        <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {SCHRITTE.map((s, i) => (
            <li key={s.titel} className="border-t-2 border-graphit pt-4">
              <span className="zahl text-sm font-medium text-grau">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-1 text-[21px]">{s.titel}</h3>
              <p className="mt-1.5 text-grau">{s.text}</p>
            </li>
          ))}
        </ol>
      </Abschnitt>

      <Abschnitt>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
          <div>
            <p className="eyebrow !text-grau">Rechenregeln</p>
            <h2 className="mt-2 text-[34px] leading-[1.1] sm:text-[42px]">So rechnet Polier. Zum Nachrechnen.</h2>
            <p className="mt-3 text-lg text-grau">
              Jeder Raum steht mit zwei Nachkommastellen auf dem Aufmaßblatt, die Summe addiert die Räume. So kommst du mit dem Taschenrechner auf dieselbe Zahl.
            </p>
            <p className="mt-4 rounded-kachel border border-stahl/25 bg-stahl-tint px-4 py-3">Polier rechnet aus deinen Maßen. Ob sie stimmen, prüfst und verantwortest du.</p>
          </div>
          <dl className="overflow-hidden rounded-karte border border-linie bg-white shadow-karte">
            {REGELN.map((r) => (
              <div key={r.formel} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4 border-b border-linie px-5 py-4 last:border-b-0">
                <dt className="eyebrow !text-graphit pt-1">{r.formel}</dt>
                <dd>{r.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Abschnitt>

      <Abschnitt className="bg-white">
        <AbschnittKopf kicker="Rund um den Auftrag" titel="Was Maler sonst noch brauchen." text="Das Aufmaß ist der Anfang. Der Rest des Auftrags läuft im selben System." />
        <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
          {DAZU.map((f) => (
            <li key={f.titel}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-signal-tint">
                <f.icon className="h-5 w-5 text-signal" strokeWidth={1.7} aria-hidden />
              </span>
              <h3 className="mt-3 text-[20px] leading-tight">{f.titel}</h3>
              <p className="mt-1 text-grau">{f.text}</p>
            </li>
          ))}
        </ul>
      </Abschnitt>

      <Abschnitt>
        <AbschnittKopf kicker="Fragen" titel="Kurz gefragt." />
        <dl className="grid max-w-4xl gap-x-10 gap-y-7 md:grid-cols-2">
          {FAQ.map((f) => (
            <div key={f.frage}>
              <dt className="font-display text-[21px] font-semibold leading-tight">{f.frage}</dt>
              <dd className="mt-1.5 text-grau">{f.antwort}</dd>
            </div>
          ))}
        </dl>
      </Abschnitt>

      <PreisTeaser />
      <AbschlussCta />
    </LandingRahmen>
  )
}
