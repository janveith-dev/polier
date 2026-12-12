import { useMemo, useRef, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Check, CheckCheck, EyeOff, FileUp, Landmark, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Meldung, Reiter, Seitenkopf, type BadgeVariante } from '#/components/ui/bausteine'
import { Auswahl } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { bankBuchungenAbfrage, offen, offeneRechnungenAbfrage, useIgnorieren, useUmsaetzeEinlesen, useZuordnen, type BankBuchung } from '#/features/bank/abfragen'
import { kontoauszugLesen, textAusDatei, zuordnungVorschlag, type Leseergebnis, type OffeneRechnung, type Sicherheit, type Vorschlag } from '#/features/bank/kontoauszug'
import { nurBuero, useKontext } from '#/lib/kontext'
import { datum } from '#/lib/format'
import { euro } from '#/lib/geld'

export const Route = createFileRoute('/_app/rechnungen/kontoauszug')({
  beforeLoad: nurBuero,
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(bankBuchungenAbfrage), context.queryClient.ensureQueryData(offeneRechnungenAbfrage)]),
  component: Kontoauszug,
})

type Filter = 'offen' | 'zugeordnet' | 'ignoriert'

const SICHERHEIT: Record<Sicherheit, { label: string; badge: BadgeVariante }> = {
  hoch: { label: 'Passt', badge: 'erfolg' },
  mittel: { label: 'Vorschlag', badge: 'hinweis' },
  schwach: { label: 'Unsicher', badge: 'neutral' },
  mehrere: { label: 'Mehrere möglich', badge: 'hinweis' },
  keine: { label: 'Kein Treffer', badge: 'neutral' },
}

