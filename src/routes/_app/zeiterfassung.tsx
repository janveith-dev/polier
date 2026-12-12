import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { Check, CheckCheck, Clock, Eye, Pencil, Plus, Printer, Send, Trash2, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, Badge, Karte, Laden, Leer, Reiter, Seitenkopf, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Auswahl } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { WochenNavigation } from '#/features/planung/wochen-navigation'
import { auftragPositionenAbfrage, useZeitLoeschen, useZeitenStatus, zeitenAbfrage, type AuftragPosition, type Zeit } from '#/features/zeiten/abfragen'
import { ZEIT_STATUS, ZEIT_STATUS_FOLGE, anzahlJeStatus, einreichbar, freigebbar, sperrgrund, summenJeStatus, zeitStatus, type ZeitStatus } from '#/features/zeiten/freigabe'
import { Stempeluhr } from '#/features/zeiten/stempeluhr'
import { ZeitDialog } from '#/features/zeiten/zeit-dialog'
import { cn } from '#/lib/cn'
import { datumKurz, dauer, initialen, isoDatum, uhrzeit, wochenstart } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/zeiterfassung')({ component: Zeiterfassung })

const ALLE = 'alle'

const PUNKT: Record<ZeitStatus, string> = { offen: 'bg-grau-hell', eingereicht: 'bg-stahl', freigegeben: 'bg-erfolg' }

/** Namen der Positionen je ID, aus den Positionslisten der Aufträge dieser Woche. */
function positionsNamen(ergebnisse: UseQueryResult<AuftragPosition[]>[]): Map<string, string> {
  return new Map(ergebnisse.flatMap((e) => e.data ?? []).map((p) => [p.id, p.kurztext]))
}

