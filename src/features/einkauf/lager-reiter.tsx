import { useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Boxes, PackagePlus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Meldung, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Eingabe, Feld, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { useKontext } from '#/lib/kontext'
import { menge } from '#/lib/geld'
import { daten, supabase } from '#/lib/supabase'
import { lagerAbfrage, useBestellungAnlegen, useLagerSpeichern, type LagerArtikel } from './abfragen'
import { lagerLage } from './rechnen'

function BestandDialog({ artikel, onZu }: { artikel: LagerArtikel; onZu: () => void }) {
  const speichern = useLagerSpeichern()
  const [bestand, setBestand] = useState<number | null>(artikel.bestand?.menge ?? 0)
  const [mindest, setMindest] = useState<number | null>(artikel.bestand?.mindestmenge ?? 0)
  const [lagerort, setLagerort] = useState(artikel.bestand?.lagerort ?? '')
  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel="Bestand" beschreibung={artikel.kurztext} breite="schmal">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (bestand === null) return
          speichern.mutate(
            { katalog_id: artikel.id, menge: bestand, mindestmenge: Math.max(0, mindest ?? 0), lagerort: lagerort.trim() || null },
            {
              onSuccess: () => {
                toast.success('Bestand gespeichert')
                onZu()
              },
              onError: (fehler) => toast.error(fehler.message),
            },
          )
        }}
        className="flex flex-col gap-3.5"
      >
        <div className="grid grid-cols-2 gap-3">
          <Feld label={`Gezählt (${artikel.einheit})`} pflicht>
            {(id) => <MengeEingabe id={id} wert={bestand} onWert={setBestand} autoFocus />}
          </Feld>
          <Feld label="Mindestmenge" hinweis="Darunter meldet Polier „knapp“.">
            {(id) => <MengeEingabe id={id} wert={mindest} onWert={setMindest} />}
          </Feld>
        </div>
        <Feld label="Lagerort">{(id) => <Eingabe id={id} value={lagerort} onChange={(e) => setLagerort(e.target.value)} placeholder="z. B. Regal 3, Fahrzeug 1" />}</Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={onZu}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={speichern.isPending} disabled={bestand === null}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

