import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, BookOpen, Copy, Heading, MoreHorizontal, Plus, Search, Text, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { belegSummen, euro } from '#/lib/geld'
import { EINHEITEN, LEISTUNGSARTEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { Menue, MenuePunkt, MenueTrenner } from '#/components/ui/bausteine'
import { Auswahl, BetragEingabe, Eingabe, MengeEingabe, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog } from '#/components/ui/dialog'
import { katalogAbfrage, type KatalogPosition } from '#/features/katalog/abfragen'
import { nummerieren, positionSumme, type BelegPosition, type PositionAenderung, type PositionenApi } from './typen'

export interface EditorHandle {
  /** Wartet, bis alle offenen Änderungen in der Datenbank sind. */
  sichern: () => Promise<void>
}

interface EditorProps {
  positionen: BelegPosition[]
  api: PositionenApi
  gesperrt?: boolean
  /** Angebote kennen Bedarfspositionen, Rechnungen nicht. */
  mitOptional?: boolean
  standardUst: number
  /** Nach jedem Speichern, damit der Beleg seine Summen neu lädt. */
  onGespeichert: () => void
}

const UST_SAETZE = [19, 7, 0]

/**
 * Nur die Felder, die der Editor schreiben darf. Die Zeilen aus der Datenbank
 * tragen mehr (betrieb_id, die berechnete Spalte gesamt_cents), und die
 * würde die API beim Zurückschreiben ablehnen.
 */
function schreibbar(z: BelegPosition, mitOptional: boolean | undefined): PositionAenderung {
  return {
    sortierung: z.sortierung,
    art: z.art,
    kurztext: z.kurztext,
    langtext: z.langtext,
    menge: z.menge,
    einheit: z.einheit,
    einzelpreis_cents: z.einzelpreis_cents,
    rabatt_prozent: z.rabatt_prozent,
    ust_satz: z.ust_satz,
    leistungsart: z.leistungsart,
    katalog_id: z.katalog_id,
    ...(mitOptional ? { optional: Boolean(z.optional) } : {}),
  }
}

/**
 * Positionseditor für Angebote und Rechnungen. Jede Zeile speichert sich
 * selbst, sobald der Fokus sie verlässt. Die Summen rechnet der Editor sofort
 * aus dem lokalen Stand, die Datenbank zieht über ihren Trigger nach.
 */
export const PositionenEditor = forwardRef<EditorHandle, EditorProps>(function PositionenEditor(
  { positionen, api, gesperrt, mitOptional, standardUst, onGespeichert },
  ref,
) {
  const [zeilen, setZeilen] = useState<BelegPosition[]>(positionen)
  const [katalogOffen, setKatalogOffen] = useState(false)
  const geaendert = useRef(new Set<string>())
  const schlange = useRef<Promise<unknown>>(Promise.resolve())
  const stand = useRef(zeilen)
  stand.current = zeilen

  // Server-Stand übernehmen, solange nichts Ungespeichertes offen ist.
  useEffect(() => {
    if (geaendert.current.size === 0) setZeilen(positionen)
  }, [positionen])

  const einreihen = useCallback(
    (aufgabe: () => Promise<unknown>) => {
      schlange.current = schlange.current
        .then(aufgabe)
        .then(onGespeichert)
        .catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'Speichern fehlgeschlagen'))
      return schlange.current
    },
    [onGespeichert],
  )

  const speichern = useCallback(
    (id: string) => {
      if (!geaendert.current.has(id)) return
      geaendert.current.delete(id)
      const z = stand.current.find((x) => x.id === id)
      if (!z) return
      const werte = schreibbar(z, mitOptional)
      void einreihen(() => api.aendern(id, werte))
    },
    [api, einreihen, mitOptional],
  )

  const sichern = useCallback(async () => {
    for (const id of [...geaendert.current]) speichern(id)
    await schlange.current
  }, [speichern])

  useImperativeHandle(ref, () => ({ sichern }), [sichern])
  useEffect(() => () => void sichern(), [sichern])

  const aendern = (id: string, werte: PositionAenderung) => {
    geaendert.current.add(id)
    setZeilen((alt) => alt.map((z) => (z.id === id ? { ...z, ...werte } : z)))
  }

  const naechsteSortierung = () => (zeilen.length ? Math.max(...zeilen.map((z) => z.sortierung)) + 1 : 1)

  async function hinzufuegen(werte: PositionAenderung) {
    await sichern()
    await einreihen(async () => {
      const neu = await api.anlegen({ ust_satz: standardUst, ...werte, sortierung: naechsteSortierung() })
      setZeilen((alt) => [...alt, neu])
    })
  }

  async function entfernen(id: string) {
    geaendert.current.delete(id)
    setZeilen((alt) => alt.filter((z) => z.id !== id))
    await einreihen(() => api.loeschen(id))
  }

  async function verschieben(index: number, richtung: -1 | 1) {
    const ziel = index + richtung
    if (ziel < 0 || ziel >= zeilen.length) return
    await sichern()
    const a = zeilen[index]
    const b = zeilen[ziel]
    const neu = [...zeilen]
    neu[index] = { ...b, sortierung: a.sortierung }
    neu[ziel] = { ...a, sortierung: b.sortierung }
    setZeilen(neu)
    await einreihen(() => Promise.all([api.aendern(a.id, { sortierung: b.sortierung }), api.aendern(b.id, { sortierung: a.sortierung })]))
  }

  async function duplizieren(z: BelegPosition) {
    await hinzufuegen(schreibbar(z, mitOptional))
  }

  const summen = useMemo(() => belegSummen(zeilen), [zeilen])
  const nummeriert = useMemo(() => nummerieren(zeilen), [zeilen])

  return (
    <div>
      {zeilen.length === 0 ? (
        <p className="px-5 py-8 text-center text-grau">Noch keine Positionen. Füge die erste Leistung hinzu oder hol sie aus dem Katalog.</p>
      ) : (
        <div className="divide-y divide-linie">
          {nummeriert.map(({ zeile: z, nummer }, index) => (
            <Zeile
              key={z.id}
              z={z}
              nummer={nummer}
              gesperrt={gesperrt}
              mitOptional={mitOptional}
              erste={index === 0}
              letzte={index === zeilen.length - 1}
              onAendern={(werte) => aendern(z.id, werte)}
              onVerlassen={() => speichern(z.id)}
              onLoeschen={() => void entfernen(z.id)}
              onHoch={() => void verschieben(index, -1)}
              onRunter={() => void verschieben(index, 1)}
              onDuplizieren={() => void duplizieren(z)}
            />
          ))}
        </div>
      )}

      {!gesperrt && (
        <div className="flex flex-wrap gap-2 border-t border-linie p-4">
          <Knopf variante="sekundaer" onClick={() => void hinzufuegen({ art: 'position', kurztext: '', menge: 1, einheit: 'Stk', einzelpreis_cents: 0 })}>
            <Plus className="h-4 w-4" />
            Position
          </Knopf>
          <Knopf variante="sekundaer" onClick={() => setKatalogOffen(true)}>
            <BookOpen className="h-4 w-4" />
            Aus Katalog
          </Knopf>
          <Knopf variante="still" onClick={() => void hinzufuegen({ art: 'titel', kurztext: '' })}>
            <Heading className="h-4 w-4" />
            Titel
          </Knopf>
          <Knopf variante="still" onClick={() => void hinzufuegen({ art: 'text', kurztext: '' })}>
            <Text className="h-4 w-4" />
            Textzeile
          </Knopf>
        </div>
      )}

      <div className="flex justify-end border-t border-linie p-5">
        <dl className="grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
          <dt className="text-grau">Netto</dt>
          <dd className="zahl text-right">{euro(summen.netto)}</dd>
          {summen.jeSatz.map((s) => (
            <div key={s.satz} className="contents">
              <dt className="text-grau">USt {s.satz} %</dt>
              <dd className="zahl text-right">{euro(s.ust)}</dd>
            </div>
          ))}
          <dt className="border-t border-linie-stark pt-2 font-semibold">Gesamt</dt>
          <dd className="zahl border-t border-linie-stark pt-2 text-right text-lg font-medium">{euro(summen.brutto)}</dd>
        </dl>
      </div>

      <KatalogDialog
        offen={katalogOffen}
        onOffen={setKatalogOffen}
        onGewaehlt={(k) =>
          void hinzufuegen({
            art: 'position',
            kurztext: k.kurztext,
            langtext: k.langtext,
            menge: 1,
            einheit: k.einheit,
            einzelpreis_cents: k.preis_cents,
            leistungsart: k.leistungsart,
            katalog_id: k.id,
            // Der Standardsatz gewinnt, wenn der Betrieb keine Umsatzsteuer ausweist.
            ust_satz: standardUst === 0 ? 0 : k.ust_satz,
          })
        }
      />
    </div>
  )
})

