import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf, Laden, Meldung } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Formular } from '#/components/formular'
import { auftragEingangsrechnungenAbfrage, type EingangsrechnungZeile } from '#/features/eingangsrechnungen/abfragen'
import { EingangsrechnungDialog } from '#/features/eingangsrechnungen/eingangsrechnung-dialog'
import { cn } from '#/lib/cn'
import { datum, isoDatum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import { LEISTUNGSARTEN } from '#/lib/status'
import {
  kostenbuchungenAbfrage,
  nachkalkulationAbfrage,
  useKostenbuchungLoeschen,
  useKostenbuchungSpeichern,
  type KostenbuchungZeile,
} from './abfragen'
import { abweichung, auftragErgebnis, laeuftNoch, prognoseKosten, prozent, stunden, verbraucht, zeilen, type Ampel, type Kostenart } from './rechnen'

// Nur für Büro-Rollen. Die Datenbank rechnet und verweigert Monteuren die Auskunft.

const AMPEL_BALKEN: Record<Ampel, string> = { gruen: 'bg-erfolg', gelb: 'bg-hinweis', rot: 'bg-fehler', ohne: 'bg-grau-hell' }
const AMPEL_TEXT: Record<Ampel, string> = { gruen: 'text-erfolg', gelb: 'text-hinweis', rot: 'text-fehler', ohne: 'text-grau' }

/** Balken: Ist im Verhältnis zum Soll. Über 100 % bleibt er voll und wechselt die Farbe. */
export function SollIstBalken({ soll, ist, ampel }: { soll: number; ist: number; ampel: Ampel }) {
  const breite = soll > 0 ? Math.min(100, Math.round((ist / soll) * 100)) : ist > 0 ? 100 : 0
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-linie" aria-hidden>
      <span className={cn('block h-full rounded-full', AMPEL_BALKEN[ampel])} style={{ width: `${breite}%` }} />
    </span>
  )
}

/** Bei laufenden Aufträgen (`laeuft`) steht unter Soll der Verbrauch statt einer Ersparnis. */
export function AbweichungText({ soll, ist, ampel, laeuft }: { soll: number; ist: number; ampel: Ampel; laeuft?: boolean }) {
  const wert = abweichung(soll, ist)
  if (wert === null) return <span className="text-grau-hell">{ist > 0 ? 'ohne Soll' : '–'}</span>
  if (laeuft && wert <= 0) {
    return (
      <span className="text-grau">
        <span className="zahl">{verbraucht(soll, ist)}</span> % verbraucht
      </span>
    )
  }
  return (
    <span className={cn('zahl font-semibold', AMPEL_TEXT[ampel])}>
      {wert > 0 ? '+' : ''}
      {prozent(wert)}
    </span>
  )
}

function Kennzahl({ label, wert, zusatz, farbe }: { label: string; wert: string; zusatz?: string; farbe?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">{label}</p>
      <p className={cn('zahl mt-0.5 text-lg font-medium', farbe)}>{wert}</p>
      {zusatz && <p className="text-sm text-grau">{zusatz}</p>}
    </div>
  )
}

interface BuchungWerte extends Record<string, unknown> {
  datum: string
  kostenart: string
  bezeichnung: string
  betrag_cents: number | null
}

