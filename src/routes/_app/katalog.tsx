import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ClipboardList, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Menue, MenuePunkt, Reiter, Seitenkopf, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Auswahl, Eingabe } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { katalogAbfrage, katalogSetsAbfrage, marge, useKatalogLoeschen, useStarterKatalogLaden, type KatalogPosition } from '#/features/katalog/abfragen'
import { SetsReiter } from '#/features/katalog/sets'
import { KatalogDialog } from '#/features/katalog/katalog-dialog'
import { KATALOG_VORLAGEN } from '#/features/katalog/vorlagen'
import { cn } from '#/lib/cn'
import { GEWERKE, nurBuero, useKontext } from '#/lib/kontext'
import { euro } from '#/lib/geld'
import { LEISTUNGSARTEN } from '#/lib/status'

export const Route = createFileRoute('/_app/katalog')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(katalogAbfrage(false)),
  component: Katalog,
})

function margeText(position: KatalogPosition): string {
  const m = marge(position)
  return m === null ? '–' : `${m.toLocaleString('de-DE', { maximumFractionDigits: 0 })} %`
}

function Katalog() {
  const { abo, betrieb } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: positionen, isPending } = useQuery(katalogAbfrage(false))
  const { data: sets } = useQuery(katalogSetsAbfrage(false))
  const [ansicht, setAnsicht] = useState<'leistungen' | 'sets'>('leistungen')
  const [setNeu, setSetNeu] = useState(false)
  const [suche, setSuche] = useState('')
  const [kategorie, setKategorie] = useState('')
  const [dialog, setDialog] = useState<{ offen: boolean; position?: KatalogPosition }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<KatalogPosition | null>(null)
  const loeschen = useKatalogLoeschen()
  const starter = useStarterKatalogLaden()
  const gewerk = betrieb.gewerke[0] ?? 'maler'
  const standardUst = betrieb.kleinunternehmer ? 0 : 19

  const kategorien = useMemo(
    () => [...new Set((positionen ?? []).map((p) => p.kategorie).filter((k): k is string => Boolean(k)))].sort((a, b) => a.localeCompare(b, 'de')),
    [positionen],
  )

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return (positionen ?? [])
      .filter(
        (p) =>
          (kategorie === '' || p.kategorie === kategorie) &&
          (begriff === '' || [p.kurztext, p.nummer, p.langtext, p.kategorie].some((w) => w?.toLowerCase().includes(begriff))),
      )
      .sort(
        // Nach Nummer wie im gedruckten Katalog (M-100 vor M-110), Positionen ohne Nummer ans Ende.
        (a, b) =>
          Number(a.nummer === null) - Number(b.nummer === null) ||
          (a.nummer ?? '').localeCompare(b.nummer ?? '', 'de', { numeric: true }) ||
          a.kurztext.localeCompare(b.kurztext, 'de'),
      )
  }, [positionen, suche, kategorie])

  function starterLaden() {
    starter.mutate(
      { positionen: KATALOG_VORLAGEN[gewerk].map((v) => ({ ...v, ust_satz: standardUst })) },
      {
        onSuccess: (neu) => toast.success(`${neu.length} Leistungen angelegt. Passe die Preise an deine Kalkulation an.`),
        onError: (e) => toast.error(e.message),
      },
    )
  }

  const aktionen = (p: KatalogPosition) =>
    schreibbar && (
      <Menue
        ausloeser={
          <Knopf variante="still" groesse="klein" aria-label={`Aktionen für ${p.kurztext}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Knopf>
        }
      >
        <MenuePunkt icon={Pencil} onSelect={() => setDialog({ offen: true, position: p })}>
          Bearbeiten
        </MenuePunkt>
        <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(p)}>
          Löschen
        </MenuePunkt>
      </Menue>
    )

  return (
    <>
      <Seitenkopf
        titel="Katalog"
        untertitel={
          positionen && positionen.length > 0
            ? `${positionen.length} ${positionen.length === 1 ? 'Position' : 'Positionen'} im Katalog`
            : 'Dein Katalog aus Leistungen und Material. Daraus baust du Angebote in Minuten.'
        }
        aktionen={
          schreibbar &&
          (ansicht === 'sets' ? (
            <Knopf onClick={() => setSetNeu(true)} disabled={(positionen ?? []).every((p) => !p.aktiv)}>
              <Plus className="h-4 w-4" />
              Neues Set
            </Knopf>
          ) : (
            <>
              <KnopfLink to="/katalog/import" variante="sekundaer" aria-label="Importieren" className="max-sm:w-10 max-sm:px-0">
                <Upload className="h-4 w-4" />
                <span className="max-sm:hidden">Importieren</span>
              </KnopfLink>
              <Knopf onClick={() => setDialog({ offen: true })}>
                <Plus className="h-4 w-4" />
                Neue Leistung
              </Knopf>
            </>
          ))
        }
      />

      <Reiter
        className="mb-4"
        aktiv={ansicht}
        onWechsel={setAnsicht}
        werte={[
          { wert: 'leistungen', label: 'Leistungen', anzahl: positionen?.length ?? 0 },
          { wert: 'sets', label: 'Leistungs-Sets', anzahl: sets?.length ?? 0 },
        ]}
      />

      {ansicht === 'sets' && (
        <Karte>
          <SetsReiter neu={setNeu} onNeu={setSetNeu} />
        </Karte>
      )}

      <Karte className={cn(ansicht !== 'leistungen' && 'hidden')}>
        {positionen && positionen.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-linie p-3">
            <div className="relative min-w-52 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
              <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Text oder Nummer …" className="pl-9" aria-label="Katalog durchsuchen" />
            </div>
            {kategorien.length > 0 && (
              <Auswahl value={kategorie} onChange={(e) => setKategorie(e.target.value)} className="w-auto" aria-label="Nach Kategorie filtern">
                <option value="">Alle Kategorien</option>
                {kategorien.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </Auswahl>
            )}
          </div>
        )}

        {isPending ? (
          <Laden />
        ) : !positionen || positionen.length === 0 ? (
          <Leer
            icon={ClipboardList}
            titel="Dein Katalog ist noch leer"
            text={`Starte mit einem Dutzend typischer Positionen für ${GEWERKE[gewerk].name} und passe die Preise an. Oder leg deine eigenen an.`}
            aktion={
              schreibbar && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Knopf onClick={starterLaden} laedt={starter.isPending}>
                    Starter-Katalog laden
                  </Knopf>
                  <Knopf variante="sekundaer" onClick={() => setDialog({ offen: true })}>
                    Eigene Leistung anlegen
                  </Knopf>
                </div>
              )
            }
          />
        ) : gefiltert.length === 0 ? (
          <Leer icon={Search} titel="Kein Treffer" text="Zu dieser Suche gibt es keine Position im Katalog." />
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Nr.</Th>
                    <Th>Kurztext</Th>
                    <Th>Einheit</Th>
                    <Th>Art</Th>
                    <Th rechts>VK netto</Th>
                    <Th rechts>EK</Th>
                    <Th rechts>Marge</Th>
                    <Th>Status</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {gefiltert.map((p) => (
                    <tr key={p.id} className={cn('hover:bg-beton/60', !p.aktiv && 'text-grau')}>
                      <Td className="zahl whitespace-nowrap text-grau">{p.nummer ?? '–'}</Td>
                      <Td>
                        {schreibbar ? (
                          <button className="text-left font-semibold hover:text-signal-hover" onClick={() => setDialog({ offen: true, position: p })}>
                            {p.kurztext}
                          </button>
                        ) : (
                          <span className="font-semibold">{p.kurztext}</span>
                        )}
                        {p.kategorie && <span className="block text-sm text-grau">{p.kategorie}</span>}
                      </Td>
                      <Td className="text-grau">{p.einheit}</Td>
                      <Td className="text-grau">{LEISTUNGSARTEN[p.leistungsart]}</Td>
                      <Td zahl>{euro(p.preis_cents)}</Td>
                      <Td zahl className="text-grau">
                        {p.ek_cents === null ? '–' : euro(p.ek_cents)}
                      </Td>
                      <Td zahl className="text-grau">
                        {margeText(p)}
                      </Td>
                      <Td>{p.aktiv ? <Badge variante="erfolg">Aktiv</Badge> : <Badge>Inaktiv</Badge>}</Td>
                      <Td rechts className="w-12 px-2">
                        {aktionen(p)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {gefiltert.map((p) => (
                <li key={p.id} className={cn('flex items-start gap-2 px-4 py-3', !p.aktiv && 'text-grau')}>
                  <button className="min-w-0 flex-1 text-left" disabled={!schreibbar} onClick={() => setDialog({ offen: true, position: p })}>
                    <span className="block font-semibold">{p.kurztext}</span>
                    <span className="block text-sm text-grau">
                      {[p.nummer, p.kategorie, LEISTUNGSARTEN[p.leistungsart]].filter(Boolean).join(' · ')}
                      {!p.aktiv && ' · inaktiv'}
                    </span>
                    <span className="zahl mt-0.5 block text-sm">
                      {euro(p.preis_cents)} / {p.einheit}
                      {marge(p) !== null && <span className="text-grau"> · Marge {margeText(p)}</span>}
                    </span>
                  </button>
                  {aktionen(p)}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <KatalogDialog offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} position={dialog.position} standardUst={standardUst} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Leistung löschen?"
        text={`„${zuLoeschen?.kurztext}“ verschwindet aus dem Katalog. Bestehende Angebote und Rechnungen behalten ihre Positionen. Willst du sie nur nicht mehr anbieten, setz sie besser auf inaktiv.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Leistung gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
