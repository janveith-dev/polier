import { useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { MapPin } from 'lucide-react'
import { Avatar, Badge, Reiter } from '#/components/ui/bausteine'
import { Auswahl } from '#/components/ui/eingabe'
import { cn } from '#/lib/cn'
import { initialen, relativ } from '#/lib/format'
import { euro } from '#/lib/geld'
import { ANFRAGE_QUELLEN, ANFRAGE_SPALTEN, ANFRAGE_STATUS } from '#/lib/status'
import {
  BRETT_TAGE,
  kontaktName,
  rangZwischen,
  useAnfrageVerschieben,
  verschiebungVorwegnehmen,
  type AnfrageStatus,
  type AnfrageZeile,
  type VerlustGrund,
} from './abfragen'
import { chance, eigeneChance, pipelineSumme } from './chance'
import { VerlustDialog } from './verlust-dialog'

type Spalten = Record<AnfrageStatus, AnfrageZeile[]>

function gruppieren(liste: readonly AnfrageZeile[]): Spalten {
  const spalten: Spalten = { anfrage: [], besichtigung: [], angebot: [], gewonnen: [], verloren: [] }
  for (const a of [...liste].sort((x, y) => x.rang - y.rang)) spalten[a.status].push(a)
  return spalten
}

function spalteVon(spalten: Spalten, id: string): AnfrageStatus | null {
  if ((ANFRAGE_SPALTEN as string[]).includes(id)) return id as AnfrageStatus
  return ANFRAGE_SPALTEN.find((s) => spalten[s].some((a) => a.id === id)) ?? null
}

const istOffen = (status: AnfrageStatus) => status !== 'gewonnen' && status !== 'verloren'

/**
 * Summe einer Spalte. Darunter bei offenen Stufen der gewichtete Wert, bei
 * abgeschlossenen der Zeitraum. Immer zwei Zeilen, damit alle Spalten auf
 * einer Höhe beginnen.
 */
function SpaltenSumme({ status, anfragen, className }: { status: AnfrageStatus; anfragen: AnfrageZeile[]; className?: string }) {
  const s = pipelineSumme(anfragen)
  return (
    <div className={className}>
      <p className="zahl text-sm text-grau">{euro(s.wert)}</p>
      <p className="text-xs text-grau-hell">
        {istOffen(status) ? (
          <span title="Wert mal Wahrscheinlichkeit">
            gewichtet <span className="zahl">{euro(s.gewichtet)}</span>
          </span>
        ) : (
          `in ${BRETT_TAGE} Tagen`
        )}
      </p>
    </div>
  )
}

// --- Karte ------------------------------------------------------------------

function KartenInhalt({ anfrage }: { anfrage: AnfrageZeile }) {
  return (
    <>
      <Link
        to="/pipeline/$anfrageId"
        params={{ anfrageId: anfrage.id }}
        draggable={false}
        className="block break-words font-semibold leading-snug text-graphit hover:text-signal-hover"
      >
        {anfrage.titel}
      </Link>
      <p className="mt-0.5 truncate text-sm text-grau">{kontaktName(anfrage)}</p>
      {(anfrage.ort ?? anfrage.kunden?.ort) && (
        <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-grau">
          <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
          {anfrage.ort ?? anfrage.kunden?.ort}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="zahl text-sm">{anfrage.wert_cents ? euro(anfrage.wert_cents) : <span className="text-grau-hell">ohne Wert</span>}</span>
        {anfrage.mitarbeiter && (
          <Avatar
            kuerzel={initialen(anfrage.mitarbeiter.vorname, anfrage.mitarbeiter.nachname)}
            farbe={anfrage.mitarbeiter.farbe}
            className="h-6 w-6 text-[10px]"
          />
        )}
      </div>
      <p className="mt-1.5 flex items-baseline justify-between gap-2 text-xs text-grau-hell">
        <span className="truncate">
          {ANFRAGE_QUELLEN[anfrage.quelle]} · {relativ(anfrage.eingegangen_am)}
        </span>
        {istOffen(anfrage.status) && (
          <span
            className={cn('zahl shrink-0', eigeneChance(anfrage) && 'font-semibold text-graphit')}
            title={eigeneChance(anfrage) ? 'Wahrscheinlichkeit: eigene Einschätzung' : 'Wahrscheinlichkeit: Richtwert der Stufe'}
          >
            {chance(anfrage)} %
          </span>
        )}
      </p>
    </>
  )
}

const kartenKlassen = 'rounded-kachel border border-linie bg-white p-3 shadow-karte'

function ZiehKarte({ anfrage, ziehbar }: { anfrage: AnfrageZeile; ziehbar: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: anfrage.id, disabled: !ziehbar })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(kartenKlassen, ziehbar && 'cursor-grab touch-manipulation select-none active:cursor-grabbing', isDragging && 'opacity-40')}
      data-anfrage={anfrage.id}
      {...attributes}
      {...listeners}
    >
      <KartenInhalt anfrage={anfrage} />
    </div>
  )
}

