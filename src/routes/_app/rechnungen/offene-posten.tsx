import { useMemo } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CircleCheck, Landmark } from 'lucide-react'
import { Badge, Karte, Laden, Leer, Seitenkopf, ZeilenLink } from '#/components/ui/bausteine'
import { KnopfLink } from '#/components/ui/knopf'
import { offen, offeneRechnungenAbfrage } from '#/features/bank/abfragen'
import { ALTERSKLASSEN, altersklasse, jeKunde, tageUeberfaellig, type Altersklasse } from '#/features/bank/offene-posten'
import { cn } from '#/lib/cn'
import { nurBuero } from '#/lib/kontext'
import { datum, isoDatum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { MAHNSTUFEN, RECHNUNG_TYPEN } from '#/lib/status'

export const Route = createFileRoute('/_app/rechnungen/offene-posten')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(offeneRechnungenAbfrage),
  component: OffenePosten,
})

const KLASSEN: Altersklasse[] = ['nicht_faellig', 'bis30', 'bis60', 'ueber60']
const KLASSEN_FARBE: Record<Altersklasse, string> = { nicht_faellig: '', bis30: 'text-hinweis', bis60: 'text-fehler', ueber60: 'text-fehler' }

function OffenePosten() {
  const { data: rechnungen = [], isPending } = useQuery(offeneRechnungenAbfrage)
  const heute = isoDatum()

  const posten = useMemo(
    () => rechnungen.map((r) => ({ ...r, kunde_name: r.kunden?.anzeigename ?? '', offen_cents: offen(r) })).filter((r) => r.offen_cents > 0),
    [rechnungen],
  )
  const summen = useMemo(() => {
    const s: Record<Altersklasse, { cents: number; anzahl: number }> = {
      nicht_faellig: { cents: 0, anzahl: 0 },
      bis30: { cents: 0, anzahl: 0 },
      bis60: { cents: 0, anzahl: 0 },
      ueber60: { cents: 0, anzahl: 0 },
    }
    for (const p of posten) {
      const k = altersklasse(p.faellig_am, heute)
      s[k].cents += p.offen_cents
      s[k].anzahl++
    }
    return s
  }, [posten, heute])
  const kunden = useMemo(() => jeKunde(posten, heute), [posten, heute])
  const gesamt = posten.reduce((s, p) => s + p.offen_cents, 0)

  return (
    <>
      <Seitenkopf
        titel="Offene Posten"
        zurueck={{ to: '/rechnungen' }}
        untertitel={
          gesamt > 0 ? (
            <>
              <span className="zahl">{euro(gesamt)}</span> stehen aus, verteilt auf {kunden.length === 1 ? 'einen Kunden' : `${kunden.length} Kunden`}
            </>
          ) : (
            'Wer dir noch Geld schuldet und seit wann'
          )
        }
        aktionen={
          <KnopfLink to="/rechnungen/kontoauszug" variante="sekundaer">
            <Landmark className="h-4 w-4" />
            Kontoauszug
          </KnopfLink>
        }
      />

      {isPending ? (
        <Laden />
      ) : posten.length === 0 ? (
        <Karte>
          <Leer icon={CircleCheck} titel="Keine offenen Posten" text="Alle festgeschriebenen Rechnungen sind bezahlt." />
        </Karte>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {KLASSEN.map((k) => (
              <Karte key={k} className="p-4">
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">{ALTERSKLASSEN[k]}</p>
                <p className={cn('zahl mt-1 text-[22px] font-medium leading-tight', summen[k].cents > 0 && KLASSEN_FARBE[k])}>{euro(summen[k].cents)}</p>
                <p className="mt-0.5 text-sm text-grau">
                  {summen[k].anzahl} {summen[k].anzahl === 1 ? 'Rechnung' : 'Rechnungen'}
                </p>
              </Karte>
            ))}
          </div>

          <div className="flex flex-col gap-4">
            {kunden.map((k) => (
              <Karte key={k.kunde_id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-linie px-5 py-3">
                  <Link to="/kunden/$kundeId" params={{ kundeId: k.kunde_id }} className="min-w-0 break-words font-display text-[19px] font-semibold hover:text-signal-hover">
                    {k.kunde_name}
                  </Link>
                  <span className="text-right">
                    <span className="zahl text-lg font-medium">{euro(k.offen_cents)}</span>
                    {k.ueberfaellig_cents > 0 && (
                      <span className="ml-2 text-sm text-fehler">
                        davon <span className="zahl">{euro(k.ueberfaellig_cents)}</span> überfällig
                      </span>
                    )}
                  </span>
                </div>
                <ul className="divide-y divide-linie">
                  {k.posten.map((p) => {
                    const tage = tageUeberfaellig(p.faellig_am, heute)
                    return (
                      <li key={p.id} className="flex flex-col gap-1 px-5 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
                        <ZeilenLink to="/rechnungen/$rechnungId" params={{ rechnungId: p.id }} className="min-w-0 break-words sm:flex-1">
                          <span className="zahl font-normal text-grau">{p.nummer}</span> {p.titel || RECHNUNG_TYPEN[p.typ]}
                        </ZeilenLink>
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          {p.faellig_am ? (
                            tage > 0 ? (
                              <span className="font-semibold text-fehler">
                                seit {tage} {tage === 1 ? 'Tag' : 'Tagen'} fällig
                              </span>
                            ) : (
                              <span className="text-grau">fällig {datum(p.faellig_am)}</span>
                            )
                          ) : null}
                          {p.mahnstufe > 0 && <Badge variante="hinweis">{MAHNSTUFEN[p.mahnstufe]}</Badge>}
                          {p.status === 'teilbezahlt' && <Badge variante="stahl">Teilzahlung</Badge>}
                          <span className="zahl ml-auto text-base">{euro(p.offen_cents)}</span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </Karte>
            ))}
          </div>
        </>
      )}
    </>
  )
}
