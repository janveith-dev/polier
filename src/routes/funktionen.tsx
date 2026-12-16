import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { Abschnitt, AbschnittKopf, LandingRahmen } from '#/components/landing/rahmen'
import { AbschlussCta, PreisTeaser } from '#/components/landing/sektionen'
import { BEREICHE, NOCH_NICHT } from '#/components/landing/funktionen-daten'
import { KnopfLink } from '#/components/ui/knopf'
import { TRIAL_TAGE } from '#/lib/kontext'

const TITEL = 'Funktionen – Polier | Was die Handwerkersoftware kann'
const BESCHREIBUNG =
  'Pipeline, Angebote, Aufmaß, Plantafel, Zeiterfassung, Protokolle, Rechnungen mit XRechnung und DATEV, Einkauf, Lager, Wartung und Kundenseiten. Alle Funktionen von Polier im Überblick.'

export const Route = createFileRoute('/funktionen')({
  head: () => ({
    meta: [
      { title: TITEL },
      { name: 'description', content: BESCHREIBUNG },
      { property: 'og:title', content: TITEL },
      { property: 'og:description', content: BESCHREIBUNG },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: 'de_DE' },
    ],
  }),
  component: Funktionen,
})

const ANZAHL = BEREICHE.reduce((s, b) => s + b.funktionen.length, 0)

function Funktionen() {
  return (
    <LandingRahmen>
      <section className="bg-graphit text-white">
        <div className="mx-auto max-w-[1200px] px-4 pb-12 pt-14 sm:px-6 lg:pb-16 lg:pt-20">
          <p className="eyebrow !text-mass">Funktionen</p>
          <h1 className="mt-3 max-w-3xl text-[46px] leading-[1] sm:text-[62px]">
            Was Polier kann. <span className="block text-signal">Punkt für Punkt.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/70">
            {ANZAHL} Funktionen in {BEREICHE.length} Bereichen, von der ersten Anfrage bis zur bezahlten Rechnung. Alle sind im Tarif und im Test dabei. Hier steht nur, was heute läuft.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <KnopfLink to="/registrieren">
              {TRIAL_TAGE} Tage kostenlos testen
              <ArrowRight className="h-4 w-4" />
            </KnopfLink>
            <Link to="/preise" className="inline-flex h-10 items-center justify-center gap-2 rounded-knopf border border-white/30 px-4 text-[15px] font-semibold text-white hover:bg-white/10">
              Preise ansehen
            </Link>
          </div>
        </div>
        <nav aria-label="Bereiche" className="border-t border-white/10 bg-graphit-2">
          <ul className="mx-auto flex max-w-[1200px] gap-1 overflow-x-auto px-2 py-2 sm:px-4">
            {BEREICHE.map((b) => (
              <li key={b.id} className="shrink-0">
                <a href={`#${b.id}`} className="inline-flex h-10 items-center gap-2 rounded-knopf px-3 text-[15px] font-semibold text-white/85 hover:bg-white/10 hover:text-white">
                  {b.name}
                  <span className="zahl text-xs text-white/50">{b.funktionen.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="masskante" aria-hidden />
      </section>

      {BEREICHE.map((b, i) => (
        <Abschnitt key={b.id} id={b.id} className={`scroll-mt-16 ${i % 2 === 0 ? 'bg-white' : ''}`}>
          <AbschnittKopf kicker={b.name} titel={b.titel} text={b.text} />
          <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {b.funktionen.map((f) => (
              <li key={f.titel} className="flex gap-3.5">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-signal-tint">
                  <f.icon className="h-5 w-5 text-signal" strokeWidth={1.7} aria-hidden />
                </span>
                <span className="min-w-0">
                  <h3 className="text-[20px] leading-tight">{f.titel}</h3>
                  <p className="mt-1 text-grau">{f.text}</p>
                </span>
              </li>
            ))}
          </ul>
        </Abschnitt>
      ))}

      <Abschnitt className="bg-graphit">
        <AbschnittKopf hell kicker="Gut zu wissen" titel="Was Polier noch nicht selbst macht." text="Damit du im Test nicht danach suchst. Diese drei Dinge erledigst du heute noch mit einem Handgriff mehr." />
        <ul className="grid gap-5 md:grid-cols-3">
          {NOCH_NICHT.map((n) => (
            <li key={n.titel} className="rounded-karte border border-graphit-3 bg-graphit-2 p-6">
              <h3 className="text-[21px] text-white">{n.titel}</h3>
              <p className="mt-2 text-white/75">{n.text}</p>
            </li>
          ))}
        </ul>
      </Abschnitt>

      <PreisTeaser />
      <AbschlussCta />
    </LandingRahmen>
  )
}
