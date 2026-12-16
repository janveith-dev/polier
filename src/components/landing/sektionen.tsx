import { Link } from '@tanstack/react-router'
import { ArrowRight, CalendarRange, Check, ChevronRight, FileSignature, Filter, HardHat, Receipt, Wrench, type LucideIcon } from 'lucide-react'
import { KnopfLink, knopfKlassen } from '#/components/ui/knopf'
import { ENTHALTEN, JAHRESRABATT, TARIF, preis } from '#/features/einstellungen/preise'
import { GEWERKE, TRIAL_TAGE, type Gewerk } from '#/lib/kontext'
import { Abschnitt, AbschnittKopf } from './rahmen'
import { Produktansicht } from './produktansicht'

// Die Abschnitte der Startseite. Beworben wird nur, was es in dieser Version
// gibt. Kommt ein Modul dazu, gehört es hierher und in ENTHALTEN.

const sekundaerDunkel = 'inline-flex h-10 items-center justify-center gap-2 rounded-knopf border border-white/30 px-4 text-[15px] font-semibold text-white hover:bg-white/10'

export function Hero() {
  return (
    <section className="bg-graphit text-white">
      <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 pb-14 pt-14 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pb-20 lg:pt-20">
        <div>
          <p className="eyebrow !text-mass">Software fürs Handwerk</p>
          <h1 className="mt-3 text-[52px] leading-[0.98] sm:text-[68px]">
            Dein Betrieb. <span className="block text-signal">Im Griff.</span>
          </h1>
          <p className="mt-5 font-display text-[26px] font-semibold leading-tight text-white/90">Von der Anfrage bis zur Rechnung.</p>
          <p className="mt-3 max-w-md text-lg text-white/70">
            Anfragen, Angebote, Baustelle, Rechnung: Polier hält alles zusammen. Angebot raus, Termin drin, Rechnung weg. Feierabend.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <KnopfLink to="/registrieren">
              {TRIAL_TAGE} Tage kostenlos testen
              <ArrowRight className="h-4 w-4" />
            </KnopfLink>
            <Link to="/" hash="funktionen" className={sekundaerDunkel}>
              Funktionen ansehen
            </Link>
          </div>
          <p className="mt-4 text-sm text-white/60">Ohne Zahlungsmittel. Endet automatisch. Alle Module sind dabei.</p>
        </div>
        <Produktansicht />
      </div>

      <div className="border-t border-white/10 bg-graphit-2">
        <ol className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-5 px-4 py-6 sm:px-6 lg:grid-cols-4">
          {[
            { titel: 'Anfrage', text: 'Landet in der Pipeline' },
            { titel: 'Angebot', text: 'Online angenommen' },
            { titel: 'Baustelle', text: 'Zeiten, Bautagebuch, Mängel' },
            { titel: 'Rechnung', text: 'E-Rechnung und DATEV' },
          ].map((s, i) => (
            <li key={s.titel} className="flex items-center gap-3">
              <span className="zahl flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-graphit-3 text-sm text-mass">{i + 1}</span>
              <span className="min-w-0">
                <span className="block font-semibold">{s.titel}</span>
                <span className="block text-sm text-white/60">{s.text}</span>
              </span>
              {i < 3 && <ChevronRight className="ml-auto hidden h-5 w-5 text-white/25 lg:block" aria-hidden />}
            </li>
          ))}
        </ol>
      </div>
      <div className="masskante" aria-hidden />
    </section>
  )
}

export function Statement() {
  return (
    <Abschnitt className="bg-white">
      <p className="max-w-4xl font-display text-[28px] font-semibold leading-snug sm:text-[36px]">
        Polier ist die Software für Handwerksbetriebe, die den ganzen Auftrag zusammenhält: Kunden, Anfragen, Angebote, Plantafel, Zeiten und Rechnungen an einem
        Ort.
      </p>
      <ul className="mt-8 flex flex-wrap gap-2">
        {['Rollen für Büro und Monteure', 'Läuft auf dem Handy', 'E-Rechnung als XRechnung', 'DATEV-Export', 'Storno statt Löschen', 'Digitale Unterschrift'].map((c) => (
          <li key={c} className="rounded-full border border-linie-stark bg-beton px-3.5 py-1.5 text-sm font-semibold">
            {c}
          </li>
        ))}
      </ul>
    </Abschnitt>
  )
}