function Kontoauszug() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: buchungen = [], isPending } = useQuery(bankBuchungenAbfrage)
  const { data: alleOffenen = [] } = useQuery(offeneRechnungenAbfrage)
  // Gutschriften (Forderung im Minus) sind kein Zahlungseingang wert und fallen hier heraus.
  const rechnungen = useMemo(() => alleOffenen.filter((r) => r.typ !== 'gutschrift' && offen(r) > 0), [alleOffenen])
  const einlesen = useUmsaetzeEinlesen()
  const zuordnen = useZuordnen()
  const ignorieren = useIgnorieren()
  const [filter, setFilter] = useState<Filter>('offen')
  const [wahl, setWahl] = useState<Record<string, string>>({})
  const [gelesen, setGelesen] = useState<{ datei: string; ergebnis: Leseergebnis } | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const dateiwahl = useRef<HTMLInputElement>(null)

  const offene: OffeneRechnung[] = useMemo(
    () => rechnungen.filter((r) => r.nummer).map((r) => ({ id: r.id, nummer: r.nummer ?? '', offen_cents: offen(r), kunde_name: r.kunden?.anzeigename ?? '' })),
    [rechnungen],
  )
  const gruppen = useMemo(
    () =>
      ({
        offen: buchungen.filter((b) => !b.zahlung_id && !b.ignoriert),
        zugeordnet: buchungen.filter((b) => b.zahlung_id),
        ignoriert: buchungen.filter((b) => !b.zahlung_id && b.ignoriert),
      }) satisfies Record<Filter, BankBuchung[]>,
    [buchungen],
  )
  const vorschlaege = useMemo(() => new Map<string, Vorschlag>(gruppen.offen.map((b) => [b.id, zuordnungVorschlag(b, offene)])), [gruppen.offen, offene])
  const sichere = gruppen.offen.filter((b) => vorschlaege.get(b.id)?.sicherheit === 'hoch')
  const liste = gruppen[filter]

  async function dateiGewaehlt(datei: File | undefined) {
    if (!datei) return
    const ergebnis = kontoauszugLesen(textAusDatei(await datei.arrayBuffer()))
    setGelesen({ datei: datei.name, ergebnis })
    if (dateiwahl.current) dateiwahl.current.value = ''
  }

  const eingaenge = gelesen?.ergebnis.umsaetze.filter((u) => u.betrag_cents > 0) ?? []

  function uebernehmen() {
    einlesen.mutate(eingaenge, {
      onSuccess: (neu) => {
        const bekannt = eingaenge.length - neu
        toast.success(
          neu === 0 ? 'Alle Zahlungseingänge waren schon da' : `${neu} ${neu === 1 ? 'Zahlungseingang' : 'Zahlungseingänge'} eingelesen${bekannt > 0 ? `, ${bekannt} schon da` : ''}`,
        )
        setGelesen(null)
        setFilter('offen')
      },
      onError: (fehler) => toast.error(fehler.message),
    })
  }

  const buche = (b: BankBuchung, rechnungId: string) =>
    zuordnen.mutate({ buchungId: b.id, rechnungId }, { onSuccess: () => toast.success('Zahlung gebucht'), onError: (fehler) => toast.error(fehler.message) })

  /** Bucht alle sicheren Treffer nacheinander. Jede Rechnung nur einmal, damit nichts doppelt landet. */
  async function alleSicheren() {
    setLaeuft(true)
    const vergeben = new Set<string>()
    let gebucht = 0
    try {
      for (const b of sichere) {
        const rechnungId = vorschlaege.get(b.id)?.rechnung_ids[0]
        if (!rechnungId || vergeben.has(rechnungId)) continue
        vergeben.add(rechnungId)
        await zuordnen.mutateAsync({ buchungId: b.id, rechnungId })
        gebucht++
      }
      toast.success(`${gebucht} ${gebucht === 1 ? 'Zahlung' : 'Zahlungen'} gebucht`)
    } catch (fehler) {
      toast.error(fehler instanceof Error ? fehler.message : 'Das hat nicht geklappt.')
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <>
      <Seitenkopf
        titel="Kontoauszug"
        zurueck={{ to: '/rechnungen/offene-posten' }}
        untertitel="Zahlungseingänge einlesen und offenen Rechnungen zuordnen"
        aktionen={
          schreibbar && (
            <>
              <input ref={dateiwahl} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => void dateiGewaehlt(e.target.files?.[0])} />
              <Knopf onClick={() => dateiwahl.current?.click()}>
                <FileUp className="h-4 w-4" />
                CSV einlesen
              </Knopf>
            </>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Reiter
          aktiv={filter}
          onWechsel={setFilter}
          werte={[
            { wert: 'offen', label: 'Offen', anzahl: gruppen.offen.length },
            { wert: 'zugeordnet', label: 'Zugeordnet', anzahl: gruppen.zugeordnet.length },
            { wert: 'ignoriert', label: 'Ignoriert', anzahl: gruppen.ignoriert.length },
          ]}
        />
        {schreibbar && filter === 'offen' && sichere.length > 0 && (
          <Knopf variante="sekundaer" laedt={laeuft} onClick={() => void alleSicheren()}>
            <CheckCheck className="h-4 w-4" />
            {sichere.length === 1 ? 'Den sicheren Treffer buchen' : `Alle ${sichere.length} sicheren buchen`}
          </Knopf>
        )}
      </div>

      <Karte>
        {isPending ? (
          <Laden />
        ) : buchungen.length === 0 ? (
          <Leer
            icon={Landmark}
            titel="Noch kein Kontoauszug eingelesen"
            text="Lad im Onlinebanking die Umsätze als CSV herunter und lies die Datei hier ein. Polier sucht zu jedem Zahlungseingang die offene Rechnung und bucht die Zahlung, wenn du zustimmst."
            aktion={schreibbar && <Knopf onClick={() => dateiwahl.current?.click()}>CSV einlesen</Knopf>}
          />
        ) : liste.length === 0 ? (
          <p className="px-5 py-8 text-center text-grau">
            {filter === 'offen' ? 'Alles zugeordnet.' : filter === 'zugeordnet' ? 'Noch nichts zugeordnet.' : 'Nichts ignoriert.'}
          </p>
        ) : (
          <ul className="divide-y divide-linie">
            {liste.map((b) => {
              const v = vorschlaege.get(b.id)
              const gewaehlt = wahl[b.id] ?? (v && v.rechnung_ids.length === 1 ? v.rechnung_ids[0] : '')
              // Vorschläge zuerst, dann der Rest nach Fälligkeit.
              const reihenfolge = v ? [...rechnungen].sort((x, y) => Number(v.rechnung_ids.includes(y.id)) - Number(v.rechnung_ids.includes(x.id))) : rechnungen
              return (
                <li key={b.id} className="grid gap-x-4 gap-y-2 px-4 py-3 sm:px-5 lg:grid-cols-[1fr_auto] lg:items-center">
                  <div className="min-w-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 break-words font-semibold">{b.name ?? 'Ohne Namen'}</span>
                      <span className="zahl shrink-0 font-semibold text-erfolg">{euro(b.betrag_cents)}</span>
                    </div>
                    <p className="break-words text-sm text-grau">
                      <span className="zahl">{datum(b.datum)}</span>
                      {b.verwendungszweck && ` · ${b.verwendungszweck}`}
                    </p>
                    {filter === 'offen' && v && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <Badge variante={SICHERHEIT[v.sicherheit].badge}>{SICHERHEIT[v.sicherheit].label}</Badge>
                        {v.grund && <span className="text-grau">{v.grund}</span>}
                      </p>
                    )}
                    {b.zahlungen?.rechnungen && (
                      <p className="mt-1 text-sm">
                        Gebucht auf{' '}
                        <Link to="/rechnungen/$rechnungId" params={{ rechnungId: b.zahlungen.rechnung_id }} className="font-semibold text-stahl hover:underline">
                          <span className="zahl">{b.zahlungen.rechnungen.nummer}</span> {b.zahlungen.rechnungen.kunden?.anzeigename}
                        </Link>
                      </p>
                    )}
                  </div>
                  {schreibbar && filter === 'offen' && (
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      <Auswahl
                        className="h-10 min-w-0 flex-1 lg:w-72 lg:flex-none"
                        value={gewaehlt}
                        onChange={(e) => setWahl((alt) => ({ ...alt, [b.id]: e.target.value }))}
                        aria-label={`Rechnung für den Eingang von ${b.name ?? 'unbekannt'}`}
                      >
                        <option value="">Rechnung wählen</option>
                        {reihenfolge.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.nummer} · {r.kunden?.anzeigename} · {euro(offen(r))}
                          </option>
                        ))}
                      </Auswahl>
                      <Knopf groesse="klein" disabled={!gewaehlt || zuordnen.isPending || laeuft} onClick={() => buche(b, gewaehlt)}>
                        <Check className="h-4 w-4" />
                        Buchen
                      </Knopf>
                      <Knopf
                        variante="still"
                        groesse="icon"
                        aria-label="Ignorieren"
                        title="Ignorieren: gehört zu keiner Rechnung"
                        onClick={() => ignorieren.mutate({ id: b.id, ignoriert: true }, { onError: (fehler) => toast.error(fehler.message) })}
                      >
                        <EyeOff className="h-4 w-4" />
                      </Knopf>
                    </div>
                  )}
                  {schreibbar && filter === 'ignoriert' && (
                    <Knopf
                      variante="sekundaer"
                      groesse="klein"
                      className="justify-self-start lg:justify-self-end"
                      onClick={() => ignorieren.mutate({ id: b.id, ignoriert: false }, { onError: (fehler) => toast.error(fehler.message) })}
                    >
                      <Undo2 className="h-4 w-4" />
                      Wieder zeigen
                    </Knopf>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Karte>
      {filter === 'zugeordnet' && gruppen.zugeordnet.length > 0 && (
        <p className="mt-3 text-sm text-grau">Falsch zugeordnet? Lösch die Zahlung in der Rechnung, dann steht der Eingang wieder unter Offen.</p>
      )}

      <Dialog offen={gelesen !== null} onOffen={(o) => !o && setGelesen(null)} titel="Kontoauszug einlesen" beschreibung={gelesen?.datei} breite="schmal">
        {gelesen?.ergebnis.fehler ? (
          <>
            <Meldung variante="fehler">{gelesen.ergebnis.fehler}</Meldung>
            <DialogAktionen>
              <Knopf variante="sekundaer" onClick={() => setGelesen(null)}>
                Schließen
              </Knopf>
            </DialogAktionen>
          </>
        ) : (
          gelesen && (
            <>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
                <dt>Zahlungseingänge</dt>
                <dd className="zahl text-right font-semibold">{eingaenge.length}</dd>
                <dt className="text-grau">Summe</dt>
                <dd className="zahl text-right text-grau">{euro(eingaenge.reduce((s, u) => s + u.betrag_cents, 0))}</dd>
                {eingaenge.length > 0 && (
                  <>
                    <dt className="text-grau">Zeitraum</dt>
                    <dd className="zahl text-right text-grau">
                      {datum(eingaenge.reduce((a, u) => (u.datum < a ? u.datum : a), eingaenge[0].datum))} –{' '}
                      {datum(eingaenge.reduce((a, u) => (u.datum > a ? u.datum : a), eingaenge[0].datum))}
                    </dd>
                  </>
                )}
                <dt className="text-grau">Ausgänge, nicht übernommen</dt>
                <dd className="zahl text-right text-grau">{gelesen.ergebnis.umsaetze.length - eingaenge.length}</dd>
                {gelesen.ergebnis.vorgemerkt > 0 && (
                  <>
                    <dt className="text-grau">Vorgemerkt, noch nicht gebucht</dt>
                    <dd className="zahl text-right text-grau">{gelesen.ergebnis.vorgemerkt}</dd>
                  </>
                )}
                {gelesen.ergebnis.uebersprungen > 0 && (
                  <>
                    <dt className="text-hinweis">Zeilen nicht lesbar</dt>
                    <dd className="zahl text-right text-hinweis">{gelesen.ergebnis.uebersprungen}</dd>
                  </>
                )}
              </dl>
              <p className="mt-3 text-sm text-grau">
                Übernommen werden nur Zahlungseingänge. Was schon eingelesen ist, kommt nicht doppelt. Gebucht wird erst, wenn du zuordnest.
              </p>
              <DialogAktionen>
                <Knopf variante="sekundaer" onClick={() => setGelesen(null)}>
                  Abbrechen
                </Knopf>
                <Knopf laedt={einlesen.isPending} disabled={eingaenge.length === 0} onClick={uebernehmen}>
                  Einlesen
                </Knopf>
              </DialogAktionen>
            </>
          )
        )}
      </Dialog>
    </>
  )
}
