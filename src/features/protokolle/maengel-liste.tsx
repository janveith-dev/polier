import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Check, CircleCheck, Plus, Trash2 } from 'lucide-react'
import { Badge, Karte, KartenKopf } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'
import { datum, isoDatum, relativ } from '#/lib/format'
import { offeneMaengel, type ProtokollMangel } from './typen'

interface MaengelListeProps {
  maengel: ProtokollMangel[]
  onAendern: (maengel: ProtokollMangel[]) => void
  /** false im Lesemodus des Betriebs: nur ansehen */
  schreibbar: boolean
  /** Nach dem Abschluss: abhaken und ergänzen, aber nichts mehr streichen. */
  abgeschlossen: boolean
  /** Auftrag des Protokolls, wenn es einen gibt */
  auftragId: string | null
  /** Legt den Mangel in der Mängelliste des Auftrags an. */
  onAmAuftragAnlegen: (mangel: ProtokollMangel) => Promise<void>
  /** Meldet, ob im Eingabefeld ein Mangel steht, der noch nicht hinzugefügt ist. */
  onEntwurf?: (angefangen: boolean) => void
}

export function MaengelListe({ maengel, onAendern, schreibbar, abgeschlossen, auftragId, onAmAuftragAnlegen, onEntwurf }: MaengelListeProps) {
  const [beschreibung, setBeschreibung] = useState('')
  const [frist, setFrist] = useState('')
  const [weg, setWeg] = useState<ProtokollMangel | null>(null)
  const [legtAn, setLegtAn] = useState<string | null>(null)
  const heute = isoDatum()
  const offen = offeneMaengel(maengel)

  function hinzufuegen() {
    const text = beschreibung.trim()
    if (!text) return
    onAendern([...maengel, { id: crypto.randomUUID(), beschreibung: text, ...(frist ? { frist } : {}), behoben: false }])
    setBeschreibung('')
    setFrist('')
    onEntwurf?.(false)
  }

  async function amAuftragAnlegen(mangel: ProtokollMangel) {
    setLegtAn(mangel.id)
    try {
      await onAmAuftragAnlegen(mangel)
    } finally {
      setLegtAn(null)
    }
  }

  return (
    <Karte>
      <KartenKopf titel={offen > 0 ? `Mängel · ${offen} offen` : 'Mängel'} className="px-4 sm:px-5" />
      {maengel.length === 0 ? (
        <p className="px-4 py-5 text-grau sm:px-5">Kein Mangel notiert.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {maengel.map((m) => {
            const ueberfaellig = !m.behoben && m.frist !== undefined && m.frist < heute
            return (
              <li key={m.id} className={cn('flex gap-3 px-4 py-3 sm:px-5', ueberfaellig && 'bg-fehler-tint/50')}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={m.behoben}
                  aria-label={`${m.beschreibung}: ${m.behoben ? 'wieder öffnen' : 'als behoben abhaken'}`}
                  disabled={!schreibbar}
                  onClick={() => onAendern(maengel.map((x) => (x.id === m.id ? { ...x, behoben: !x.behoben } : x)))}
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 transition-colors disabled:cursor-not-allowed',
                    m.behoben ? 'border-erfolg bg-erfolg text-white' : 'border-linie-stark bg-white hover:border-erfolg',
                  )}
                >
                  {m.behoben && <Check className="h-6 w-6" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={cn('whitespace-pre-wrap break-words', m.behoben ? 'text-grau line-through' : 'font-semibold')}>{m.beschreibung}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                    {m.behoben ? (
                      <span>Behoben</span>
                    ) : m.frist ? (
                      <>
                        <span>Frist {datum(m.frist)}</span>
                        {ueberfaellig ? <Badge variante="fehler">überfällig {relativ(m.frist)}</Badge> : <span>({relativ(m.frist)})</span>}
                      </>
                    ) : (
                      <span>Ohne Frist</span>
                    )}
                  </p>
                  {auftragId &&
                    (m.mangel_id ? (
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-grau">
                        <CircleCheck className="h-4 w-4 shrink-0 text-erfolg" strokeWidth={1.7} />
                        <span>
                          Am Auftrag angelegt.{' '}
                          <Link to="/auftraege/$auftragId" params={{ auftragId }} className="font-semibold text-stahl hover:underline">
                            Zum Auftrag
                          </Link>
                        </span>
                      </p>
                    ) : (
                      !m.behoben &&
                      schreibbar && (
                        <Knopf variante="sekundaer" groesse="klein" className="mt-2 h-9" laedt={legtAn === m.id} disabled={legtAn !== null} onClick={() => void amAuftragAnlegen(m)}>
                          Als Mangel am Auftrag anlegen
                        </Knopf>
                      )
                    ))}
                </div>
                {schreibbar && !abgeschlossen && (
                  <Knopf variante="still" groesse="icon" className="-mr-2 shrink-0" onClick={() => setWeg(m)} aria-label={`${m.beschreibung} löschen`}>
                    <Trash2 className="h-4 w-4" />
                  </Knopf>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {schreibbar && (
        <form
          className="grid grid-cols-1 gap-3 border-t border-linie p-4 sm:grid-cols-[minmax(0,1fr)_11rem] sm:px-5"
          onSubmit={(e) => {
            e.preventDefault()
            hinzufuegen()
          }}
        >
          <Feld label={abgeschlossen ? 'Mangel nachtragen' : 'Neuer Mangel'} className="sm:row-span-2">
            {(id) => (
              <Textfeld
                id={id}
                rows={2}
                className="text-base"
                value={beschreibung}
                onChange={(e) => {
                  setBeschreibung(e.target.value)
                  onEntwurf?.(e.target.value.trim() !== '')
                }}
                placeholder="Was ist nicht in Ordnung, und wo?"
              />
            )}
          </Feld>
          <Feld label="Zu beheben bis">{(id) => <Eingabe id={id} type="date" className="h-12 text-base" value={frist} onChange={(e) => setFrist(e.target.value)} />}</Feld>
          <Knopf type="submit" variante="sekundaer" className="h-12 self-end" disabled={!beschreibung.trim()}>
            <Plus className="h-4 w-4" />
            Mangel hinzufügen
          </Knopf>
        </form>
      )}

      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Mangel löschen?"
        text={
          weg?.mangel_id
            ? `„${weg.beschreibung}“ verschwindet aus dem Protokoll. In der Mängelliste des Auftrags bleibt der Mangel stehen.`
            : `„${weg?.beschreibung}“ verschwindet aus dem Protokoll. Ist er erledigt, hak ihn lieber ab: Dann bleibt der Nachweis.`
        }
        aktion="Löschen"
        gefahr
        onBestaetigt={() => {
          if (weg) onAendern(maengel.filter((x) => x.id !== weg.id))
          setWeg(null)
        }}
      />
    </Karte>
  )
}
