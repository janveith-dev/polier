import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { LandingRahmen } from '#/components/landing/rahmen'
import { AbschlussCta } from '#/components/landing/sektionen'
import { KnopfLink } from '#/components/ui/knopf'
import { ENTHALTEN, JAHRESRABATT, TARIF, preis } from '#/features/einstellungen/preise'
import { cn } from '#/lib/cn'
import { TRIAL_TAGE } from '#/lib/kontext'

const TITEL = 'Preise – Polier | Ein Preis, alle Module'
const BESCHREIBUNG =
  'Polier kostet 49 € netto / Monat je Betrieb, alle Module inklusive. Ein Nutzer ist enthalten, jeder weitere kostet 20 € netto / Monat. 30 Tage kostenlos testen.'

export const Route = createFileRoute('/preise')({
  head: () => ({
    meta: [
      { title: TITEL },
      { name: 'description', content: BESCHREIBUNG },
      { property: 'og:title', content: TITEL },
      { property: 'og:description', content: BESCHREIBUNG },
    ],
  }),
  component: Preise,
})

type Intervall = 'monat' | 'jahr'

const TEST = [`${TRIAL_TAGE} Tage kostenlos`, 'Ohne Zahlungsmittel', 'Endet automatisch', 'Daten bleiben erhalten', 'Mit Abo geht es an derselben Stelle weiter']

const FAQ = [
  { frage: 'Brauche ich eine Kreditkarte für den Test?', antwort: 'Nein. Du legst deinen Betrieb an und legst los – ohne Zahlungsmittel. Beim Teststart schließt du kein Abo ab.' },
  {
    frage: `Was passiert nach den ${TRIAL_TAGE} Tagen?`,
    antwort:
      'Polier schaltet in den Lesemodus: Du kommst weiterhin an deine Daten, kannst aber nichts mehr neu anlegen. Es wird nichts abgebucht. Sobald du ein Abo startest, geht es an derselben Stelle weiter.',
  },
  {
    frage: 'Was kostet Polier?',
    antwort: `${preis(TARIF.planMonat)} netto im Monat je Betrieb, ein Nutzer ist enthalten. Jeder weitere Nutzer kostet ${preis(TARIF.platzMonat)} netto im Monat.`,
  },
  { frage: 'Gibt es Module, Staffeln oder Provisionen?', antwort: 'Nein. Ein Tarif, alle Module, keine Provision, keine Einrichtungsgebühr.' },
  {
    frage: 'Zählen Monteure ohne eigenes Konto als Nutzer?',
    antwort: 'Nein. Du kannst Mitarbeiter anlegen und einplanen, ohne dass sie ein Konto haben. Ein Platz zählt erst, wenn sich jemand selbst anmeldet.',
  },
  {
    frage: 'Ist die E-Rechnung dabei?',
    antwort: 'Ja. Polier erzeugt Rechnungen als XRechnung und schreibt sie fest. Korrigiert wird per Storno, nicht durch Löschen.',
  },
  { frage: 'Kann mein Steuerberater die Daten übernehmen?', antwort: 'Ja, über den DATEV-Export deiner Rechnungen.' },
  { frage: 'Funktioniert Polier auf dem Handy?', antwort: 'Ja. Monteure sehen ihre Woche, stempeln Zeiten und schreiben ins Bautagebuch – direkt im Browser am Handy.' },
]

