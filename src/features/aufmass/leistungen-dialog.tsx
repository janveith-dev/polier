import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { cn } from '#/lib/cn'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Meldung } from '#/components/ui/bausteine'
import { katalogNamenAbfrage } from '#/features/material/abfragen'
import { quelleVorschlagen } from './blitz'
import { ZEILEN_QUELLEN, zeilenQuelle, type ZeilenQuelle } from './zeilen'

export interface NeueZeile {
  katalog_id: string | null
  kurztext: string
  einheit: string
  quelle: ZeilenQuelle
}

interface LeistungenDialogProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  raum: string
  /** Darf den Katalog pflegen: bekommt bei leerem Katalog den Weg dorthin gezeigt. */
  buero: boolean
  onWaehlen: (zeilen: NeueZeile[]) => Promise<void>
}

/** Leistungen für einen Raum wählen. Die Liste kommt ohne Preise, damit sie auch der Monteur vor Ort nutzen kann. */
export function LeistungenDialog({ offen, onOffen, raum, buero, onWaehlen }: LeistungenDialogProps) {
  const { data: katalog = [], isPending } = useQuery({ ...katalogNamenAbfrage, enabled: offen })
  const [suche, setSuche] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  const [frei, setFrei] = useState<{ kurztext: string; einheit: string } | null>(null)
  const [laedt, setLaedt] = useState(false)

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return begriff ? katalog.filter((k) => [k.kurztext, k.nummer].some((w) => w?.toLowerCase().includes(begriff))) : katalog
  }, [katalog, suche])

  const freieZeile = frei && frei.kurztext.trim() !== '' && frei.einheit.trim() !== '' ? frei : null
  const anzahl = gewaehlt.size + (freieZeile ? 1 : 0)

  async function hinzufuegen() {
    const zeilen: NeueZeile[] = katalog.filter((k) => gewaehlt.has(k.id)).map((k) => ({ katalog_id: k.id, kurztext: k.kurztext, einheit: k.einheit, quelle: zeilenQuelle(quelleVorschlagen(k)) }))
    if (freieZeile) {
      const einheit = freieZeile.einheit.trim()
      zeilen.push({ katalog_id: null, kurztext: freieZeile.kurztext.trim(), einheit, quelle: zeilenQuelle(quelleVorschlagen({ kurztext: freieZeile.kurztext, einheit })) })
    }
    setLaedt(true)
    try {
      await onWaehlen(zeilen)
      onOffen(false)
    } finally {
      setLaedt(false)
    }
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={`Leistungen für ${raum}`} beschreibung="Wähl, was in diesem Raum gemacht wird. Woher die Menge kommt, stellst du danach je Zeile ein.">
      {katalog.length > 0 && (
        <>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Leistung suchen" className="pl-9" aria-label="Katalog durchsuchen" />
          </div>
          <ul className="-mx-2 max-h-[38vh] divide-y divide-linie overflow-y-auto">
            {gefiltert.map((k) => {
              const an = gewaehlt.has(k.id)
              return (
                <li key={k.id} className={cn('rounded-lg px-2', an && 'bg-signal-tint/50')}>
                  <label className="flex cursor-pointer items-start gap-3 py-2.5">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-signal"
                      checked={an}
                      onChange={(e) =>
                        setGewaehlt((alt) => {
                          const neu = new Set(alt)
                          if (e.target.checked) neu.add(k.id)
                          else neu.delete(k.id)
                          return neu
                        })
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold leading-snug">{k.kurztext}</span>
                      <span className="block text-sm text-grau">
                        je {k.einheit} · Menge aus {ZEILEN_QUELLEN[zeilenQuelle(quelleVorschlagen(k))]}
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
            {gefiltert.length === 0 && <li className="px-2 py-4 text-grau">Nichts gefunden für „{suche.trim()}“.</li>}
          </ul>
        </>
      )}
      {!isPending && katalog.length === 0 && (
        <Meldung variante="hinweis">
          Im Katalog steht noch nichts.{' '}
          {buero ? (
            <>
              <Link to="/katalog" className="font-semibold underline">
                Leistungen anlegen
              </Link>{' '}
              oder unten eine freie Zeile eintragen.
            </>
          ) : (
            'Trag unten eine freie Zeile ein. Den Preis ergänzt das Büro im Angebot.'
          )}
        </Meldung>
      )}

      <div className="mt-4 border-t border-linie pt-4">
        {frei ? (
          <div>
            <div className="eyebrow mb-1">Freie Zeile</div>
            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
              <Eingabe value={frei.kurztext} maxLength={200} autoFocus onChange={(e) => setFrei({ ...frei, kurztext: e.target.value })} placeholder="Was wird gemacht?" aria-label="Bezeichnung der freien Zeile" />
              <Eingabe value={frei.einheit} maxLength={20} onChange={(e) => setFrei({ ...frei, einheit: e.target.value })} placeholder="Einheit" aria-label="Einheit der freien Zeile" />
            </div>
            <p className="mt-1 text-sm text-grau">Steht ohne Preis im Angebot, bis ihn jemand einträgt.</p>
          </div>
        ) : (
          <Knopf variante="still" groesse="klein" onClick={() => setFrei({ kurztext: '', einheit: 'm²' })}>
            <Plus className="h-4 w-4" />
            Freie Zeile, die nicht im Katalog steht
          </Knopf>
        )}
      </div>

      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
          Abbrechen
        </Knopf>
        <Knopf laedt={laedt} disabled={anzahl === 0} onClick={() => void hinzufuegen()}>
          {anzahl > 1 ? `${anzahl} Leistungen hinzufügen` : 'Hinzufügen'}
        </Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