function Spalte({ status, anfragen, ziehbar }: { status: AnfrageStatus; anfragen: AnfrageZeile[]; ziehbar: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  const anzeige = ANFRAGE_STATUS[status]
  const abgeschlossen = status === 'gewonnen' || status === 'verloren'
  return (
    <section className="flex min-w-0 flex-col" aria-label={anzeige.label} data-spalte={status}>
      <header className="mb-2 px-1">
        <div className="flex items-center justify-between gap-2">
          <Badge variante={anzeige.variante}>{anzeige.label}</Badge>
          <span className="zahl text-sm text-grau">{anfragen.length}</span>
        </div>
        <SpaltenSumme status={status} anfragen={anfragen} className="mt-1" />
      </header>
      <div
        ref={setNodeRef}
        className={cn('flex min-h-32 flex-1 flex-col gap-2 rounded-karte border border-dashed p-2 transition-colors', isOver ? 'border-signal bg-signal-tint/50' : 'border-linie-stark/70 bg-graphit/[0.025]')}
      >
        <SortableContext items={anfragen.map((a) => a.id)} strategy={verticalListSortingStrategy}>
          {anfragen.map((a) => (
            <ZiehKarte key={a.id} anfrage={a} ziehbar={ziehbar} />
          ))}
        </SortableContext>
        {anfragen.length === 0 && (
          <p className="px-2 py-4 text-center text-sm text-grau-hell">{abgeschlossen ? `Nichts in den letzten ${BRETT_TAGE} Tagen` : 'Leer'}</p>
        )}
      </div>
    </section>
  )
}

// --- Brett ------------------------------------------------------------------

interface OffenerVerlust {
  id: string
  rang: number
  titel: string
}

/**
 * Die Pipeline. Ab Tablet ein Brett mit fünf Spalten zum Ziehen, auf dem
 * Handy Reiter mit Liste und Statuswechsel über ein Auswahlfeld.
 */
export function Brett({ anfragen, schreibbar }: { anfragen: readonly AnfrageZeile[]; schreibbar: boolean }) {
  const queryClient = useQueryClient()
  const verschieben = useAnfrageVerschieben()
  const gruppiert = useMemo(() => gruppieren(anfragen), [anfragen])
  // Während des Ziehens gilt der lokale Stand, sonst der aus der Abfrage.
  const [lokal, setLokal] = useState<Spalten | null>(null)
  const [aktivId, setAktivId] = useState<string | null>(null)
  const [verlust, setVerlust] = useState<OffenerVerlust | null>(null)
  const [reiter, setReiter] = useState<AnfrageStatus>('anfrage')
  const start = useRef<{ status: AnfrageStatus; index: number } | null>(null)
  const spalten = lokal ?? gruppiert
  const aktiv = aktivId ? anfragen.find((a) => a.id === aktivId) : undefined

  const sensoren = useSensors(
    // Maus: erst ab ein paar Pixeln Bewegung zählt es als Ziehen, damit Klicks auf den Titel ankommen.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Finger: kurz halten zum Ziehen. Wischen scrollt weiter die Seite.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function ausfuehren(v: { id: string; status: AnfrageStatus; rang: number; verlust_grund?: VerlustGrund | null }) {
    verschiebungVorwegnehmen(queryClient, v)
    verschieben.mutate(v)
  }

  function onDragStart({ active }: DragStartEvent) {
    const id = String(active.id)
    const status = spalteVon(gruppiert, id)
    if (!status) return
    start.current = { status, index: gruppiert[status].findIndex((a) => a.id === id) }
    setAktivId(id)
    setLokal(gruppiert)
  }

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return
    const id = String(active.id)
    setLokal((alt) => {
      if (!alt) return alt
      const von = spalteVon(alt, id)
      const nach = spalteVon(alt, String(over.id))
      if (!von || !nach || von === nach) return alt
      const karte = alt[von].find((a) => a.id === id)
      if (!karte) return alt
      const ziel = alt[nach]
      const ueber = ziel.findIndex((a) => a.id === over.id)
      const index = ueber >= 0 ? ueber : ziel.length
      return {
        ...alt,
        [von]: alt[von].filter((a) => a.id !== id),
        [nach]: [...ziel.slice(0, index), { ...karte, status: nach }, ...ziel.slice(index)],
      }
    })
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    const id = String(active.id)
    const stand = lokal
    const anfang = start.current
    setAktivId(null)
    start.current = null
    if (!stand || !over || !anfang) {
      setLokal(null)
      return
    }
    const status = spalteVon(stand, id)
    if (!status) {
      setLokal(null)
      return
    }
    let liste = stand[status]
    const vonIndex = liste.findIndex((a) => a.id === id)
    const nachIndex = liste.findIndex((a) => a.id === over.id)
    if (nachIndex >= 0 && nachIndex !== vonIndex) liste = arrayMove(liste, vonIndex, nachIndex)
    const index = liste.findIndex((a) => a.id === id)
    if (status === anfang.status && index === anfang.index) {
      setLokal(null)
      return
    }
    const rang = rangZwischen(liste[index - 1]?.rang, liste[index + 1]?.rang)
    if (status === 'verloren' && anfang.status !== 'verloren') {
      // Karte bleibt sichtbar in „Verloren“ liegen, bis der Grund gewählt ist.
      setLokal({ ...stand, [status]: liste })
      setVerlust({ id, rang, titel: liste[index].titel })
      return
    }
    ausfuehren({ id, status, rang })
    setLokal(null)
  }

  function statusWaehlen(anfrage: AnfrageZeile, status: AnfrageStatus) {
    if (status === anfrage.status) return
    const rang = rangZwischen(gruppiert[status].at(-1)?.rang, undefined)
    if (status === 'verloren') {
      setVerlust({ id: anfrage.id, rang, titel: anfrage.titel })
      return
    }
    ausfuehren({ id: anfrage.id, status, rang })
  }

  return (
    <>
      {/* Brett ab Tablet */}
      <div className="hidden overflow-x-auto pb-2 md:block">
        <DndContext
          sensors={sensoren}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            setAktivId(null)
            setLokal(null)
            start.current = null
          }}
        >
          <div className="grid min-w-[980px] grid-cols-5 gap-3">
            {ANFRAGE_SPALTEN.map((status) => (
              <Spalte key={status} status={status} anfragen={spalten[status]} ziehbar={schreibbar} />
            ))}
          </div>
          <DragOverlay>
            {aktiv && (
              <div className={cn(kartenKlassen, 'rotate-1 cursor-grabbing shadow-karte-hover')}>
                <KartenInhalt anfrage={aktiv} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      </div>

      {/* Handy: Reiter mit Liste */}
      <div className="md:hidden">
        <Reiter
          werte={ANFRAGE_SPALTEN.map((s) => ({ wert: s, label: ANFRAGE_STATUS[s].label, anzahl: gruppiert[s].length }))}
          aktiv={reiter}
          onWechsel={setReiter}
          className="-mx-4 px-4"
        />
        <SpaltenSumme status={reiter} anfragen={gruppiert[reiter]} className="mt-3" />
        {gruppiert[reiter].length === 0 ? (
          <p className="py-10 text-center text-grau">Hier liegt gerade nichts.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {gruppiert[reiter].map((a) => (
              <li key={a.id} className={kartenKlassen}>
                <KartenInhalt anfrage={a} />
                {schreibbar && (
                  <Auswahl
                    value={a.status}
                    onChange={(e) => statusWaehlen(a, e.target.value as AnfrageStatus)}
                    className="mt-3 h-9 text-sm"
                    aria-label={`Status von ${a.titel}`}
                  >
                    {ANFRAGE_SPALTEN.map((s) => (
                      <option key={s} value={s}>
                        {ANFRAGE_STATUS[s].label}
                      </option>
                    ))}
                  </Auswahl>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <VerlustDialog
        offen={verlust !== null}
        titel={verlust?.titel}
        onAbbrechen={() => {
          setVerlust(null)
          setLokal(null)
        }}
        onBestaetigt={(grund) => {
          if (verlust) ausfuehren({ id: verlust.id, status: 'verloren', rang: verlust.rang, verlust_grund: grund })
          setVerlust(null)
          setLokal(null)
        }}
      />
    </>
  )
}