function Preise() {
  const [intervall, setIntervall] = useState<Intervall>('monat')
  const jahr = intervall === 'jahr'

  return (
    <LandingRahmen>
      <section className="bg-graphit text-white">
        <div className="mx-auto max-w-[1200px] px-4 pb-12 pt-14 sm:px-6 lg:pb-16 lg:pt-20">
          <p className="eyebrow !text-mass">Preise</p>
          <h1 className="mt-3 text-[52px] leading-[0.98] sm:text-[68px]">
            Ehrlich <span className="whitespace-nowrap text-signal">gerechnet.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/70">
            Ein Preis je Betrieb, alle Module inklusive. Weitere Nutzer kosten den gleichen Einheitspreis – keine Staffeln, keine Provision.
          </p>
        </div>
        <div className="masskante" aria-hidden />
      </section>

      <section>
        <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:py-16">
          <div className="mb-6 inline-flex rounded-knopf border border-linie-stark bg-white p-1" role="group" aria-label="Abrechnung">
            {(
              [
                { wert: 'monat', label: 'Monatlich' },
                { wert: 'jahr', label: `Jährlich · ${JAHRESRABATT} % sparen` },
              ] as const
            ).map((o) => (
              <button
                key={o.wert}
                type="button"
                aria-pressed={intervall === o.wert}
                onClick={() => setIntervall(o.wert)}
                className={cn(
                  'h-9 rounded-lg px-4 text-[15px] font-semibold transition-colors',
                  intervall === o.wert ? 'bg-graphit text-white' : 'text-grau hover:text-graphit',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <article className="rounded-karte border border-linie bg-white p-6 shadow-karte sm:p-8">
              <h2 className="eyebrow !text-grau">Polier · ein Tarif, alles drin</h2>
              <p className="mt-3 font-display text-[64px] font-semibold leading-none" data-testid="preis-plan">
                {preis(jahr ? TARIF.planJahr / 12 : TARIF.planMonat)} <span className="font-sans text-lg font-normal text-grau">netto / Monat je Betrieb</span>
              </p>
              <p className="mt-3 text-lg" data-testid="preis-zusatz">
                {jahr
                  ? `${preis(TARIF.planJahr)} pro Jahr – entspricht ${preis(TARIF.planJahr / 12)} im Monat, du sparst ${JAHRESRABATT} %.`
                  : 'Monatlich kündbar.'}
              </p>

              <dl className="mt-6 grid gap-4 border-t border-linie pt-6 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold">Nutzer</dt>
                  <dd className="text-grau">
                    {TARIF.inklusivPlaetze} Nutzer ist enthalten. Jeder weitere kostet{' '}
                    <span className="whitespace-nowrap font-semibold text-graphit" data-testid="preis-platz">
                      {jahr ? `${preis(TARIF.platzJahr)} netto / Jahr` : `${preis(TARIF.platzMonat)} netto / Monat`}
                    </span>
                    {jahr && ` (${preis(TARIF.platzJahr / 12)} im Monat)`}.
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Sonst nichts</dt>
                  <dd className="text-grau">Keine Module, keine Provision, keine Einrichtungsgebühr.</dd>
                </div>
              </dl>

              <h3 className="mt-7">Enthalten</h3>
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {ENTHALTEN.map((punkt) => (
                  <li key={punkt} className="flex gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-erfolg" strokeWidth={2.2} aria-hidden />
                    {punkt}
                  </li>
                ))}
              </ul>
              <KnopfLink to="/registrieren" className="mt-7">
                {TRIAL_TAGE} Tage kostenlos testen
              </KnopfLink>
            </article>

            <aside className="rounded-karte bg-graphit p-6 text-white sm:p-8">
              <h2 className="eyebrow !text-mass">Erst testen</h2>
              <p className="mt-3 font-display text-[34px] font-semibold leading-tight">{TRIAL_TAGE} Tage, alle Module, kein Risiko.</p>
              <ul className="mt-5 flex flex-col gap-2.5 text-white/85">
                {TEST.map((punkt) => (
                  <li key={punkt} className="flex gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-mass" strokeWidth={2.2} aria-hidden />
                    {punkt}
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-white/15 pt-5 text-sm text-white/60">Alle Preise netto zuzüglich Umsatzsteuer.</p>
            </aside>
          </div>
        </div>
      </section>

      <section className="border-t border-linie bg-white">
        <div className="mx-auto max-w-[820px] px-4 py-14 sm:px-6 lg:py-20">
          <h2 className="text-[34px] leading-[1.1] sm:text-[42px]">Häufige Fragen</h2>
          <div className="mt-6 divide-y divide-linie border-y border-linie">
            {FAQ.map((f) => (
              <details key={f.frage} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {f.frage}
                  <span className="zahl text-2xl leading-none text-grau transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="max-w-2xl pb-4 text-grau">{f.antwort}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <AbschlussCta />
    </LandingRahmen>
  )
}