const MODULE: { icon: LucideIcon; titel: string; leitsatz: string; punkte: string[] }[] = [
  {
    icon: Filter,
    titel: 'Anfrage & Pipeline',
    leitsatz: 'Jede Anfrage landet an einem Ort – und keine bleibt liegen.',
    punkte: ['Kanban von der Anfrage bis zum Auftrag', 'Quelle und Verlustgrund je Anfrage', 'Nachfassen mit Erinnerung'],
  },
  {
    icon: FileSignature,
    titel: 'Angebot & Kundenportal',
    leitsatz: 'Vom Aufmaß zum unterschriebenen Angebot – ohne Papier.',
    punkte: ['Blitzangebot aus Aufmaß und Katalog', 'Kunde nimmt online mit Unterschrift an', 'Du siehst, wann er es geöffnet hat', 'Aus der Annahme wird der Auftrag'],
  },
  {
    icon: CalendarRange,
    titel: 'Plantafel & Zeiterfassung',
    leitsatz: 'Wer ist wo – und wie lange?',
    punkte: ['Wochenplan je Mitarbeiter', 'Stempeluhr am Handy', 'Zeiten direkt am Auftrag', 'Monteure sehen ihre Woche'],
  },
  {
    icon: HardHat,
    titel: 'Baustelle',
    leitsatz: 'Nachweise, die im Streitfall halten.',
    punkte: ['Aufmaß je Raum, vor Ort am Handy', 'Bautagebuch mit Fotos', 'Mängel mit Foto und Frist', 'Abnahme und Nachträge am Auftrag'],
  },
  {
    icon: Receipt,
    titel: 'Rechnung',
    leitsatz: 'Geld rein – ohne Excel und ohne Nachfragen beim Steuerberater.',
    punkte: ['Abschlags- und Schlussrechnung', 'E-Rechnung als XRechnung', 'Dreistufiges Mahnwesen', 'DATEV-Export'],
  },
  {
    icon: Wrench,
    titel: 'Wartung & Gewährleistung',
    leitsatz: 'Wiederkehrende Umsätze, die sich selbst erinnern.',
    punkte: ['Wartungsverträge mit Fälligkeitsautomatik', 'Anlagen mit Seriennummern', 'Gewährleistung nach VOB oder BGB'],
  },
]

