import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { endOfMonth, startOfMonth, subMonths } from 'date-fns'
import { Download, ListChecks, Plus, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Meldung, Reiter, Seitenkopf, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { dateiSpeichern, datevRechnungenLaden, rechnungenAbfrage } from '#/features/rechnungen/abfragen'
import { alsWindows1252, datevBuchungsstapel } from '#/features/rechnungen/datev'
import { daten, supabase } from '#/lib/supabase'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum, isoDatum, relativ } from '#/lib/format'
import { euro } from '#/lib/geld'
import { MAHNSTUFEN, RECHNUNG_STATUS, RECHNUNG_TYPEN, istUeberfaellig } from '#/lib/status'
import { guthaben, gutschriftStatus } from '#/features/rechnungen/rechenlogik'

export const Route = createFileRoute('/_app/rechnungen/')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(rechnungenAbfrage),
  component: RechnungenListe,
})

type Filter = 'alle' | 'entwurf' | 'offen' | 'ueberfaellig' | 'bezahlt' | 'teil' | 'gutschrift' | 'storniert'

function RechnungenListe() {
  const { abo } = useKontext()
  const { data: rechnungen = [], isPending } = useQuery(rechnungenAbfrage)
  const [filter, setFilter] = useState<Filter>('alle')
  const [neu, setNeu] = useState(false)
  const [datev, setDatev] = useState(false)

  const gruppen = useMemo(() => {
    // Gutschriften sind Guthaben, keine Forderung: eigener Filter, nie in den Summen.
    const offen = rechnungen.filter((r) => (r.status === 'offen' || r.status === 'teilbezahlt') && r.typ !== 'gutschrift')
    return {
      alle: rechnungen,
      entwurf: rechnungen.filter((r) => r.status === 'entwurf'),
      offen,
      ueberfaellig: offen.filter(istUeberfaellig),
      bezahlt: rechnungen.filter((r) => r.status === 'bezahlt' && r.typ !== 'gutschrift'),
      teil: rechnungen.filter((r) => r.typ === 'teil'),
      gutschrift: rechnungen.filter((r) => r.typ === 'gutschrift'),
      storniert: rechnungen.filter((r) => r.status === 'storniert'),
    } satisfies Record<Filter, typeof rechnungen>
  }, [rechnungen])

  const summeOffen = gruppen.offen.reduce((s, r) => s + ((r.forderung_cents ?? 0) - r.bezahlt_cents), 0)
  const summeUeberfaellig = gruppen.ueberfaellig.reduce((s, r) => s + ((r.forderung_cents ?? 0) - r.bezahlt_cents), 0)
  const gefiltert = gruppen[filter]

  return (
    <>
      <Seitenkopf
        titel="Rechnungen"
        untertitel={
          summeOffen > 0 ? (
            <>
              <span className="zahl">{euro(summeOffen)}</span> offen
              {summeUeberfaellig > 0 && (
                <>
                  , davon <span className="zahl font-semibold text-fehler">{euro(summeUeberfaellig)}</span> überfällig
                </>
              )}
            </>
          ) : undefined
        }
        aktionen={
          <>
            <KnopfLink to="/rechnungen/offene-posten" variante="sekundaer">
              <ListChecks className="h-4 w-4" />
              Offene Posten
            </KnopfLink>
            <Knopf variante="sekundaer" onClick={() => setDatev(true)}>
              <Download className="h-4 w-4" />
              DATEV-Export
            </Knopf>
            {abo.schreibbar && (
              <Knopf onClick={() => setNeu(true)}>
                <Plus className="h-4 w-4" />
                Neue Rechnung
              </Knopf>
            )}
          </>
        }
      />
      <Karte>
        <div className="border-b border-linie p-3">
          <Reiter
            aktiv={filter}
            onWechsel={setFilter}
            werte={[
              { wert: 'alle', label: 'Alle', anzahl: gruppen.alle.length },
              { wert: 'entwurf', label: 'Entwürfe', anzahl: gruppen.entwurf.length },
              { wert: 'offen', label: 'Offen', anzahl: gruppen.offen.length },
              { wert: 'ueberfaellig', label: 'Überfällig', anzahl: gruppen.ueberfaellig.length },
              { wert: 'bezahlt', label: 'Bezahlt', anzahl: gruppen.bezahlt.length },
              { wert: 'teil', label: 'Teilrechnungen', anzahl: gruppen.teil.length },
              { wert: 'gutschrift', label: 'Gutschriften', anzahl: gruppen.gutschrift.length },
              { wert: 'storniert', label: 'Storniert', anzahl: gruppen.storniert.length },
            ]}
          />
        </div>
        {isPending ? (
          <Laden />
        ) : gefiltert.length === 0 ? (
          <Leer
            icon={Receipt}
            titel={filter === 'alle' ? 'Noch keine Rechnung' : 'Hier ist nichts'}
            text={
              filter === 'alle'
                ? 'Rechnungen entstehen am schnellsten aus einem Auftrag: Rechnung, Teilrechnung, Abschlag oder Schlussrechnung.'
                : filter === 'ueberfaellig'
                  ? 'Keine Rechnung ist überfällig.'
                  : 'In diesem Status gibt es gerade keine Rechnung.'
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Nr.</Th>
                    <Th>Rechnung</Th>
                    <Th>Kunde</Th>
                    <Th>Datum</Th>
                    <Th>Fällig</Th>
                    <Th rechts>Betrag</Th>
                    <Th rechts>Offen</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((r) => {
                    const ueberfaellig = istUeberfaellig(r)
                    const gutschrift = r.typ === 'gutschrift'
                    const offen = !gutschrift && (r.status === 'offen' || r.status === 'teilbezahlt') ? (r.forderung_cents ?? 0) - r.bezahlt_cents : 0
                    const status = gutschriftStatus(r) ?? RECHNUNG_STATUS[r.status]
                    return (
                      <tr key={r.id} className="hover:bg-beton/60">
                        <Td className="zahl text-grau">{r.nummer ?? '–'}</Td>
                        <Td>
                          <ZeilenLink to="/rechnungen/$rechnungId" params={{ rechnungId: r.id }}>
                            {r.titel}
                          </ZeilenLink>
                          {(r.typ === 'teil' || r.typ === 'gutschrift') && (
                            <Badge variante="stahl" className="ml-2">
                              {RECHNUNG_TYPEN[r.typ]}
                            </Badge>
                          )}
                          {r.typ !== 'rechnung' && r.typ !== 'teil' && r.typ !== 'gutschrift' && r.titel !== RECHNUNG_TYPEN[r.typ] && (
                            <span className="ml-2 text-sm text-grau">{RECHNUNG_TYPEN[r.typ]}</span>
                          )}
                        </Td>
                        <Td className="text-grau">{r.kunden?.anzeigename}</Td>
                        <Td className="text-grau">{datum(r.datum)}</Td>
                        <Td className={ueberfaellig ? 'font-semibold text-fehler' : 'text-grau'}>{r.faellig_am ? (ueberfaellig ? relativ(r.faellig_am) : datum(r.faellig_am)) : '–'}</Td>
                        <Td zahl>{euro(r.status === 'entwurf' ? r.brutto_cents : r.forderung_cents)}</Td>
                        <Td zahl className={ueberfaellig ? 'font-medium text-fehler' : undefined}>
                          {gutschrift ? (guthaben(r) > 0 ? <span className="text-grau">Guthaben {euro(guthaben(r))}</span> : '–') : offen > 0 ? euro(offen) : '–'}
                        </Td>
                        <Td>
                          <span className="inline-flex flex-wrap gap-1">
                            <Badge variante={ueberfaellig ? 'fehler' : status.variante}>{ueberfaellig ? 'Überfällig' : status.label}</Badge>
                            {r.mahnstufe > 0 && (r.status === 'offen' || r.status === 'teilbezahlt') && <Badge variante="hinweis">{MAHNSTUFEN[r.mahnstufe]}</Badge>}
                          </span>
                        </Td>
                      </tr>
                    )
                  })}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((r) => {
                const ueberfaellig = istUeberfaellig(r)
                return (
                  <li key={r.id}>
                    <Link to="/rechnungen/$rechnungId" params={{ rechnungId: r.id }} className="flex items-start gap-3 px-4 py-3 active:bg-beton">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{r.titel}</span>
                        <span className="block truncate text-sm text-grau">
                          {r.nummer ?? 'Entwurf'} · {r.kunden?.anzeigename}
                          {(r.typ === 'teil' || r.typ === 'gutschrift') && ` · ${RECHNUNG_TYPEN[r.typ]}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className="zahl">{euro(r.status === 'entwurf' ? r.brutto_cents : r.forderung_cents)}</span>
                        <Badge variante={ueberfaellig ? 'fehler' : (gutschriftStatus(r) ?? RECHNUNG_STATUS[r.status]).variante}>
                          {ueberfaellig ? 'Überfällig' : (gutschriftStatus(r) ?? RECHNUNG_STATUS[r.status]).label}
                        </Badge>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Karte>
      <NeueRechnung offen={neu} onOffen={setNeu} />
      <DatevDialog offen={datev} onOffen={setDatev} />
    </>
  )
}

function NeueRechnung({ offen, onOffen }: { offen: boolean; onOffen: (o: boolean) => void }) {
  const navigate = useNavigate()
  const [kundeId, setKundeId] = useState<string | null>(null)
  const [titel, setTitel] = useState('Rechnung')
  const anlegen = useMutation({
    mutationFn: async () => daten(await supabase.from('rechnungen').insert({ kunde_id: kundeId!, titel: titel.trim() || 'Rechnung' }).select('id').single()),
    onSuccess: (r) => navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: r.id } }),
    onError: (e) => toast.error(e.message),
  })
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Neue Rechnung" beschreibung="Für Rechnungen ohne Auftrag. Aus einem Auftrag heraus übernimmt Polier die Positionen." breite="schmal">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (kundeId) anlegen.mutate()
        }}
      >
        <Feld label="Kunde" pflicht>
          {(id) => <KundeWahl id={id} wert={kundeId} onWert={setKundeId} pflicht />}
        </Feld>
        <Feld label="Titel">{(id) => <Eingabe id={id} value={titel} onChange={(e) => setTitel(e.target.value)} />}</Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={anlegen.isPending} disabled={!kundeId}>
            Entwurf anlegen
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

function DatevDialog({ offen, onOffen }: { offen: boolean; onOffen: (o: boolean) => void }) {
  const { betrieb } = useKontext()
  const vormonat = subMonths(new Date(), 1)
  const [von, setVon] = useState(isoDatum(startOfMonth(vormonat)))
  const [bis, setBis] = useState(isoDatum(endOfMonth(vormonat)))
  const exportieren = useMutation({
    mutationFn: async () => {
      if (von.slice(0, 4) !== bis.slice(0, 4)) throw new Error('Der Zeitraum muss in einem Kalenderjahr liegen.')
      const rechnungen = await datevRechnungenLaden(von, bis)
      if (rechnungen.length === 0) throw new Error('In diesem Zeitraum gibt es keine festgeschriebenen Rechnungen.')
      const stapel = datevBuchungsstapel(rechnungen, {
        kontenrahmen: betrieb.kontenrahmen === 'SKR04' ? 'SKR04' : 'SKR03',
        berater_nr: betrieb.datev_berater_nr,
        mandant_nr: betrieb.datev_mandant_nr,
        kleinunternehmer: betrieb.kleinunternehmer,
        von,
        bis,
      })
      dateiSpeichern(alsWindows1252(stapel), `EXTF_Buchungsstapel_${von}_${bis}.csv`, 'text/csv')
      return rechnungen.length
    },
    onSuccess: (anzahl) => {
      toast.success(`${anzahl} ${anzahl === 1 ? 'Rechnung' : 'Rechnungen'} exportiert`)
      onOffen(false)
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="DATEV-Export" beschreibung="Buchungsstapel der festgeschriebenen Rechnungen für deinen Steuerberater." breite="schmal">
      <div className="grid grid-cols-2 gap-3">
        <Feld label="Von">{(id) => <Eingabe id={id} type="date" value={von} onChange={(e) => setVon(e.target.value)} />}</Feld>
        <Feld label="Bis">{(id) => <Eingabe id={id} type="date" value={bis} onChange={(e) => setBis(e.target.value)} />}</Feld>
      </div>
      <Meldung variante="stahl" className="mt-4 text-sm">
        Kontenrahmen <strong>{betrieb.kontenrahmen}</strong>. Abschläge laufen auf „Erhaltene Anzahlungen“, Schlussrechnungen verrechnen sie. Stimm die Kontenzuordnung einmal mit
        deinem Steuerberater ab.
      </Meldung>
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
          Abbrechen
        </Knopf>
        <Knopf onClick={() => exportieren.mutate()} laedt={exportieren.isPending}>
          <Download className="h-4 w-4" />
          Datei erzeugen
        </Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
