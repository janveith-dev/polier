import { CopyPlus, Plus, X } from 'lucide-react'
import { Auswahl, Eingabe, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { menge as mengeText } from '#/lib/geld'
import { FORMEL_HILFE } from './formel'
import { ZEILEN_QUELLEN, type ZeilenQuelle } from './zeilen'
import type { RaumZeile } from './abfragen'

export type ZeilenFelder = Pick<RaumZeile, 'kurztext' | 'einheit' | 'quelle' | 'anzahl' | 'formel'>

interface RaumZeilenProps {
  zeilen: RaumZeile[]
  /** Menge je Zeile, in derselben Reihenfolge */
  mengen: { menge: number; fehler?: string }[]
  /** Bezeichnung und Einheit, wie sie heute im Katalog stehen */
  anzeige: (zeile: RaumZeile) => { kurztext: string; einheit: string }
  gesperrt: boolean
  /** Raum davor, dessen Leistungen sich übernehmen lassen */
  vorlage?: string
  onNeu: () => void
  onUebernehmen: () => void
  onAendern: (id: string, werte: Partial<ZeilenFelder>) => void
  onVerlassen: (id: string) => void
  onLoeschen: (id: string) => void
}

/** Die Leistungen eines Raums: Was wird gemacht, und woher kommt die Menge. */
export function RaumZeilen({ zeilen, mengen, anzeige, gesperrt, vorlage, onNeu, onUebernehmen, onAendern, onVerlassen, onLoeschen }: RaumZeilenProps) {
  const verlassen = (id: string) => (e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) onVerlassen(id)
  }

  return (
    <div className="border-t border-linie px-4 py-3">
      <div className="eyebrow mb-2">Leistungen</div>
      {zeilen.length > 0 && (
        <ul className="mb-3 flex flex-col divide-y divide-linie">
          {zeilen.map((z, i) => {
            const text = anzeige(z)
            const m = mengen[i] ?? { menge: 0 }
            const frei = z.katalog_id === null
            return (
              <li key={z.id} onBlur={verlassen(z.id)} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-start gap-2">
                  {frei && !gesperrt ? (
                    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_4.5rem] gap-2">
                      <Eingabe value={z.kurztext} maxLength={200} onChange={(e) => onAendern(z.id, { kurztext: e.target.value })} className="h-9 font-semibold" aria-label="Bezeichnung der Leistung" />
                      <Eingabe value={z.einheit} maxLength={20} onChange={(e) => onAendern(z.id, { einheit: e.target.value })} className="h-9 px-2" aria-label="Einheit" />
                    </div>
                  ) : (
                    <p className="min-w-0 flex-1 py-1.5 font-semibold leading-snug">{text.kurztext}</p>
                  )}
                  {!gesperrt && (
                    <Knopf variante="still" groesse="klein" className="w-8 shrink-0 px-0" onClick={() => onLoeschen(z.id)} aria-label={`Leistung ${text.kurztext} entfernen`}>
                      <X className="h-4 w-4" />
                    </Knopf>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Auswahl
                    value={z.quelle}
                    disabled={gesperrt}
                    onChange={(e) => onAendern(z.id, { quelle: e.target.value as ZeilenQuelle })}
                    className="h-9 w-auto min-w-0 max-w-full px-2 text-sm"
                    aria-label={`Menge für ${text.kurztext} aus`}
                  >
                    {(Object.keys(ZEILEN_QUELLEN) as ZeilenQuelle[]).map((q) => (
                      <option key={q} value={q}>
                        {ZEILEN_QUELLEN[q]}
                      </option>
                    ))}
                  </Auswahl>
                  {z.quelle === 'anzahl' && (
                    <MengeEingabe wert={z.anzahl} disabled={gesperrt} onWert={(w) => onAendern(z.id, { anzahl: Math.min(999999, Math.max(0, w ?? 0)) })} className="h-9 w-24 px-2 text-sm" aria-label={`Menge für ${text.kurztext}`} />
                  )}
                  {z.quelle === 'formel' && (
                    <Eingabe
                      value={z.formel ?? ''}
                      disabled={gesperrt}
                      maxLength={200}
                      onChange={(e) => onAendern(z.id, { formel: e.target.value })}
                      placeholder="z. B. (L + B) * 2 * 0,3"
                      className="zahl h-9 min-w-[9rem] flex-1 px-2 text-sm"
                      aria-label={`Formel für ${text.kurztext}`}
                      aria-invalid={m.fehler ? true : undefined}
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  )}
                  <span className="zahl ml-auto whitespace-nowrap font-medium">
                    {z.quelle !== 'anzahl' && '= '}
                    {mengeText(m.menge)} {text.einheit}
                  </span>
                </div>
                {z.quelle === 'formel' && (m.fehler ? <p className="mt-1 text-sm text-fehler">{m.fehler}</p> : <p className="mt-1 text-sm text-grau">Rechnet mit {FORMEL_HILFE}.</p>)}
              </li>
            )
          })}
        </ul>
      )}
      {gesperrt ? (
        zeilen.length === 0 && <p className="text-sm text-grau">Keine Leistungen eingetragen.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Knopf variante="sekundaer" groesse="klein" onClick={onNeu}>
            <Plus className="h-4 w-4" />
            Leistung
          </Knopf>
          {zeilen.length === 0 && vorlage !== undefined && (
            <Knopf variante="still" groesse="klein" onClick={onUebernehmen}>
              <CopyPlus className="h-4 w-4" />
              Wie {vorlage}
            </Knopf>
          )}
        </div>
      )}
    </div>
  )
}