export function NachkalkulationKarte({ auftragId, auftragStatus }: { auftragId: string; auftragStatus: string }) {
  const { abo, mitarbeiter } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: n, isPending, error } = useQuery(nachkalkulationAbfrage(auftragId))
  const { data: buchungen = [] } = useQuery(kostenbuchungenAbfrage(auftragId))
  const { data: belege = [] } = useQuery(auftragEingangsrechnungenAbfrage(auftragId))
  const speichern = useKostenbuchungSpeichern(auftragId)
  const loeschen = useKostenbuchungLoeschen()
  const [buchung, setBuchung] = useState<{ offen: boolean; zeile?: KostenbuchungZeile }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<KostenbuchungZeile | null>(null)
  const [beleg, setBeleg] = useState<{ offen: boolean; rechnung?: EingangsrechnungZeile }>({ offen: false })

  const kopf = (
    <KartenKopf
      titel="Nachkalkulation"
      aktion={
        schreibbar && (
          <div className="flex flex-wrap justify-end gap-2">
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setBeleg({ offen: true })}>
              <Plus className="h-4 w-4" />
              Rechnung
            </Knopf>
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setBuchung({ offen: true })}>
              <Plus className="h-4 w-4" />
              Kosten
            </Knopf>
          </div>
        )
      }
    />
  )

  if (isPending) {
    return (
      <Karte>
        {kopf}
        <Laden />
      </Karte>
    )
  }
  if (error || !n) {
    return (
      <Karte>
        {kopf}
        <p className="px-5 py-6 text-grau">Die Nachkalkulation lässt sich gerade nicht laden.</p>
      </Karte>
    )
  }

  const e = auftragErgebnis(n)
  const z = zeilen(n)
  const leer = e.soll === 0 && e.ist === 0 && e.erloes === 0
  // Läuft der Auftrag noch, wäre „Erlös minus bisherige Kosten" zu schön gerechnet.
  const laeuft = laeuftNoch(auftragStatus)
  const db = laeuft ? e.erloes - prognoseKosten(n) : e.dbIst
  const margeWert = e.erloes > 0 ? Math.round((db / e.erloes) * 1000) / 10 : null
  const stand = e.soll > 0 ? 'voraussichtlich' : 'Stand heute'
  // Wareneingänge, deren Rechnung schon am Auftrag hängt, zählen nicht mehr mit.
  const ersetzt = new Set(belege.map((b) => b.bestellung_id).filter(Boolean))

  return (
    <Karte>
      {kopf}
      {leer ? (
        <p className="px-5 py-6 text-grau">
          Noch nichts zu rechnen. Das Soll kommt aus dem angenommenen Angebot, das Ist aus Zeiten, Material, Bestellungen und Eingangsrechnungen.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-4">
            <Kennzahl
              label="Erlös netto"
              wert={euro(e.erloes)}
              zusatz={n.fakturiert_cents > 0 && n.fakturiert_cents !== e.erloes ? `${euro(n.fakturiert_cents)} abgerechnet` : undefined}
            />
            <Kennzahl label="Kosten bisher" wert={euro(e.ist)} zusatz={e.soll > 0 ? `Soll ${euro(e.soll)}` : undefined} />
            <Kennzahl
              label="Deckungsbeitrag"
              wert={euro(db)}
              zusatz={
                laeuft
                  ? e.soll > 0 && db !== e.dbSoll
                    ? `${stand}, geplant ${euro(e.dbSoll)}`
                    : stand
                  : e.soll > 0
                    ? `geplant ${euro(e.dbSoll)}`
                    : undefined
              }
              farbe={db < 0 ? 'text-fehler' : undefined}
            />
            <Kennzahl
              label="Marge"
              wert={prozent(margeWert)}
              zusatz={
                e.soll > 0 && e.margeSoll !== null && (!laeuft || db !== e.dbSoll) ? `geplant ${prozent(e.margeSoll)}` : laeuft ? stand : undefined
              }
              farbe={db < 0 ? 'text-fehler' : undefined}
            />
          </div>

          <div className="border-t border-linie">
            <div className="hidden grid-cols-[1fr_7rem_7rem_9rem] gap-x-4 px-5 pt-3 text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell sm:grid">
              <span>Kostenart</span>
              <span className="text-right">Soll</span>
              <span className="text-right">Ist</span>
              <span className="text-right">{laeuft ? 'Stand' : 'Abweichung'}</span>
            </div>
            <ul>
              {z
                .filter((x) => x.soll !== 0 || x.ist !== 0)
                .map((x) => (
                  <li key={x.art} className="grid grid-cols-2 items-center gap-x-4 gap-y-1 border-b border-linie px-5 py-2.5 sm:grid-cols-[1fr_7rem_7rem_9rem]">
                    <span className="col-span-2 sm:col-span-1">
                      <span className="font-semibold">{LEISTUNGSARTEN[x.art]}</span>
                      {x.art === 'lohn' && (n.stunden_soll > 0 || n.stunden_ist > 0) && (
                        <span className="ml-2 text-sm text-grau">
                          {stunden(n.stunden_ist)}
                          {n.stunden_soll > 0 && ` von ${stunden(n.stunden_soll)}`}
                        </span>
                      )}
                    </span>
                    <span className="zahl text-grau sm:text-right">
                      <span className="mr-1 text-sm sm:hidden">Soll</span>
                      {euro(x.soll)}
                    </span>
                    <span className="zahl text-right">
                      <span className="mr-1 text-sm text-grau sm:hidden">Ist</span>
                      {euro(x.ist)}
                    </span>
                    <span className="col-span-2 flex items-center gap-3 sm:col-span-1 sm:flex-col sm:items-end sm:gap-1">
                      <span className="order-2 shrink-0 text-sm sm:order-1">
                        <AbweichungText soll={x.soll} ist={x.ist} ampel={x.ampel} laeuft={laeuft} />
                      </span>
                      <span className="order-1 min-w-0 flex-1 sm:order-2 sm:w-full sm:flex-none">
                        <SollIstBalken soll={x.soll} ist={x.ist} ampel={x.ampel} />
                      </span>
                    </span>
                  </li>
                ))}
              <li className="grid grid-cols-2 items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[1fr_7rem_7rem_9rem]">
                <span className="col-span-2 font-semibold sm:col-span-1">Kosten gesamt</span>
                <span className="zahl text-grau sm:text-right">
                  <span className="mr-1 text-sm sm:hidden">Soll</span>
                  {euro(e.soll)}
                </span>
                <span className="zahl text-right font-semibold">
                  <span className="mr-1 text-sm font-normal text-grau sm:hidden">Ist</span>
                  {euro(e.ist)}
                </span>
                <span className="col-span-2 text-sm sm:col-span-1 sm:text-right">
                  <AbweichungText soll={e.soll} ist={e.ist} ampel={e.ampel} laeuft={laeuft} />
                </span>
              </li>
            </ul>
          </div>

          {(n.kostensatz_fehlt || n.ek_fehlt > 0 || (auftragStatus === 'abgeschlossen' && n.fakturiert_cents < n.erloes_cents)) && (
            <div className="flex flex-col gap-2 border-t border-linie px-5 py-4">
              {n.kostensatz_fehlt && (
                <Meldung>
                  Für die Stunden fehlt ein Kostensatz, der Lohn ist deshalb zu niedrig angesetzt.{' '}
                  {mitarbeiter.rolle === 'admin' ? (
                    <Link to="/einstellungen" search={{ reiter: 'kosten' }} className="font-semibold text-stahl hover:underline">
                      Kostensatz hinterlegen
                    </Link>
                  ) : (
                    'Den Kostensatz hinterlegt der Inhaber in den Einstellungen.'
                  )}
                </Meldung>
              )}
              {n.ek_fehlt > 0 && (
                <Meldung>
                  {n.ek_fehlt === 1 ? 'Eine Angebotsposition hat' : `${n.ek_fehlt} Angebotspositionen haben`} keinen Einkaufspreis und fehlen im Soll.
                </Meldung>
              )}
              {auftragStatus === 'abgeschlossen' && n.fakturiert_cents < n.erloes_cents && (
                <Meldung variante="stahl">
                  Abgerechnet sind erst {euro(n.fakturiert_cents)} von {euro(n.erloes_cents)} Auftragswert.
                </Meldung>
              )}
            </div>
          )}
        </>
      )}

      {(buchungen.length > 0 || belege.length > 0) && (
        <div className="border-t border-linie-stark">
          <p className="px-5 pt-3 text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">Gebuchte Kosten</p>
          <ul className="divide-y divide-linie">
            {belege.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-5 py-2.5">
                <button type="button" className="min-w-0 flex-1 text-left font-semibold hover:text-signal-hover" onClick={() => setBeleg({ offen: true, rechnung: b })}>
                  <span className="break-words">Rechnung {b.lieferant_name}</span>
                  <span className="block text-sm font-normal text-grau">
                    {datum(b.rechnungsdatum)} · {LEISTUNGSARTEN[b.kostenart]}
                    {b.nummer ? ` · ${b.nummer}` : ''}
                  </span>
                </button>
                <span className="zahl shrink-0">{euro(b.netto_cents)}</span>
              </li>
            ))}
            {buchungen.map((b) => {
              const zaehltNicht = b.bestellung_id !== null && ersetzt.has(b.bestellung_id)
              const vonHand = b.bestellung_id === null && b.material_buchung_id === null
              return (
                <li key={b.id} className="flex items-center gap-x-3 px-5 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className={cn('break-words font-semibold', zaehltNicht && 'text-grau line-through')}>{b.bezeichnung}</span>
                    <span className="block text-sm text-grau">
                      {datum(b.datum)} · {LEISTUNGSARTEN[b.kostenart]}
                      {zaehltNicht && ' · durch die Rechnung ersetzt'}
                    </span>
                  </span>
                  <span className={cn('zahl shrink-0', zaehltNicht && 'text-grau line-through')}>{euro(b.betrag_cents)}</span>
                  {schreibbar && vonHand && (
                    <span className="flex shrink-0">
                      <Knopf variante="still" groesse="icon" aria-label={`${b.bezeichnung} bearbeiten`} onClick={() => setBuchung({ offen: true, zeile: b })}>
                        <Pencil className="h-4 w-4" />
                      </Knopf>
                      <Knopf variante="still" groesse="icon" aria-label={`${b.bezeichnung} löschen`} onClick={() => setZuLoeschen(b)}>
                        <Trash2 className="h-4 w-4" />
                      </Knopf>
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <Dialog
        offen={buchung.offen}
        onOffen={(o) => !o && setBuchung({ offen: false })}
        titel={buchung.zeile ? 'Kosten bearbeiten' : 'Kosten buchen'}
        beschreibung="Für alles ohne Rechnung und ohne Bestellung: Entsorgung, Parkgebühr, Barkauf."
        breite="schmal"
      >
        <Formular<BuchungWerte>
          key={buchung.zeile?.id ?? String(buchung.offen)}
          felder={[
            { name: 'bezeichnung', label: 'Wofür', pflicht: true, platzhalter: 'z. B. Entsorgung Bauschutt', spalten: 2 },
            { name: 'betrag_cents', label: 'Betrag netto', art: 'betrag', pflicht: true },
            { name: 'datum', label: 'Datum', art: 'datum', pflicht: true },
            {
              name: 'kostenart',
              label: 'Kostenart',
              art: 'auswahl',
              pflicht: true,
              spalten: 2,
              optionen: Object.entries(LEISTUNGSARTEN).map(([wert, label]) => ({ wert, label })),
            },
          ]}
          start={{
            bezeichnung: buchung.zeile?.bezeichnung ?? '',
            betrag_cents: buchung.zeile?.betrag_cents ?? null,
            datum: buchung.zeile?.datum ?? isoDatum(),
            kostenart: buchung.zeile?.kostenart ?? 'sonstiges',
          }}
          absenden="Speichern"
          onAbbrechen={() => setBuchung({ offen: false })}
          onAbsenden={async (werte) => {
            await speichern.mutateAsync({
              id: buchung.zeile?.id,
              werte: {
                bezeichnung: werte.bezeichnung,
                betrag_cents: werte.betrag_cents ?? 0,
                datum: werte.datum,
                kostenart: werte.kostenart as Kostenart,
              },
            })
            toast.success('Kosten gebucht')
            setBuchung({ offen: false })
          }}
        />
      </Dialog>
      {beleg.offen && <EingangsrechnungDialog rechnung={beleg.rechnung} vorgaben={{ auftrag_id: auftragId }} onZu={() => setBeleg({ offen: false })} />}
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(o) => !o && setZuLoeschen(null)}
        titel="Kosten löschen?"
        text={`„${zuLoeschen?.bezeichnung}“ über ${euro(zuLoeschen?.betrag_cents)} fällt aus der Nachkalkulation.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Kosten gelöscht')
              setZuLoeschen(null)
            },
            onError: (err) => toast.error(err.message),
          })
        }
      />
    </Karte>
  )
}