function Zeiterfassung() {
  const { mitarbeiter: ich, abo } = useKontext()
  const buero = istBuero(ich.rolle)
  const [start, setStart] = useState(() => wochenstart(new Date()))
  // Büro sieht zuerst alle, Monteure sehen ohnehin nur die eigenen Zeiten.
  const [filter, setFilter] = useState<string>(buero ? ALLE : ich.id)
  const [statusFilter, setStatusFilter] = useState<typeof ALLE | ZeitStatus>(ALLE)
  const [dialog, setDialog] = useState<{ offen: boolean; zeit?: Zeit }>({ offen: false })
  const [loeschen, setLoeschen] = useState<Zeit | null>(null)

  const { data: alleMitarbeiter = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: buero })
  const { data: zeiten, isPending } = useQuery(zeitenAbfrage(start, addDays(start, 7), filter === ALLE ? null : filter))
  const entfernen = useZeitLoeschen()
  const statusSetzen = useZeitenStatus()

  const woche = useMemo(() => zeiten ?? [], [zeiten])
  const wochensumme = useMemo(() => woche.reduce((s, z) => s + (z.minuten ?? 0), 0), [woche])
  const summen = useMemo(() => summenJeStatus(woche), [woche])
  const anzahl = useMemo(() => anzahlJeStatus(woche), [woche])
  const jeMitarbeiter = useMemo(() => {
    const jePerson = new Map<string, { vorname: string; nachname: string; farbe: string; minuten: number }>()
    for (const z of woche) {
      if (!z.mitarbeiter) continue
      const bisher = jePerson.get(z.mitarbeiter_id) ?? { vorname: z.mitarbeiter.vorname, nachname: z.mitarbeiter.nachname, farbe: z.mitarbeiter.farbe, minuten: 0 }
      bisher.minuten += z.minuten ?? 0
      jePerson.set(z.mitarbeiter_id, bisher)
    }
    return [...jePerson.entries()].sort((a, b) => a[1].vorname.localeCompare(b[1].vorname))
  }, [woche])

  // Die Liste folgt dem Statusfilter, die Zähler darüber zeigen immer die ganze Woche.
  const sichtbar = statusFilter === ALLE ? woche : woche.filter((z) => zeitStatus(z.status) === statusFilter)
  const zumEinreichen = einreichbar(woche, ich.id)
  const eingereichte = sichtbar.filter((z) => zeitStatus(z.status) === 'eingereicht')
  const eigeneUhrLaeuft = woche.some((z) => z.mitarbeiter_id === ich.id && !z.ende)

  // Monteure lesen keine Angebote: Die Namen der Positionen kommen je Auftrag aus der Datenbankfunktion.
  const auftraegeMitPosition = useMemo(() => [...new Set(woche.flatMap((z) => (z.angebot_position_id && z.auftrag_id ? [z.auftrag_id] : [])))], [woche])
  const positionen = useQueries({ queries: auftraegeMitPosition.map((id) => auftragPositionenAbfrage(id)), combine: positionsNamen })

  const zeigeMitarbeiter = buero && filter === ALLE
  const darfAendern = (z: Zeit) => abo.schreibbar && (buero || z.mitarbeiter_id === ich.id)
  const inArbeit = (z: Zeit) => statusSetzen.isPending && statusSetzen.variables.ids.includes(z.id)

  function setzen(ids: string[], von: ZeitStatus | ZeitStatus[], nach: ZeitStatus, meldung: (anzahl: number) => string) {
    statusSetzen.mutate(
      { ids, von, nach },
      {
        onSuccess: (geaendert) => {
          if (geaendert === 0) toast.error('Nichts geändert: Die Einträge haben inzwischen einen anderen Stand.')
          else toast.success(meldung(geaendert))
        },
        onError: (e) => toast.error(e.message, { duration: 8000 }),
      },
    )
  }

  const einreichen = () =>
    setzen(
      zumEinreichen.map((z) => z.id),
      'offen',
      'eingereicht',
      (n) => `${n === 1 ? 'Eine Zeit' : `${n} Zeiten`} eingereicht${eigeneUhrLaeuft ? '. Die laufende Uhr ist nicht dabei.' : ''}`,
    )
  const zurueckholen = (z: Zeit) => setzen([z.id], 'eingereicht', 'offen', () => 'Zurückgeholt. Jetzt kannst du die Zeit ändern.')
  const freigeben = (z: Zeit) => setzen([z.id], ['offen', 'eingereicht'], 'freigegeben', () => 'Zeit freigegeben')
  const freigabeZurueck = (z: Zeit) => setzen([z.id], 'freigegeben', 'eingereicht', () => 'Freigabe zurückgenommen')
  const alleFreigeben = () =>
    setzen(
      eingereichte.map((z) => z.id),
      'eingereicht',
      'freigegeben',
      (n) => `${n === 1 ? 'Eine Zeit' : `${n} Zeiten`} freigegeben`,
    )

  /** Der Schritt, der bei diesem Eintrag als Nächstes ansteht, je nach Rolle. */
  function schritt(z: Zeit): { text: string; kurz: string; icon: typeof Check; tun: () => void } | null {
    if (!darfAendern(z)) return null
    const s = zeitStatus(z.status)
    if (buero) {
      if (s === 'freigegeben') return { text: 'Freigabe zurücknehmen', kurz: 'Zurücknehmen', icon: Undo2, tun: () => freigabeZurueck(z) }
      if (freigebbar(z)) return { text: 'Freigeben', kurz: 'Freigeben', icon: Check, tun: () => freigeben(z) }
      return null
    }
    if (s === 'eingereicht') return { text: 'Zurückholen', kurz: 'Zurückholen', icon: Undo2, tun: () => zurueckholen(z) }
    return null
  }

  const beschriftung = (z: Zeit) => `${datumKurz(z.beginn)} ${uhrzeit(z.beginn)}–${z.ende ? uhrzeit(z.ende) : ''}`

  return (
    <>
      <Seitenkopf
        titel="Zeiten"
        untertitel={buero ? 'Stempeln, nachtragen, freigeben.' : 'Deine Stunden dieser Woche.'}
        aktionen={
          <>
            <KnopfLink
              to="/zeiterfassung/druck"
              search={{ mitarbeiter: buero && filter !== ALLE ? filter : undefined, von: isoDatum(start), bis: isoDatum(addDays(start, 6)) }}
              variante="sekundaer"
            >
              <Printer className="h-4 w-4" />
              Stundenzettel
            </KnopfLink>
            {abo.schreibbar && (
              <Knopf variante="sekundaer" onClick={() => setDialog({ offen: true })}>
                <Plus className="h-4 w-4" />
                Zeit nachtragen
              </Knopf>
            )}
          </>
        }
      />

      {/* Das Büro hat eine Spalte und einen Knopf mehr je Zeile: Neben der Stempeluhr ist dafür erst ab 1440 px Platz. */}
      <div className={cn('grid items-start gap-5', buero ? 'min-[1440px]:grid-cols-[340px_minmax(0,1fr)]' : 'xl:grid-cols-[340px_minmax(0,1fr)]')}>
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

            <div className="grid grid-cols-3 items-end gap-x-4 gap-y-3 border-b border-linie px-5 py-3 sm:flex sm:flex-wrap sm:gap-x-7">
              <div className="col-span-3 sm:col-span-1">
                <div className="eyebrow">Woche gesamt</div>
                <div className="zahl text-[22px] font-medium leading-tight" data-testid="wochensumme">
                  {dauer(wochensumme)}
                </div>
              </div>
              {ZEIT_STATUS_FOLGE.map((s) => (
                <div key={s} data-testid={`summe-${s}`}>
                  <div className="eyebrow flex items-center gap-1.5">
                    <span className={cn('h-2 w-2 rounded-full', PUNKT[s])} aria-hidden />
                    {ZEIT_STATUS[s].label}
                  </div>
                  <div className="zahl text-[17px] leading-tight">{dauer(summen[s])}</div>
                </div>
              ))}
              {!buero && abo.schreibbar && woche.length > 0 && (
                <div className="col-span-3 sm:ml-auto">
                  <Knopf className="h-12 w-full text-base sm:h-10 sm:w-auto sm:text-[15px]" onClick={einreichen} disabled={zumEinreichen.length === 0} laedt={statusSetzen.isPending && statusSetzen.variables.nach === 'eingereicht'}>
                    <Send className="h-4 w-4" />
                    Woche einreichen
                  </Knopf>
                  <p className="mt-1 text-sm text-grau sm:text-right" data-testid="einreichen-hinweis">
                    {zumEinreichen.length > 0
                      ? `${zumEinreichen.length === 1 ? 'Ein Eintrag geht' : `${zumEinreichen.length} Einträge gehen`} ans Büro.`
                      : eigeneUhrLaeuft
                        ? 'Stoppe erst die Uhr.'
                        : 'Nichts mehr offen.'}
                  </p>
                </div>
              )}
            </div>

            {zeigeMitarbeiter && jeMitarbeiter.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-linie px-4 py-2">
                {jeMitarbeiter.map(([id, m]) => (
                  <button key={id} onClick={() => setFilter(id)} className="flex items-center gap-2 rounded-knopf px-1.5 py-1 text-left hover:bg-beton" title="Nur diese Person zeigen">
                    <Avatar kuerzel={initialen(m.vorname, m.nachname)} farbe={m.farbe} className="h-7 w-7 text-[11px]" />
                    <span className="leading-tight">
                      <span className="block text-sm font-semibold">{m.vorname}</span>
                      <span className="zahl block text-sm text-grau">{dauer(m.minuten)}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {buero && woche.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-linie px-4 py-2.5">
                <Reiter
                  aktiv={statusFilter}
                  onWechsel={setStatusFilter}
                  werte={[{ wert: ALLE, label: 'Alle', anzahl: woche.length }, ...ZEIT_STATUS_FOLGE.map((s) => ({ wert: s, label: ZEIT_STATUS[s].label, anzahl: anzahl[s] }))]}
                />
                {abo.schreibbar && eingereichte.length > 0 && (
                  <Knopf onClick={alleFreigeben} laedt={statusSetzen.isPending && statusSetzen.variables.ids.length > 1}>
                    <CheckCheck className="h-4 w-4" />
                    Alle eingereichten freigeben
                    <span className="zahl text-sm opacity-80">{eingereichte.length}</span>
                  </Knopf>
                )}
              </div>
            )}

            {isPending ? (
              <Laden />
            ) : woche.length === 0 ? (
              <Leer
                icon={Clock}
                titel="Keine Zeiten in dieser Woche"
                text="Starte die Stempeluhr oder trag eine Zeit nach."
                aktion={abo.schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Zeit nachtragen</Knopf>}
              />
            ) : sichtbar.length === 0 ? (
              <p className="px-5 py-8 text-center text-grau">Kein Eintrag mit diesem Status in dieser Woche.</p>
            ) : (
              <>
                <div className="hidden md:block">
                  <Tabelle>
                    <thead>
                      <tr>
                        <Th>Tag und Zeit</Th>
                        {zeigeMitarbeiter && <Th>Wer</Th>}
                        <Th className="w-full max-w-0 truncate">Auftrag und Tätigkeit</Th>
                        <Th rechts>Dauer</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {sichtbar.map((z) => {
                        const s = zeitStatus(z.status)
                        const naechster = schritt(z)
                        const gesperrt = sperrgrund(z.status, buero) !== null
                        const position = z.angebot_position_id ? positionen.get(z.angebot_position_id) : undefined
                        return (
                          <tr key={z.id} className="hover:bg-beton/60">
                            <Td className="whitespace-nowrap">
                              {datumKurz(z.beginn)}
                              <span className="zahl block text-sm text-grau">
                                {uhrzeit(z.beginn)}–{z.ende ? uhrzeit(z.ende) : ''}
                                {z.pause_minuten > 0 && ` · ${z.pause_minuten} min`}
                              </span>
                            </Td>
                            {zeigeMitarbeiter && <Td className="whitespace-nowrap">{name(z.mitarbeiter)}</Td>}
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
                              {(position || z.taetigkeit) && (
                                <span className="block truncate text-sm text-grau" title={[position, z.taetigkeit].filter(Boolean).join(' · ')}>
                                  {[position, z.taetigkeit].filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </Td>
                            <Td rechts className="whitespace-nowrap">
                              {z.ende ? <span className="zahl block">{dauer(z.minuten)}</span> : <Badge variante="signal">läuft</Badge>}
                              {z.ende && (
                                <Badge variante={ZEIT_STATUS[s].variante} className="mt-1">
                                  {ZEIT_STATUS[s].label}
                                </Badge>
                              )}
                            </Td>
                            <Td rechts className="whitespace-nowrap">
                              {naechster && (
                                <Knopf variante="sekundaer" groesse="klein" onClick={naechster.tun} laedt={inArbeit(z)} title={naechster.text} aria-label={naechster.text} className="mr-1">
                                  {!inArbeit(z) && <naechster.icon className="h-4 w-4" />}
                                  <span className={buero ? 'hidden xl:inline' : 'hidden min-[1400px]:inline'}>{naechster.kurz}</span>
                                </Knopf>
                              )}
                              {gesperrt ? (
                                <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, zeit: z })} aria-label="Zeit ansehen" title="Ansehen">
                                  <Eye className="h-4 w-4" />
                                </Knopf>
                              ) : (
                                darfAendern(z) && (
                                  <>
                                    <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, zeit: z })} aria-label="Zeit bearbeiten" title="Bearbeiten">
                                      <Pencil className="h-4 w-4" />
                                    </Knopf>
                                    <Knopf variante="still" groesse="klein" onClick={() => setLoeschen(z)} aria-label="Zeit löschen" title="Löschen">
                                      <Trash2 className="h-4 w-4" />
                                    </Knopf>
                                  </>
                                )
                              )}
                            </Td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </Tabelle>
                </div>

                <ul className="divide-y divide-linie md:hidden">
                  {sichtbar.map((z) => {
                    const s = zeitStatus(z.status)
                    const naechster = schritt(z)
                    const gesperrt = sperrgrund(z.status, buero) !== null
                    const position = z.angebot_position_id ? positionen.get(z.angebot_position_id) : undefined
                    return (
                      <li key={z.id} className="px-4 py-3">
                        <div className="flex items-start gap-3">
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
                            {position && <p className="break-words text-sm text-grau">{position}</p>}
                            {z.taetigkeit && <p className="break-words text-sm text-grau">{z.taetigkeit}</p>}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            {z.ende ? <span className="zahl font-medium">{dauer(z.minuten)}</span> : <Badge variante="signal">läuft</Badge>}
                            {z.ende && <Badge variante={ZEIT_STATUS[s].variante}>{ZEIT_STATUS[s].label}</Badge>}
                          </div>
                        </div>
                        {(naechster || gesperrt || darfAendern(z)) && (
                          <div className="mt-2.5 flex items-center gap-2">
                            {naechster && (
                              <Knopf variante="sekundaer" className="h-11 min-w-0 flex-1" onClick={naechster.tun} laedt={inArbeit(z)}>
                                {!inArbeit(z) && <naechster.icon className="h-4 w-4 shrink-0" />}
                                <span className="truncate">{naechster.text}</span>
                              </Knopf>
                            )}
                            <span className="ml-auto flex shrink-0 gap-1">
                              {gesperrt ? (
                                <Knopf variante="sekundaer" className="h-11 w-11 px-0" onClick={() => setDialog({ offen: true, zeit: z })} aria-label="Zeit ansehen">
                                  <Eye className="h-5 w-5" />
                                </Knopf>
                              ) : (
                                darfAendern(z) && (
                                  <>
                                    <Knopf variante="sekundaer" className="h-11 w-11 px-0" onClick={() => setDialog({ offen: true, zeit: z })} aria-label="Zeit bearbeiten">
                                      <Pencil className="h-5 w-5" />
                                    </Knopf>
                                    <Knopf variante="sekundaer" className="h-11 w-11 px-0" onClick={() => setLoeschen(z)} aria-label="Zeit löschen">
                                      <Trash2 className="h-5 w-5" />
                                    </Knopf>
                                  </>
                                )
                              )}
                            </span>
                          </div>
                        )}
                      </li>
                    )
                  })}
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
        text={loeschen ? `${beschriftung(loeschen)} wird gelöscht.` : ''}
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
            onError: (e) => {
              toast.error(e.message, { duration: 8000 })
              setLoeschen(null)
            },
          })
        }
      />
    </>
  )
}
