import { Check, Mail } from 'lucide-react'
import { Badge, Karte, Meldung, type BadgeVariante } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { datum } from '#/lib/format'
import { TRIAL_TAGE, testtageUebrig, useKontext, type Abo } from '#/lib/kontext'
import { ENTHALTEN, JAHRESRABATT, TARIF, preis } from './preise'

function lage(abo: Abo): { badge: string; variante: BadgeVariante; titel: string; text: string } {
  const tage = testtageUebrig(abo)
  if (abo.status === 'test' && tage > 0) {
    return {
      badge: 'Test läuft',
      variante: 'signal',
      titel: `Noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'} im Test`,
      text: `Dein Test endet am ${datum(abo.test_endet_am)}. Danach schaltet Polier in den Lesemodus. Es wird nichts abgebucht, deine Daten bleiben erhalten.`,
    }
  }
  if (abo.status === 'aktiv') {
    return {
      badge: 'Abo aktiv',
      variante: 'erfolg',
      titel: abo.intervall === 'jahr' ? 'Jahresabo' : 'Monatsabo',
      text: abo.periode_endet_am ? `Der laufende Zeitraum endet am ${datum(abo.periode_endet_am)}.` : 'Alle Module sind freigeschaltet.',
    }
  }
  if (abo.status === 'zahlung_offen') {
    return {
      badge: 'Zahlung offen',
      variante: 'hinweis',
      titel: 'Die letzte Zahlung hat nicht geklappt',
      text: 'Du kannst weiterarbeiten. Bitte klär die Zahlung, sonst schaltet Polier in den Lesemodus.',
    }
  }
  if (abo.status === 'gekuendigt') {
    return {
      badge: 'Gekündigt',
      variante: 'neutral',
      titel: 'Dein Abo ist gekündigt',
      text: 'Polier ist im Lesemodus. Deine Daten bleiben erhalten, Neues anlegen geht nicht.',
    }
  }
  return {
    badge: 'Lesemodus',
    variante: 'hinweis',
    titel: 'Dein Test ist beendet',
    text: `Die ${TRIAL_TAGE} Tage sind um${abo.status === 'test' ? ` (seit ${datum(abo.test_endet_am)})` : ''}. Du kommst an alle Daten, kannst aber nichts Neues anlegen. Mit einem Abo geht es an derselben Stelle weiter.`,
  }
}

export function AboReiter() {
  const { abo } = useKontext()
  const l = lage(abo)
  const hatAbo = abo.status === 'aktiv' || abo.status === 'zahlung_offen'

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Karte className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2>{l.titel}</h2>
          <Badge variante={l.variante}>{l.badge}</Badge>
        </div>
        <p className="mt-2 text-grau">{l.text}</p>
      </Karte>

      <Karte>
        <div className="masskante rounded-t-karte" aria-hidden />
        <div className="grid gap-6 p-5 sm:grid-cols-2">
          <div>
            <p className="eyebrow">Ein Tarif, alles drin</p>
            <p className="mt-2 font-display text-[40px] font-semibold leading-none">
              {preis(TARIF.planMonat)} <span className="font-sans text-[15px] font-normal text-grau">netto / Monat je Betrieb</span>
            </p>
            <p className="mt-2 text-grau">Monatlich kündbar. Ein Nutzer ist enthalten.</p>
            <dl className="mt-4 flex flex-col gap-3 border-t border-linie pt-4">
              <div>
                <dt className="text-sm text-grau">Jährlich</dt>
                <dd>
                  <span className="zahl font-medium">{preis(TARIF.planJahr)}</span> netto / Jahr
                  <span className="block text-sm text-grau">
                    entspricht {preis(TARIF.planJahr / 12)} im Monat, {JAHRESRABATT} % gespart
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-sm text-grau">Jeder weitere Nutzer</dt>
                <dd>
                  <span className="zahl font-medium">{preis(TARIF.platzMonat)}</span> netto / Monat
                  <span className="block text-sm text-grau">jährlich {preis(TARIF.platzJahr)} netto / Jahr</span>
                </dd>
              </div>
            </dl>
          </div>
          <div>
            <p className="eyebrow">Enthalten</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {ENTHALTEN.map((punkt) => (
                <li key={punkt} className="flex gap-2.5">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-erfolg" strokeWidth={2.2} />
                  {punkt}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-grau">Keine Module, keine Provision, keine Einrichtungsgebühr.</p>
          </div>
        </div>
        {!hatAbo && (
          <div className="border-t border-linie p-5">
            <div className="flex flex-wrap items-center gap-3">
              <Knopf disabled aria-describedby="abo-hinweis">
                Abo starten
              </Knopf>
              <a
                href="mailto:hallo@bidcraft.de?subject=Polier%20Abo%20starten"
                className="inline-flex items-center gap-2 font-semibold text-graphit underline decoration-linie-stark underline-offset-4 hover:decoration-signal"
              >
                <Mail className="h-4 w-4" strokeWidth={1.7} />
                hallo@bidcraft.de
              </a>
            </div>
            <Meldung variante="stahl" className="mt-4">
              <span id="abo-hinweis">
                <strong>Die Online-Buchung ist in dieser Version noch nicht angeschlossen.</strong> Schreib uns an hallo@bidcraft.de, dann schalten wir dein Abo
                frei. Bis dahin wird nichts abgebucht.
              </span>
            </Meldung>
          </div>
        )}
      </Karte>
    </div>
  )
}