export function LagerReiter() {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const { data: artikel = [], isPending } = useQuery(lagerAbfrage)
  const bestellen = useBestellungAnlegen()
  const [suche, setSuche] = useState('')
  const [nurKnapp, setNurKnapp] = useState(false)
  const [offen, setOffen] = useState<LagerArtikel | null>(null)
  const [laedt, setLaedt] = useState(false)

  const mitLage = useMemo(
    () => artikel.map((a) => ({ ...a, lage: a.bestand ? lagerLage(a.bestand) : null })),
    [artikel],
  )
  const knapp = mitLage.filter((a) => a.lage === 'leer' || a.lage === 'knapp')
  const begriff = suche.trim().toLowerCase()
  const sichtbar = (nurKnapp ? knapp : mitLage).filter(
    (a) => begriff === '' || a.kurztext.toLowerCase().includes(begriff) || (a.nummer ?? '').toLowerCase().includes(begriff) || (a.bestand?.lagerort ?? '').toLowerCase().includes(begriff),
  )
  const bestellbar = knapp.filter((a) => a.lieferant_id)

  /** Je Lieferant ein Entwurf, der das Lager wieder auf die Mindestmenge bringt. */
  async function nachbestellen() {
    setLaedt(true)
    try {
      const jeLieferant = new Map<string, typeof bestellbar>()
      for (const a of bestellbar) jeLieferant.set(a.lieferant_id!, [...(jeLieferant.get(a.lieferant_id!) ?? []), a])
      let erste: string | null = null
      for (const [lieferantId, liste] of jeLieferant) {
        const bestellung = await bestellen.mutateAsync({ lieferant_id: lieferantId })
        erste ??= bestellung.id
        daten(
          await supabase.from('bestell_positionen').insert(
            liste.map((a, i) => ({
              bestellung_id: bestellung.id,
              sortierung: i + 1,
              katalog_id: a.id,
              artikelnummer: a.lieferant_artikelnummer,
              bezeichnung: a.kurztext,
              menge: Math.max(1, Math.ceil((a.bestand?.mindestmenge ?? 0) - (a.bestand?.menge ?? 0))),
              einheit: a.einheit,
              ek_cents: a.ek_cents ?? 0,
            })),
          ),
        )
      }
      toast.success(jeLieferant.size === 1 ? 'Bestellentwurf angelegt' : `${jeLieferant.size} Bestellentwürfe angelegt`)
      if (jeLieferant.size === 1 && erste) void navigate({ to: '/bestellungen/$bestellungId', params: { bestellungId: erste } })
      else void navigate({ to: '/bestellungen', search: { reiter: 'bestellungen' } })
    } catch (fehler) {
      toast.error(fehler instanceof Error ? fehler.message : 'Das hat nicht geklappt.')
    } finally {
      setLaedt(false)
    }
  }

  if (isPending) return <Laden />
  if (artikel.length === 0) {
    return (
      <Karte>
        <Leer
          icon={Boxes}
          titel="Kein Material im Katalog"
          text="Das Lager führt Bestände für Katalogartikel der Art Material. Leg sie im Katalog an, dann kannst du hier zählen."
          aktion={
            <Link to="/katalog" className="font-semibold text-stahl hover:underline">
              Zum Katalog
            </Link>
          }
        />
      </Karte>
    )
  }

  return (
    <>
      {knapp.length > 0 && (
        <Meldung variante="hinweis" className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>{knapp.length === 1 ? 'Ein Artikel ist' : `${knapp.length} Artikel sind`} knapp oder leer.</strong>
            {bestellbar.length < knapp.length && ' Artikel ohne Lieferant im Katalog lassen sich nicht automatisch nachbestellen.'}
          </span>
          {abo.schreibbar && bestellbar.length > 0 && (
            <Knopf variante="sekundaer" groesse="klein" laedt={laedt} onClick={() => void nachbestellen()}>
              <PackagePlus className="h-4 w-4" />
              Nachbestellen
            </Knopf>
          )}
        </Meldung>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau-hell" />
          <Eingabe className="pl-9" placeholder="Artikel oder Lagerort" value={suche} onChange={(e) => setSuche(e.target.value)} aria-label="Lager durchsuchen" />
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-4 w-4 accent-signal" checked={nurKnapp} onChange={(e) => setNurKnapp(e.target.checked)} />
          Nur knapp
        </label>
      </div>

      <Karte>
        {sichtbar.length === 0 ? (
          <p className="px-5 py-8 text-center text-grau">Nichts gefunden.</p>
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Artikel</Th>
                    <Th>Lieferant</Th>
                    <Th>Lagerort</Th>
                    <Th rechts>Mindestmenge</Th>
                    <Th rechts>Bestand</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {sichtbar.map((a) => (
                    <tr key={a.id}>
                      <Td>
                        <span className="font-semibold">{a.kurztext}</span>
                        {a.nummer && <span className="zahl ml-2 text-sm text-grau">{a.nummer}</span>}
                      </Td>
                      <Td className="text-grau">{a.lieferanten?.name ?? '–'}</Td>
                      <Td className="text-grau">{a.bestand?.lagerort ?? '–'}</Td>
                      <Td zahl className="text-grau">
                        {a.bestand && a.bestand.mindestmenge > 0 ? menge(a.bestand.mindestmenge) : '–'}
                      </Td>
                      <Td rechts>
                        <Bestand artikel={a} />
                      </Td>
                      <Td rechts>
                        {abo.schreibbar && (
                          <Knopf variante="sekundaer" groesse="klein" onClick={() => setOffen(a)}>
                            Zählen
                          </Knopf>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {sichtbar.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold">{a.kurztext}</p>
                    <p className="text-sm text-grau">{[a.lieferanten?.name, a.bestand?.lagerort].filter(Boolean).join(' · ') || 'Kein Lieferant'}</p>
                    <div className="mt-1">
                      <Bestand artikel={a} />
                    </div>
                  </div>
                  {abo.schreibbar && (
                    <Knopf variante="sekundaer" groesse="klein" onClick={() => setOffen(a)}>
                      Zählen
                    </Knopf>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      {offen && <BestandDialog artikel={offen} onZu={() => setOffen(null)} />}
    </>
  )
}

function Bestand({ artikel }: { artikel: LagerArtikel & { lage: ReturnType<typeof lagerLage> | null } }) {
  if (!artikel.bestand) return <span className="text-grau-hell">nicht gezählt</span>
  return (
    <span className="inline-flex items-center gap-2">
      <span className="zahl font-semibold">
        {menge(artikel.bestand.menge)} {artikel.einheit}
      </span>
      {artikel.lage === 'leer' && <Badge variante="fehler">leer</Badge>}
      {artikel.lage === 'knapp' && <Badge variante="hinweis">knapp</Badge>}
    </span>
  )
}
