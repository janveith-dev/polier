import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart3 } from 'lucide-react'
import { Badge, Karte, KartenKopf, Laden, Leer, Meldung, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Auswahl } from '#/components/ui/eingabe'
import { KATEGORIEN, type Kategorie } from '#/features/eingangsrechnungen/rechnen'
import { auswertungAbfrage, type AuswertungAuftrag } from '#/features/nachkalkulation/abfragen'
import { AbweichungText, SollIstBalken } from '#/features/nachkalkulation/karte'
import { ergebnis, laeuftNoch, prozent, type Zeitraum } from '#/features/nachkalkulation/rechnen'
import { dateiSpeichern } from '#/features/rechnungen/abfragen'
import { cn } from '#/lib/cn'
import { datum } from '#/lib/format'
import { betrag, euro } from '#/lib/geld'
import { AUFTRAG_STATUS } from '#/lib/status'
import { AnsichtLeiste, Kennzahl } from './kennzahl'
import { csvText } from './rechnen'

type Sortierung = 'datum' | 'marge' | 'db' | 'abweichung'

/** Was die Aufträge gebracht und gekostet haben, dazu die Betriebskosten. */
export function AuftraegeAnsicht({ von, bis, zeit, zeitWahl }: { von: string | null; bis: string | null; zeit: Zeitraum; zeitWahl: ReactNode }) {
  const { data, isPending, error } = useQuery(auswertungAbfrage(von, bis))
  const [sortierung, setSortierung] = useState<Sortierung>('datum')

  const zeilen = useMemo(
    () =>
      (data?.auftraege ?? []).map((a: AuswertungAuftrag) => ({
        ...a,
        laeuft: laeuftNoch(a.status),
        e: ergebnis({
          erloes_cents: a.erloes_cents,
          fakturiert_cents: a.fakturiert_cents,
          soll: a.soll_cents,
          ist: a.ist_cents,
        }),
      })),
    [data],
  )
  const sortiert = useMemo(() => {
    const liste = [...zeilen]
    if (sortierung === 'marge') liste.sort((a, b) => (a.e.margeIst ?? Infinity) - (b.e.margeIst ?? Infinity))
    if (sortierung === 'db') liste.sort((a, b) => b.e.dbIst - a.e.dbIst)
    if (sortierung === 'abweichung') liste.sort((a, b) => b.ist_cents - b.soll_cents - (a.ist_cents - a.soll_cents))
    return liste
  }, [zeilen, sortierung])

  // In die Summen zählen nur fertige Aufträge: bei laufenden fehlen noch Kosten.
  const fertig = zeilen.filter((z) => !z.laeuft)
  const laufend = zeilen.length - fertig.length
  const erloes = fertig.reduce((s, z) => s + z.e.erloes, 0)
  const kosten = fertig.reduce((s, z) => s + z.ist_cents, 0)
  const db = erloes - kosten
  const marge = erloes > 0 ? Math.round((db / erloes) * 1000) / 10 : null
  const betriebskosten = (data?.betriebskosten ?? []).reduce((s, k) => s + k.netto_cents, 0)
  const groessteKategorie = Math.max(1, ...(data?.betriebskosten ?? []).map((k) => k.netto_cents))
  const satzFehlt = zeilen.some((z) => z.kostensatz_fehlt)

  function csv() {
    const kopf = ['Auftrag', 'Titel', 'Kunde', 'Status', 'Stichtag', 'Erlös netto', 'Kosten Soll', 'Kosten Ist', 'Deckungsbeitrag', 'Marge %']
    const reihen = sortiert.map((z) => [
      z.nummer,
      z.titel,
      z.kunde_name,
      AUFTRAG_STATUS[z.status].label,
      datum(z.stichtag),
      betrag(z.e.erloes),
      betrag(z.soll_cents),
      betrag(z.ist_cents),
      betrag(z.e.dbIst),
      z.e.margeIst === null ? '' : z.e.margeIst.toLocaleString('de-DE'),
    ])
    dateiSpeichern(csvText(kopf, reihen), `auswertung-${zeit}.csv`, 'text/csv;charset=utf-8')
  }

  return (
    <>
      <AnsichtLeiste zeitWahl={zeitWahl} onCsv={zeilen.length > 0 ? csv : undefined} />

      {isPending ? (
        <Laden />
      ) : error ? (
        <Meldung variante="fehler">Die Auswertung lässt sich gerade nicht laden.</Meldung>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kennzahl label="Erlös" wert={euro(erloes)} zusatz={`${fertig.length} ${fertig.length === 1 ? 'fertiger Auftrag' : 'fertige Aufträge'}`} />
            <Kennzahl label="Auftragskosten" wert={euro(kosten)} />
            <Kennzahl label="Deckungsbeitrag" wert={euro(db)} zusatz={marge !== null ? `${prozent(marge)} Marge` : undefined} farbe={db < 0 ? 'text-fehler' : undefined} />
            <Kennzahl label="Betriebskosten" wert={euro(betriebskosten)} zusatz="Rechnungen ohne Auftrag" />
            <Kennzahl label="Bleibt übrig" wert={euro(db - betriebskosten)} zusatz="vor Steuern und Unternehmerlohn" farbe={db - betriebskosten < 0 ? 'text-fehler' : undefined} />
          </div>

          {laufend > 0 && (
            <p className="mb-5 text-sm text-grau">
              {laufend === 1
                ? 'Ein Auftrag läuft noch. Er steht in der Liste, zählt aber erst nach dem Abschluss in die Summen.'
                : `${laufend} Aufträge laufen noch. Sie stehen in der Liste, zählen aber erst nach dem Abschluss in die Summen.`}
            </p>
          )}

          {satzFehlt && (
            <Meldung className="mb-5">Bei mindestens einem Auftrag fehlt der Kostensatz für die Stunden. Die Lohnkosten sind dort zu niedrig, der Deckungsbeitrag zu hoch.</Meldung>
          )}

          <Karte className="mb-5">
            <KartenKopf
              titel="Aufträge"
              aktion={
                zeilen.length > 1 && (
                  <Auswahl className="h-9 w-auto" value={sortierung} onChange={(e) => setSortierung(e.target.value as Sortierung)} aria-label="Sortierung">
                    <option value="datum">Neueste zuerst</option>
                    <option value="marge">Schwächste Marge zuerst</option>
                    <option value="abweichung">Größte Überschreitung zuerst</option>
                    <option value="db">Höchster Deckungsbeitrag zuerst</option>
                  </Auswahl>
                )
              }
            />
            {zeilen.length === 0 ? (
              <Leer
                icon={BarChart3}
                titel="Keine Aufträge in diesem Zeitraum"
                text="Maßgeblich ist der Abschluss des Auftrags, bei laufenden Aufträgen das Anlagedatum. Stornierte Aufträge zählen nicht."
              />
            ) : (
              <>
                <div className="hidden lg:block">
                  <Tabelle>
                    <thead>
                      <tr>
                        <Th>Auftrag</Th>
                        <Th rechts>Erlös</Th>
                        <Th rechts>Soll</Th>
                        <Th rechts>Ist</Th>
                        <Th className="w-36">Abweichung</Th>
                        <Th rechts>Deckungsbeitrag</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortiert.map((z) => (
                        <tr key={z.auftrag_id} className="hover:bg-beton/60">
                          <Td className="max-w-[320px]">
                            <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: z.auftrag_id }} className="block truncate">
                              <span className="zahl font-normal text-grau">{z.nummer}</span> {z.titel}
                            </ZeilenLink>
                            <span className="mt-0.5 flex items-center gap-2 text-sm text-grau">
                              <Badge variante={AUFTRAG_STATUS[z.status].variante}>{AUFTRAG_STATUS[z.status].label}</Badge>
                              <span className="min-w-0 truncate">
                                {z.kunde_name} · {datum(z.stichtag)}
                              </span>
                            </span>
                          </Td>
                          <Td zahl>{euro(z.e.erloes)}</Td>
                          <Td zahl className="text-grau">
                            {euro(z.soll_cents)}
                          </Td>
                          <Td zahl>{euro(z.ist_cents)}</Td>
                          <Td>
                            <span className="flex flex-col gap-1 text-sm">
                              <AbweichungText soll={z.soll_cents} ist={z.ist_cents} ampel={z.e.ampel} laeuft={z.laeuft} />
                              <SollIstBalken soll={z.soll_cents} ist={z.ist_cents} ampel={z.e.ampel} />
                            </span>
                          </Td>
                          <Td zahl className={cn(z.e.dbIst < 0 ? 'text-fehler' : z.laeuft && 'text-grau')}>
                            <span className={cn('block', !z.laeuft && 'font-semibold')}>{euro(z.e.dbIst)}</span>
                            <span className={cn('block text-sm', z.e.dbIst >= 0 && 'text-grau')}>
                              {z.laeuft ? <span className="font-sans">Zwischenstand</span> : prozent(z.e.margeIst)}
                            </span>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Tabelle>
                </div>
                <ul className="divide-y divide-linie lg:hidden">
                  {sortiert.map((z) => (
                    <li key={z.auftrag_id} className="px-4 py-3">
                      <ZeilenLink to="/auftraege/$auftragId" params={{ auftragId: z.auftrag_id }} className="block break-words">
                        <span className="zahl font-normal text-grau">{z.nummer}</span> {z.titel}
                      </ZeilenLink>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                        <span className="min-w-0 break-words">{z.kunde_name}</span>
                        <Badge variante={AUFTRAG_STATUS[z.status].variante}>{AUFTRAG_STATUS[z.status].label}</Badge>
                      </span>
                      <span className="mt-2 grid grid-cols-3 gap-x-3 text-sm">
                        <span>
                          <span className="block text-grau">Erlös</span>
                          <span className="zahl">{euro(z.e.erloes)}</span>
                        </span>
                        <span>
                          <span className="block text-grau">Kosten</span>
                          <span className="zahl">{euro(z.ist_cents)}</span>
                        </span>
                        <span className="text-right">
                          <span className="block text-grau">{z.laeuft ? 'DB bisher' : 'DB'}</span>
                          <span className={cn('zahl', z.e.dbIst < 0 ? 'text-fehler' : z.laeuft && 'text-grau', !z.laeuft && 'font-semibold')}>{euro(z.e.dbIst)}</span>
                        </span>
                      </span>
                      <span className="mt-2 flex items-center gap-3 text-sm">
                        <span className="min-w-0 flex-1">
                          <SollIstBalken soll={z.soll_cents} ist={z.ist_cents} ampel={z.e.ampel} />
                        </span>
                        <AbweichungText soll={z.soll_cents} ist={z.ist_cents} ampel={z.e.ampel} laeuft={z.laeuft} />
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Karte>

          <Karte>
            <KartenKopf titel="Betriebskosten" />
            {(data?.betriebskosten ?? []).length === 0 ? (
              <p className="px-5 py-6 text-grau">
                Keine Eingangsrechnungen ohne Auftrag in diesem Zeitraum. Miete, Fahrzeuge, Versicherungen und Büro erfasst du unter Eingangsrechnungen.
              </p>
            ) : (
              <ul className="divide-y divide-linie">
                {data?.betriebskosten.map((k) => (
                  <li key={k.kategorie} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[14rem_1fr_8rem]">
                    <span className="min-w-0">
                      <span className="font-semibold">{KATEGORIEN[k.kategorie as Kategorie] ?? k.kategorie}</span>
                      <span className="ml-2 text-sm text-grau">
                        {k.anzahl} {k.anzahl === 1 ? 'Rechnung' : 'Rechnungen'}
                      </span>
                    </span>
                    <span className="zahl text-right sm:order-last">{euro(k.netto_cents)}</span>
                    <span className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-linie sm:col-span-1" aria-hidden>
                      <span
                        className="block h-full rounded-full bg-stahl"
                        style={{
                          width: `${Math.max(2, Math.round((k.netto_cents / groessteKategorie) * 100))}%`,
                        }}
                      />
                    </span>
                  </li>
                ))}
                <li className="flex items-baseline justify-between gap-3 border-t border-linie-stark px-5 py-3">
                  <span className="font-semibold">Betriebskosten netto</span>
                  <span className="zahl text-lg font-medium">{euro(betriebskosten)}</span>
                </li>
              </ul>
            )}
          </Karte>
        </>
      )}
    </>
  )
}