interface ZeileProps {
  z: BelegPosition
  nummer: string
  gesperrt?: boolean
  mitOptional?: boolean
  erste: boolean
  letzte: boolean
  onAendern: (werte: PositionAenderung) => void
  onVerlassen: () => void
  onLoeschen: () => void
  onHoch: () => void
  onRunter: () => void
  onDuplizieren: () => void
}

function Zeile({ z, nummer, gesperrt, mitOptional, erste, letzte, onAendern, onVerlassen, onLoeschen, onHoch, onRunter, onDuplizieren }: ZeileProps) {
  const [langtextOffen, setLangtextOffen] = useState(Boolean(z.langtext))
  const verlassen = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) onVerlassen()
  }

  const menue = !gesperrt && (
    <Menue
      ausloeser={
        <Knopf variante="still" groesse="klein" className="w-8 px-0" aria-label="Zeile bearbeiten">
          <MoreHorizontal className="h-4 w-4" />
        </Knopf>
      }
    >
      <MenuePunkt icon={ArrowUp} disabled={erste} onSelect={onHoch}>
        Nach oben
      </MenuePunkt>
      <MenuePunkt icon={ArrowDown} disabled={letzte} onSelect={onRunter}>
        Nach unten
      </MenuePunkt>
      <MenuePunkt icon={Copy} onSelect={onDuplizieren}>
        Duplizieren
      </MenuePunkt>
      {z.art === 'position' && !langtextOffen && (
        <MenuePunkt icon={Text} onSelect={() => setLangtextOffen(true)}>
          Beschreibung ergänzen
        </MenuePunkt>
      )}
      <MenueTrenner />
      <MenuePunkt icon={Trash2} gefahr onSelect={onLoeschen}>
        Löschen
      </MenuePunkt>
    </Menue>
  )

  if (z.art !== 'position') {
    return (
      <div onBlur={verlassen} className={cn('flex items-center gap-2 px-4 py-2', z.art === 'titel' && 'bg-beton/70')}>
        <span className="zahl w-10 shrink-0 text-sm text-grau">{nummer}</span>
        <Eingabe
          value={z.kurztext}
          disabled={gesperrt}
          onChange={(e) => onAendern({ kurztext: e.target.value })}
          placeholder={z.art === 'titel' ? 'Titel, z. B. Malerarbeiten Wohnzimmer' : 'Freier Text zwischen den Positionen'}
          className={cn(z.art === 'titel' && 'font-semibold')}
          aria-label={z.art === 'titel' ? 'Titel' : 'Textzeile'}
        />
        {menue}
      </div>
    )
  }

  return (
    <div onBlur={verlassen} className={cn('@container flex items-start gap-2 px-4 py-3', z.optional && 'bg-hinweis-tint/40')}>
      <span className="zahl flex h-10 w-9 shrink-0 items-center text-sm text-grau">{nummer}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Eingabe value={z.kurztext} disabled={gesperrt} onChange={(e) => onAendern({ kurztext: e.target.value })} placeholder="Was wird gemacht?" aria-label="Leistung" />
        {langtextOffen && (
          <Textfeld
            rows={2}
            value={z.langtext ?? ''}
            disabled={gesperrt}
            onChange={(e) => onAendern({ langtext: e.target.value || null })}
            placeholder="Beschreibung, Material, Ausführung"
            className="text-sm"
            aria-label="Beschreibung"
          />
        )}
        <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.4fr)]">
          <Zelle label="Menge">
            <MengeEingabe wert={z.menge} disabled={gesperrt} onWert={(w) => onAendern({ menge: w ?? 0 })} aria-label="Menge" />
          </Zelle>
          <Zelle label="Einheit">
            <Auswahl value={z.einheit} disabled={gesperrt} onChange={(e) => onAendern({ einheit: e.target.value })} className="px-2" aria-label="Einheit">
              {(EINHEITEN as readonly string[]).includes(z.einheit) ? null : <option value={z.einheit}>{z.einheit}</option>}
              {EINHEITEN.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </Auswahl>
          </Zelle>
          <Zelle label="Einzelpreis">
            <BetragEingabe wert={z.einzelpreis_cents} disabled={gesperrt} onWert={(w) => onAendern({ einzelpreis_cents: w ?? 0 })} aria-label="Einzelpreis netto" />
          </Zelle>
          <Zelle label="Rabatt %">
            <MengeEingabe
              wert={z.rabatt_prozent || null}
              disabled={gesperrt}
              placeholder="0"
              onWert={(w) => onAendern({ rabatt_prozent: Math.min(100, Math.max(0, w ?? 0)) })}
              aria-label="Rabatt in Prozent"
            />
          </Zelle>
          <Zelle label="USt">
            <Auswahl value={String(z.ust_satz)} disabled={gesperrt} onChange={(e) => onAendern({ ust_satz: Number(e.target.value) })} className="px-2" aria-label="Umsatzsteuer">
              {UST_SAETZE.map((s) => (
                <option key={s} value={s}>
                  {s} %
                </option>
              ))}
            </Auswahl>
          </Zelle>
          <Zelle label="Gesamt">
            <span className={cn('zahl flex h-10 items-center justify-end font-medium', z.optional && 'text-grau line-through decoration-grau-hell')}>{euro(positionSumme(z))}</span>
          </Zelle>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-grau">
          <label className="inline-flex items-center gap-1.5">
            Art
            <select
              value={z.leistungsart}
              disabled={gesperrt}
              onChange={(e) => onAendern({ leistungsart: e.target.value as Enums['leistungsart'] })}
              className="rounded border border-linie bg-white px-1 py-0.5 text-graphit"
              aria-label="Art der Leistung"
            >
              {Object.entries(LEISTUNGSARTEN).map(([wert, label]) => (
                <option key={wert} value={wert}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {mitOptional && (
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" className="h-3.5 w-3.5 accent-signal" checked={Boolean(z.optional)} disabled={gesperrt} onChange={(e) => onAendern({ optional: e.target.checked })} />
              Bedarfsposition (zählt nicht zur Summe)
            </label>
          )}
        </div>
      </div>
      {menue}
    </div>
  )
}

function Zelle({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="eyebrow mb-0.5 block">{label}</span>
      {children}
    </div>
  )
}

function KatalogDialog({ offen, onOffen, onGewaehlt }: { offen: boolean; onOffen: (o: boolean) => void; onGewaehlt: (k: KatalogPosition) => void }) {
  const { data: katalog = [], isPending } = useQuery({ ...katalogAbfrage(), enabled: offen })
  const [suche, setSuche] = useState('')
  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return begriff ? katalog.filter((k) => [k.kurztext, k.nummer, k.kategorie, k.langtext].some((w) => w?.toLowerCase().includes(begriff))) : katalog
  }, [katalog, suche])

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Aus dem Katalog" beschreibung="Ein Klick übernimmt die Leistung als Position." breite="breit">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
        <Eingabe autoFocus value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Leistung suchen" className="pl-9" aria-label="Katalog durchsuchen" />
      </div>
      {isPending ? (
        <p className="py-6 text-center text-grau">Lädt …</p>
      ) : gefiltert.length === 0 ? (
        <p className="py-6 text-center text-grau">
          {katalog.length === 0 ? 'Dein Katalog ist noch leer. Unter „Leistungen“ legst du ihn an.' : 'Nichts gefunden.'}
        </p>
      ) : (
        <ul className="-mx-2 max-h-[50vh] divide-y divide-linie overflow-y-auto">
          {gefiltert.map((k) => (
            <li key={k.id}>
              <button
                onClick={() => {
                  onGewaehlt(k)
                  toast.success(`„${k.kurztext}“ übernommen`)
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-beton"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{k.kurztext}</span>
                  <span className="block truncate text-sm text-grau">{[k.kategorie, LEISTUNGSARTEN[k.leistungsart]].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="zahl shrink-0 text-right">
                  {euro(k.preis_cents)}
                  <span className="block text-xs text-grau">je {k.einheit}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