export function Module() {
  return (
    <Abschnitt id="funktionen" className="scroll-mt-16">
      <AbschnittKopf kicker="Funktionen" titel="Alles entlang des Auftrags." text="Sechs Module, die zusammenarbeiten – nichts, was du einzeln zusammensuchen musst." />
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {MODULE.map((m) => (
          <article key={m.titel} className="rounded-karte border border-linie bg-white p-6 shadow-karte">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-signal-tint">
              <m.icon className="h-5 w-5 text-signal" strokeWidth={1.7} aria-hidden />
            </div>
            <h3 className="mt-4 text-[22px]">{m.titel}</h3>
            <p className="mt-1.5 text-grau">{m.leitsatz}</p>
            <ul className="mt-4 flex flex-col gap-2 border-t border-linie pt-4">
              {m.punkte.map((p) => (
                <li key={p} className="flex gap-2.5">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-erfolg" strokeWidth={2.2} aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <Link to="/funktionen" className={`mt-8 ${knopfKlassen('sekundaer')}`}>
        Alle Funktionen im Überblick
        <ArrowRight className="h-4 w-4" />
      </Link>
    </Abschnitt>
  )
}

const SCHRITTE = [
  { titel: 'Anfrage kommt rein', text: 'Du legst sie an, sie steht in der Pipeline. Mit Quelle, Ort und Wert.' },
  { titel: 'Besichtigung vor Ort', text: 'Der Termin steht an der Anfrage und auf der Plantafel.' },
  { titel: 'Angebot, online angenommen', text: 'Der Kunde bekommt einen Link und unterschreibt am Handy.' },
  { titel: 'Einsatz geplant, Team informiert', text: 'Aus dem Angebot wird der Auftrag. Du planst, wer wann hinfährt.' },
  { titel: 'Baustelle dokumentiert', text: 'Zeiten, Bautagebuch und Mängel landen am Auftrag. Die Abnahme auch.' },
  { titel: 'Rechnung raus, Zahlung im Blick', text: 'Abschlag oder Schlussrechnung aus dem Auftrag. Polier erinnert an offene Posten.' },
]

export function Ablauf() {
  return (
    <Abschnitt className="bg-white">
      <AbschnittKopf kicker="Ablauf" titel="Ein Auftrag, sechs Schritte." />
      <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {SCHRITTE.map((s, i) => (
          <li key={s.titel} className="border-t-2 border-graphit pt-4">
            <span className="zahl text-sm font-medium text-grau">{String(i + 1).padStart(2, '0')}</span>
            <h3 className="mt-1 text-[21px]">{s.titel}</h3>
            <p className="mt-1.5 text-grau">{s.text}</p>
          </li>
        ))}
      </ol>
    </Abschnitt>
  )
}

const GEWERK_BEISPIELE: Record<Gewerk, string[]> = {
  shk: ['Heizungswartung mit Fälligkeit', 'Anlagen mit Seriennummer', 'Abnahme und Gewährleistung'],
  elektro: ['Anlagenakte je Kunde', 'Wiederkehrende Prüfungen als Wartung', 'Mängel mit Frist'],
  maler: ['Aufmaß je Raum, Angebot aus der Fläche', 'Wochenplan fürs Team', 'Abschlag und Schlussrechnung'],
  trockenbau: ['Nachträge am Auftrag', 'Abschlagsrechnungen', 'Steuerschuldumkehr nach § 13b'],
}

export function Gewerke() {
  return (
    <Abschnitt className="bg-graphit">
      <AbschnittKopf hell kicker="Gewerke" titel="Gebaut für dein Gewerk." />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {(['shk', 'elektro', 'maler', 'trockenbau'] as const).map((g) => (
          <article key={g} className="flex flex-col rounded-karte border border-graphit-3 bg-graphit-2 p-6">
            <h3 className="eyebrow !text-mass">{GEWERKE[g].name}</h3>
            <p className="mt-3 font-display text-[25px] font-semibold leading-tight text-white">{GEWERKE[g].spruch}</p>
            <ul className="mt-5 flex flex-col gap-1.5 border-t border-graphit-3 pt-4 text-white/75">
              {GEWERK_BEISPIELE[g].map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            {g === 'maler' && (
              <Link to="/maler" className="mt-auto inline-flex items-center gap-1.5 pt-5 font-semibold text-white hover:text-mass">
                Mehr für Maler
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </article>
        ))}
      </div>
    </Abschnitt>
  )
}

export function PreisTeaser() {
  return (
    <Abschnitt id="preise" className="scroll-mt-16">
      <AbschnittKopf kicker="Preise" titel="Ein Preis. Alles drin." text="Keine Module, keine Provision, keine versteckten Pauschalen." />
      <div className="overflow-hidden rounded-karte border border-linie bg-white shadow-karte">
        <div className="masskante" aria-hidden />
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-2">
          <div>
            <p className="font-display text-[64px] font-semibold leading-none">
              {preis(TARIF.planMonat)} <span className="font-sans text-lg font-normal text-grau">netto / Monat je Betrieb</span>
            </p>
            <p className="mt-4 text-lg">
              Ein Nutzer ist enthalten. Jeder weitere kostet {preis(TARIF.platzMonat)} netto / Monat. Jährlich zahlst du {preis(TARIF.planJahr)} und sparst{' '}
              {JAHRESRABATT} %.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <KnopfLink to="/registrieren">{TRIAL_TAGE} Tage kostenlos testen</KnopfLink>
              <Link to="/preise" className={knopfKlassen('sekundaer')}>
                Alle Preisdetails
              </Link>
            </div>
            <p className="mt-4 text-sm text-grau">Alle Module sind immer dabei – auch im Test.</p>
          </div>
          <ul className="flex flex-col gap-2.5 lg:border-l lg:border-linie lg:pl-8">
            {ENTHALTEN.map((punkt) => (
              <li key={punkt} className="flex gap-2.5 text-lg">
                <Check className="mt-1.5 h-4 w-4 shrink-0 text-erfolg" strokeWidth={2.2} aria-hidden />
                {punkt}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Abschnitt>
  )
}

export function AbschlussCta() {
  return (
    <section className="border-t border-linie bg-white">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center px-4 py-16 text-center sm:px-6 lg:py-24">
        <h2 className="text-[40px] leading-[1.05] sm:text-[54px]">Weniger Büro. Mehr Handwerk.</h2>
        <p className="mt-3 max-w-md text-lg text-grau">{TRIAL_TAGE} Tage kostenlos, ohne Zahlungsmittel, ohne Kündigung.</p>
        <KnopfLink to="/registrieren" className="mt-7">
          Jetzt testen
          <ArrowRight className="h-4 w-4" />
        </KnopfLink>
      </div>
    </section>
  )
}
