import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Check, CheckCheck, FileInput, MoreHorizontal, Pencil, Plus, Search, Trash2, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Menue, MenuePunkt, MenueTrenner, Reiter, Seitenkopf, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { loeschenMitDateien } from '#/features/dateien/abfragen'
import {
  eingangsrechnungenAbfrage,
  useEingangsrechnungLoeschen,
  useEingangsrechnungStatus,
  type EingangsrechnungZeile,
} from '#/features/eingangsrechnungen/abfragen'
import { EingangsrechnungDialog } from '#/features/eingangsrechnungen/eingangsrechnung-dialog'
import { ER_STATUS, KATEGORIEN, faelligkeit, type ErStatus, type Kategorie } from '#/features/eingangsrechnungen/rechnen'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum, isoDatum, relativ } from '#/lib/format'
import { euro } from '#/lib/geld'

export const Route = createFileRoute('/_app/eingangsrechnungen')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(eingangsrechnungenAbfrage),
  component: Eingangsrechnungen,
})

type Filter = 'offen' | 'bezahlt' | 'alle'

function Eingangsrechnungen() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: rechnungen = [], isPending } = useQuery(eingangsrechnungenAbfrage)
  const statusSetzen = useEingangsrechnungStatus()
  const loeschen = useEingangsrechnungLoeschen()
  const [filter, setFilter] = useState<Filter>('offen')
  const [suche, setSuche] = useState('')
  const [dialog, setDialog] = useState<{ offen: boolean; rechnung?: EingangsrechnungZeile }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<EingangsrechnungZeile | null>(null)
  const heute = isoDatum()

  const gruppen = useMemo(
    () =>
      ({
        offen: rechnungen.filter((r) => r.status !== 'bezahlt'),
        bezahlt: rechnungen.filter((r) => r.status === 'bezahlt'),
        alle: rechnungen,
      }) satisfies Record<Filter, EingangsrechnungZeile[]>,
    [rechnungen],
  )
  const summeOffen = gruppen.offen.reduce((s, r) => s + r.brutto_cents, 0)
  const summeUeberfaellig = gruppen.offen.filter((r) => faelligkeit(r, heute) === 'ueberfaellig').reduce((s, r) => s + r.brutto_cents, 0)
  const begriff = suche.trim().toLowerCase()
  const liste = gruppen[filter].filter(
    (r) =>
      begriff === '' ||
      r.lieferant_name.toLowerCase().includes(begriff) ||
      (r.nummer ?? '').toLowerCase().includes(begriff) ||
      (r.auftraege?.nummer ?? '').toLowerCase().includes(begriff) ||
      (r.auftraege?.titel ?? '').toLowerCase().includes(begriff),
  )

  const setze = (r: EingangsrechnungZeile, status: ErStatus, meldung: string) =>
    statusSetzen.mutate({ id: r.id, status }, { onSuccess: () => toast.success(meldung), onError: (e) => toast.error(e.message) })

  const zuordnung = (r: EingangsrechnungZeile) =>
    r.auftraege && r.auftrag_id ? (
      <Link to="/auftraege/$auftragId" params={{ auftragId: r.auftrag_id }} className="font-semibold text-stahl hover:underline">
        <span className="zahl">{r.auftraege.nummer}</span> {r.auftraege.titel}
      </Link>
    ) : (
      <span className="text-grau">{KATEGORIEN[r.kategorie as Kategorie] ?? r.kategorie}</span>
    )

  const faellig = (r: EingangsrechnungZeile) => {
    const lage = faelligkeit(r, heute)
    if (lage === 'bezahlt') return <span className="text-grau">bezahlt {datum(r.bezahlt_am)}</span>
    if (!r.faellig_am) return <span className="text-grau-hell">–</span>
    if (lage === 'ueberfaellig') return <span className="font-semibold text-fehler">{datum(r.faellig_am)} ({relativ(r.faellig_am)})</span>
    if (lage === 'bald') return <span className="font-semibold text-hinweis">{datum(r.faellig_am)} ({relativ(r.faellig_am)})</span>
    return <span>{datum(r.faellig_am)}</span>
  }

  const aktionen = (r: EingangsrechnungZeile) =>
    schreibbar && (
      <Menue
        ausloeser={
          <Knopf variante="still" groesse="klein" className="-mr-2" aria-label={`Aktionen für Rechnung von ${r.lieferant_name}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Knopf>
        }
      >
        {r.status === 'neu' && (
          <MenuePunkt icon={Check} onSelect={() => setze(r, 'geprueft', 'Als geprüft markiert')}>
            Geprüft
          </MenuePunkt>
        )}
        {r.status !== 'bezahlt' && (
          <MenuePunkt icon={CheckCheck} onSelect={() => setze(r, 'bezahlt', 'Als bezahlt markiert')}>
            Bezahlt
          </MenuePunkt>
        )}
        {r.status === 'bezahlt' && (
          <MenuePunkt icon={Undo2} onSelect={() => setze(r, 'geprueft', 'Wieder offen')}>
            Doch nicht bezahlt
          </MenuePunkt>
        )}
        <MenueTrenner />
        <MenuePunkt icon={Pencil} onSelect={() => setDialog({ offen: true, rechnung: r })}>
          Bearbeiten
        </MenuePunkt>
        <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(r)}>
          Löschen
        </MenuePunkt>
      </Menue>
    )

  return (
    <>
      <Seitenkopf
        titel="Eingangsrechnungen"
        untertitel={
          summeOffen !== 0 ? (
            <>
              <span className="zahl">{euro(summeOffen)}</span> zu zahlen
              {summeUeberfaellig > 0 && (
                <>
                  , davon <span className="zahl font-semibold text-fehler">{euro(summeUeberfaellig)}</span> überfällig
                </>
              )}
            </>
          ) : (
            'Was Lieferanten dir berechnen: je Auftrag oder als Betriebskosten'
          )
        }
        aktionen={
          schreibbar && (
            <Knopf onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              Rechnung erfassen
            </Knopf>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Reiter
          aktiv={filter}
          onWechsel={setFilter}
          werte={[
            { wert: 'offen', label: 'Offen', anzahl: gruppen.offen.length },
            { wert: 'bezahlt', label: 'Bezahlt' },
            { wert: 'alle', label: 'Alle' },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau-hell" />
          <Eingabe className="pl-9" placeholder="Lieferant, Nummer, Auftrag" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Eingangsrechnungen durchsuchen" />
        </div>
      </div>

      <Karte>
        {isPending ? (
          <Laden />
        ) : rechnungen.length === 0 ? (
          <Leer
            icon={FileInput}
            titel="Noch keine Eingangsrechnung"
            text="Erfass, was Lieferanten und Subunternehmer dir berechnen. Mit Auftrag siehst du in der Nachkalkulation, was die Baustelle wirklich gekostet hat."
            aktion={schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Rechnung erfassen</Knopf>}
          />
        ) : liste.length === 0 ? (
          <p className="px-5 py-8 text-center text-grau">{begriff ? 'Nichts gefunden.' : filter === 'offen' ? 'Alles bezahlt.' : 'Keine Rechnungen in dieser Ansicht.'}</p>
        ) : (
          <>
            <div className="hidden lg:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Lieferant</Th>
                    <Th>Datum</Th>
                    <Th>Fällig</Th>
                    <Th>Zuordnung</Th>
                    <Th>Status</Th>
                    <Th rechts>Netto</Th>
                    <Th rechts>Brutto</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {liste.map((r) => (
                    <tr key={r.id} className="hover:bg-beton/60">
                      <Td>
                        <button type="button" className="text-left font-semibold hover:text-signal-hover" onClick={() => setDialog({ offen: true, rechnung: r })}>
                          {r.lieferant_name}
                        </button>
                        {r.nummer && <span className="zahl block text-sm text-grau">{r.nummer}</span>}
                      </Td>
                      <Td className="whitespace-nowrap text-grau">{datum(r.rechnungsdatum)}</Td>
                      <Td className="whitespace-nowrap">{faellig(r)}</Td>
                      <Td className="max-w-[240px] truncate">{zuordnung(r)}</Td>
                      <Td>
                        <Badge variante={ER_STATUS[r.status as ErStatus].badge}>{ER_STATUS[r.status as ErStatus].label}</Badge>
                      </Td>
                      <Td zahl className="text-grau">
                        {euro(r.netto_cents)}
                      </Td>
                      <Td zahl className="font-semibold">
                        {euro(r.brutto_cents)}
                      </Td>
                      <Td rechts>{aktionen(r)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie lg:hidden">
              {liste.map((r) => (
                <li key={r.id} className="flex items-start gap-3 px-4 py-3">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDialog({ offen: true, rechnung: r })}>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="break-words font-semibold">{r.lieferant_name}</span>
                      <span className="zahl shrink-0 font-semibold">{euro(r.brutto_cents)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-grau">
                      {r.nummer ? <span className="zahl">{r.nummer} · </span> : null}
                      {datum(r.rechnungsdatum)}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <Badge variante={ER_STATUS[r.status as ErStatus].badge}>{ER_STATUS[r.status as ErStatus].label}</Badge>
                      {r.status !== 'bezahlt' && r.faellig_am && <span>fällig {faellig(r)}</span>}
                    </span>
                  </button>
                  {aktionen(r)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      {dialog.offen && <EingangsrechnungDialog rechnung={dialog.rechnung} onZu={() => setDialog({ offen: false })} />}
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(o) => !o && setZuLoeschen(null)}
        titel="Eingangsrechnung löschen?"
        text={`Die Rechnung von „${zuLoeschen?.lieferant_name}“ über ${euro(zuLoeschen?.brutto_cents)} wird mit ihrem Beleg gelöscht.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          void loeschenMitDateien('eingangsrechnung', [zuLoeschen.id], () => loeschen.mutateAsync(zuLoeschen.id))
            .then(() => {
              toast.success('Rechnung gelöscht')
              setZuLoeschen(null)
            })
            .catch((e: Error) => toast.error(e.message))
        }
      />
    </>
  )
}
