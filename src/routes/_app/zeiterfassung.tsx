import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, Badge, Karte, Laden, Leer, Seitenkopf, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Auswahl } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { WochenNavigation } from '#/features/planung/wochen-navigation'
import { useZeitLoeschen, zeitenAbfrage, type Zeit } from '#/features/zeiten/abfragen'
import { Stempeluhr } from '#/features/zeiten/stempeluhr'
import { ZeitDialog } from '#/features/zeiten/zeit-dialog'
import { datumKurz, dauer, initialen, uhrzeit, wochenstart } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/zeiterfassung')({ component: Zeiterfassung })

const ALLE = 'alle'

function Zeiterfassung() {
  const { mitarbeiter: ich, abo } = useKontext()
  const buero = istBuero(ich.rolle)
  const [start, setStart] = useState(() => wochenstart(new Date()))
  // Büro sieht zuerst alle, Monteure sehen ohnehin nur die eigenen Zeiten.
  const [filter, setFilter] = useState<string>(buero ? ALLE : ich.id)
  const [dialog, setDialog] = useState<{ offen: boolean; zeit?: Zeit }>({ offen: false })
  const [loeschen, setLoeschen] = useState<Zeit | null>(null)

  const { data: alleMitarbeiter = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: buero })
  const { data: zeiten, isPending } = useQuery(zeitenAbfrage(start, addDays(start, 7), filter === ALLE ? null : filter))
  const entfernen = useZeitLoeschen()

  const wochensumme = useMemo(() => (zeiten ?? []).reduce((s, z) => s + (z.minuten ?? 0), 0), [zeiten])
  const jeMitarbeiter = useMemo(() => {
    const summen = new Map<string, { vorname: string; nachname: string; farbe: string; minuten: number }>()
    for (const z of zeiten ?? []) {
      if (!z.mitarbeiter) continue
      const bisher = summen.get(z.mitarbeiter_id) ?? { vorname: z.mitarbeiter.vorname, nachname: z.mitarbeiter.nachname, farbe: z.mitarbeiter.farbe, minuten: 0 }
      bisher.minuten += z.minuten ?? 0
      summen.set(z.mitarbeiter_id, bisher)
    }
    return [...summen.entries()].sort((a, b) => a[1].vorname.localeCompare(b[1].vorname))
  }, [zeiten])

  const zeigeMitarbeiter = buero && filter === ALLE
  const darfAendern = (z: Zeit) => abo.schreibbar && (buero || z.mitarbeiter_id === ich.id)

  return (
    <>
      <Seitenkopf
        titel="Zeiten"
        untertitel={buero ? 'Stempeln, nachtragen, Wochenstunden im Blick.' : 'Deine Stunden dieser Woche.'}
        aktionen={
          abo.schreibbar && (
            <Knopf variante="sekundaer" onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              Zeit nachtragen
            </Knopf>
          )
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <div>
          <Stempeluhr />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Karte>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linie px-4 py-3">
              <WochenNavigation start={start} onWechsel={setStart} bisSonntag />
              {buero && (
                <Auswahl value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto min-w-44" aria-label="Mitarbeiter filtern">
                  <option value={ALLE}>Alle Mitarbeiter</option>
                  {alleMitarbeiter.map((m) => (
                    <option key={m.id} value={m.id}>
                      {name(m)}
                      {m.aktiv ? '' : ' (inaktiv)'}
                    </option>
                  ))}
                </Auswahl>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-linie px-5 py-3">
              <div>
                <div className="eyebrow">Woche gesamt</div>
                <div className="zahl text-[22px] font-medium leading-tight" data-testid="wochensumme">
                  {dauer(wochensumme)}
                </div>
              </div>
              {zeigeMitarbeiter &&
                jeMitarbeiter.map(([id, m]) => (
                  <button key={id} onClick={() => setFilter(id)} className="flex items-center gap-2 rounded-knopf px-1.5 py-1 text-left hover:bg-beton" title="Nur diese Person zeigen">
                    <Avatar kuerzel={initialen(m.vorname, m.nachname)} farbe={m.farbe} className="h-7 w-7 text-[11px]" />
                    <span className="leading-tight">
                      <span className="block text-sm font-semibold">{m.vorname}</span>
                      <span className="zahl block text-sm text-grau">{dauer(m.minuten)}</span>
                    </span>
                  </button>
                ))}
            </div>

            {isPending ? (
              <Laden />
            ) : (zeiten ?? []).length === 0 ? (
              <Leer
                icon={Clock}
                titel="Keine Zeiten in dieser Woche"
                text="Starte die Stempeluhr oder trag eine Zeit nach."
                aktion={abo.schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Zeit nachtragen</Knopf>}
              />
            ) : (
              <>
                <div className="hidden md:block">
                  <Tabelle>
                    <thead>
                      <tr>
                        <Th>Tag</Th>
                        {zeigeMitarbeiter && <Th>Wer</Th>}
                        <Th>Zeit</Th>
                        <Th rechts>Dauer</Th>
                        <Th>Auftrag und Tätigkeit</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {zeiten!.map((z) => (
                        <tr key={z.id} className="hover:bg-beton/60">
                          <Td className="whitespace-nowrap">{datumKurz(z.beginn)}</Td>
                          {zeigeMitarbeiter && <Td className="whitespace-nowrap">{name(z.mitarbeiter)}</Td>}
                          <Td className="whitespace-nowrap">
                            <span className="zahl">
                              {uhrzeit(z.beginn)}–{z.ende ? uhrzeit(z.ende) : ''}
                            </span>
                            {z.pause_minuten > 0 && <span className="block text-sm text-grau">{z.pause_minuten} min Pause</span>}
                          </Td>
                          <Td zahl className="whitespace-nowrap">
                            {z.ende ? dauer(z.minuten) : <Badge variante="signal">läuft</Badge>}
                          </Td>
                          <Td className="max-w-0 w-full">
                            {z.auftraege ? (
                              <Link
                                to="/auftraege/$auftragId"
                                params={{ auftragId: z.auftraege.id }}
                                className="block truncate font-semibold hover:text-signal-hover"
                                title={`${z.auftraege.nummer} · ${z.auftraege.titel}`}
                              >
                                <span className="zahl font-normal text-grau">{z.auftraege.nummer}</span> {z.auftraege.titel}
                              </Link>
                            ) : (
                              !z.taetigkeit && <span className="text-grau-hell">–</span>
                            )}
                            {z.taetigkeit && (
                              <span className="block truncate text-sm text-grau" title={z.taetigkeit}>
                                {z.taetigkeit}
                              </span>
                            )}
                          </Td>
                          <Td rechts className="whitespace-nowrap">
                            {darfAendern(z) && (
                              <>
                                <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, zeit: z })} aria-label="Zeit bearbeiten">
                                  <Pencil className="h-4 w-4" />
                                </Knopf>
                                <Knopf variante="still" groesse="klein" onClick={() => setLoeschen(z)} aria-label="Zeit löschen">
                                  <Trash2 className="h-4 w-4" />
                                </Knopf>
                              </>
                            )}
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Tabelle>
                </div>

                <ul className="divide-y divide-linie md:hidden">
                  {zeiten!.map((z) => (
                    <li key={z.id} className="flex items-start gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold">{datumKurz(z.beginn)}</span>
                          <span className="zahl text-sm text-grau">
                            {uhrzeit(z.beginn)}–{z.ende ? uhrzeit(z.ende) : ''}
                            {z.pause_minuten > 0 && ` · ${z.pause_minuten} min Pause`}
                          </span>
                        </p>
                        {zeigeMitarbeiter && <p className="text-sm">{name(z.mitarbeiter)}</p>}
                        {z.auftraege && (
                          <Link to="/auftraege/$auftragId" params={{ auftragId: z.auftraege.id }} className="block truncate text-sm font-semibold hover:text-signal-hover">
                            {z.auftraege.nummer} · {z.auftraege.titel}
                          </Link>
                        )}
                        {z.taetigkeit && <p className="text-sm text-grau">{z.taetigkeit}</p>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {z.ende ? <span className="zahl font-medium">{dauer(z.minuten)}</span> : <Badge variante="signal">läuft</Badge>}
                        {darfAendern(z) && (
                          <span className="flex">
                            <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, zeit: z })} aria-label="Zeit bearbeiten">
                              <Pencil className="h-4 w-4" />
                            </Knopf>
                            <Knopf variante="still" groesse="klein" onClick={() => setLoeschen(z)} aria-label="Zeit löschen">
                              <Trash2 className="h-4 w-4" />
                            </Knopf>
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Karte>
        </div>
      </div>

      <ZeitDialog
        offen={dialog.offen}
        onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))}
        zeit={dialog.zeit}
        mitarbeiterId={filter === ALLE ? ich.id : filter}
        tag={start.getTime() === wochenstart(new Date()).getTime() ? new Date() : start}
      />
      <Bestaetigen
        offen={loeschen !== null}
        onOffen={(offen) => !offen && setLoeschen(null)}
        titel="Zeit löschen?"
        text={loeschen ? `${datumKurz(loeschen.beginn)} ${uhrzeit(loeschen.beginn)}–${loeschen.ende ? uhrzeit(loeschen.ende) : ''} wird gelöscht.` : ''}
        aktion="Löschen"
        gefahr
        laedt={entfernen.isPending}
        onBestaetigt={() =>
          loeschen &&
          entfernen.mutate(loeschen.id, {
            onSuccess: () => {
              toast.success('Zeit gelöscht')
              setLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
