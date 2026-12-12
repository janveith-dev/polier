import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, format } from 'date-fns'
import { de } from 'date-fns/locale'
import { CalendarRange, Plus, TreePalm, Truck } from 'lucide-react'
import { Avatar, Karte, Laden, Leer, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { mitarbeiterAbfrage, name, type Mitarbeiter } from '#/features/mitarbeiter/abfragen'
import { einsatzort, termineAbfrage, type PlanTermin } from '#/features/planung/abfragen'
import { abwesenheit } from '#/features/planung/abwesenheit'
import { TerminAnsicht, TerminDialog, type TerminVorgabe } from '#/features/planung/termin-dialog'
import { WOCHENMINUTEN, beruehrtTag, geplanteMinuten, istHeute, stunden, wocheAusParameter, zeitAmTag } from '#/features/planung/woche'
import { WochenNavigation } from '#/features/planung/wochen-navigation'
import { cn } from '#/lib/cn'
import { DESIGN_FARBWERTE, textfarbeAuf } from '#/lib/design-farbwerte'
import { initialen, isoDatum, wochenstart, wochentage } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'
import { TERMIN_ARTEN, istAbwesenheit } from '#/lib/status'

export const Route = createFileRoute('/_app/planung')({
  validateSearch: (s: Record<string, unknown>): { woche?: string } => ({
    woche: typeof s.woche === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.woche) ? s.woche : undefined,
  }),
  component: Plantafel,
})

/** Eine Zeile der Tafel: ein Mitarbeiter oder die Sammelzeile ohne Zuteilung. */
interface Zeile {
  schluessel: string
  mitarbeiter: Mitarbeiter | null
  termine: PlanTermin[]
}

const OHNE = 'ohne'

function Plantafel() {
  const { woche } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { mitarbeiter: ich, abo } = useKontext()
  const darfPlanen = istBuero(ich.rolle) && abo.schreibbar

  const start = wocheAusParameter(woche)
  const { data: termine, isPending } = useQuery(termineAbfrage(start, addDays(start, 7)))
  const { data: alleMitarbeiter = [] } = useQuery(mitarbeiterAbfrage)

  const [dialog, setDialog] = useState<{ offen: boolean; termin?: PlanTermin; vorgabe?: TerminVorgabe }>({ offen: false })
  const [ansicht, setAnsicht] = useState<PlanTermin | null>(null)
  const [mobilTag, setMobilTag] = useState(() => isoDatum(new Date()))

  const tage = useMemo(() => {
    const alle = wochentage(start, 7)
    const sonntagBelegt = (termine ?? []).some((t) => beruehrtTag(t, alle[6]))
    return sonntagBelegt ? alle : alle.slice(0, 6)
  }, [start, termine])

  const zeilen = useMemo<Zeile[]>(() => {
    const liste = termine ?? []
    // Aktive Mitarbeiter immer, inaktive nur, wenn sie in dieser Woche noch eingeplant sind.
    const personen = alleMitarbeiter.filter((m) => m.aktiv || liste.some((t) => t.termin_mitarbeiter.some((z) => z.mitarbeiter_id === m.id)))
    const ergebnis: Zeile[] = personen.map((m) => ({
      schluessel: m.id,
      mitarbeiter: m,
      termine: liste.filter((t) => t.termin_mitarbeiter.some((z) => z.mitarbeiter_id === m.id)),
    }))
    ergebnis.push({ schluessel: OHNE, mitarbeiter: null, termine: liste.filter((t) => t.termin_mitarbeiter.length === 0) })
    return ergebnis
  }, [alleMitarbeiter, termine])

  const wechsel = (montag: Date) => {
    const diese = isoDatum(wochenstart(new Date())) === isoDatum(montag)
    setMobilTag(isoDatum(diese ? new Date() : montag))
    void navigate({ search: diese ? {} : { woche: isoDatum(montag) } })
  }

  const oeffne = (termin: PlanTermin) => (darfPlanen ? setDialog({ offen: true, termin }) : setAnsicht(termin))
  const neu = (vorgabe: TerminVorgabe) => setDialog({ offen: true, vorgabe })

  // Auf dem Handy zeigt die Tafel einen Tag. Liegt der gemerkte Tag nicht in der Woche, gilt der Montag.
  const gewaehlterTag = tage.find((t) => isoDatum(t) === mobilTag) ?? tage[0]

  return (
    <>
      <Seitenkopf
        titel="Plantafel"
        untertitel="Wer ist wo, und wann."
        aktionen={
          darfPlanen && (
            <>
              <Knopf variante="sekundaer" onClick={() => neu({ tag: tage.find(istHeute) ?? gewaehlterTag, art: 'urlaub' })}>
                <TreePalm className="h-4 w-4" />
                Urlaub / krank
              </Knopf>
              <Knopf onClick={() => neu({ tag: tage.find(istHeute) ?? gewaehlterTag })}>
                <Plus className="h-4 w-4" />
                Neuer Termin
              </Knopf>
            </>
          )
        }
      />

      <div className="mb-4">
        <WochenNavigation start={start} onWechsel={wechsel} bisSonntag={tage.length === 7} />
      </div>

      {isPending ? (
        <Karte>
          <Laden />
        </Karte>
      ) : (
        <>
          {/* Ab Tablet: Wochenraster */}
          <Karte className="hidden overflow-x-auto md:block">
            <div className="grid min-w-[880px]" style={{ gridTemplateColumns: `184px repeat(${tage.length}, minmax(0, 1fr))` }} role="grid" aria-label="Wochenplan">
              <div className="border-b border-linie" role="columnheader" />
              {tage.map((tag) => (
                <div
                  key={isoDatum(tag)}
                  role="columnheader"
                  className={cn('border-b border-l border-linie px-2.5 py-2', istHeute(tag) && 'bg-signal-tint')}
                  aria-current={istHeute(tag) ? 'date' : undefined}
                >
                  <div className={cn('text-[11.5px] font-semibold uppercase tracking-wide', istHeute(tag) ? 'text-signal-hover' : 'text-grau-hell')}>
                    {format(tag, 'EEEE', { locale: de })}
                  </div>
                  <div className="zahl text-sm">{format(tag, 'dd.MM.')}</div>
                </div>
              ))}

              {zeilen.map((zeile, i) => (
                <TafelZeile key={zeile.schluessel} zeile={zeile} tage={tage} letzte={i === zeilen.length - 1} darfPlanen={darfPlanen} onNeu={neu} onOeffnen={oeffne} />
              ))}
            </div>
            {alleMitarbeiter.filter((m) => m.aktiv).length <= 1 && (
              <p className="border-t border-linie px-5 py-3 text-sm text-grau">
                Lege unter Einstellungen weitere Mitarbeiter an, dann bekommt jeder seine eigene Zeile.
              </p>
            )}
          </Karte>

          {/* Handy: ein Tag, Termine je Mitarbeiter */}
          <div className="md:hidden">
            <div className="mb-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${tage.length}, minmax(0, 1fr))` }} role="tablist" aria-label="Tag wählen">
              {tage.map((tag) => {
                const aktiv = isoDatum(tag) === isoDatum(gewaehlterTag)
                const belegt = (termine ?? []).some((t) => beruehrtTag(t, tag))
                return (
                  <button
                    key={isoDatum(tag)}
                    role="tab"
                    aria-selected={aktiv}
                    onClick={() => setMobilTag(isoDatum(tag))}
                    className={cn(
                      'flex h-14 flex-col items-center justify-center rounded-knopf border text-sm font-semibold',
                      aktiv ? 'border-graphit bg-graphit text-white' : istHeute(tag) ? 'border-signal bg-signal-tint text-graphit' : 'border-linie bg-white text-graphit',
                    )}
                  >
                    <span className={cn('text-[11px] uppercase tracking-wide', aktiv ? 'text-white/70' : 'text-grau')}>{format(tag, 'EEEEEE', { locale: de })}</span>
                    <span className="zahl leading-tight">{format(tag, 'dd.')}</span>
                    <span className={cn('mt-0.5 h-1 w-1 rounded-full', belegt ? (aktiv ? 'bg-mass' : 'bg-signal') : 'bg-transparent')} aria-hidden />
                  </button>
                )
              })}
            </div>
            <div className="flex flex-col gap-3">
              {zeilen.map((zeile) => {
                const amTag = zeile.termine.filter((t) => beruehrtTag(t, gewaehlterTag))
                if (!zeile.mitarbeiter && amTag.length === 0) return null
                return (
                  <Karte key={zeile.schluessel}>
                    <div className="flex items-center gap-2.5 border-b border-linie px-4 py-2.5">
                      <ZeilenKopf zeile={zeile} tage={tage} kompakt />
                      {darfPlanen && (
                        <Knopf
                          variante="still"
                          groesse="klein"
                          className="ml-auto"
                          onClick={() => neu({ tag: gewaehlterTag, mitarbeiterId: zeile.mitarbeiter?.id })}
                          aria-label={`Termin für ${zeile.mitarbeiter ? name(zeile.mitarbeiter) : 'niemanden'} anlegen`}
                        >
                          <Plus className="h-4 w-4" />
                        </Knopf>
                      )}
                    </div>
                    {amTag.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-grau">Nichts geplant.</p>
                    ) : (
                      <div className="flex flex-col gap-1.5 p-2.5">
                        {amTag.map((t) => (
                          <TerminChip key={t.id} termin={t} tag={gewaehlterTag} mitarbeiter={zeile.mitarbeiter} onOeffnen={oeffne} gross />
                        ))}
                      </div>
                    )}
                  </Karte>
                )
              })}
            </div>
          </div>

          {(termine ?? []).length === 0 && (
            <Karte className="mt-4">
              <Leer
                icon={CalendarRange}
                titel="Diese Woche ist noch leer"
                text={darfPlanen ? 'Klick in ein Feld der Tafel und plane den ersten Einsatz.' : 'Für diese Woche ist noch nichts geplant.'}
              />
            </Karte>
          )}
        </>
      )}

      <TerminDialog
        offen={dialog.offen}
        onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))}
        termin={dialog.termin}
        vorgabe={dialog.vorgabe}
        mitarbeiter={alleMitarbeiter}
      />
      <TerminAnsicht termin={ansicht} onOffen={(offen) => !offen && setAnsicht(null)} mitarbeiter={alleMitarbeiter} />
    </>
  )
}

/** Avatar, Name und Auslastung der Woche. */
function ZeilenKopf({ zeile, tage, kompakt }: { zeile: Zeile; tage: Date[]; kompakt?: boolean }) {
  const m = zeile.mitarbeiter
  // Abwesenheit ist keine Arbeit und zählt nicht zur Auslastung.
  const minuten = zeile.termine.filter((t) => !istAbwesenheit(t.art)).reduce((summe, t) => summe + geplanteMinuten(t, tage), 0)
  const anteil = Math.min(1, minuten / WOCHENMINUTEN)
  if (!m) {
    return (
      <div className="min-w-0">
        <div className="font-semibold text-grau">Nicht zugeteilt</div>
        {!kompakt && <div className="text-sm text-grau-hell">Termine ohne Mitarbeiter</div>}
      </div>
    )
  }
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar kuerzel={initialen(m.vorname, m.nachname)} farbe={m.farbe} />
      <div className="min-w-0">
        <div className={cn('truncate font-semibold leading-tight', !m.aktiv && 'text-grau')}>{name(m)}</div>
        <div className="flex items-center gap-1.5 text-sm text-grau" title="Geplante Stunden in dieser Woche, gemessen an 40 Stunden">
          <span>{stunden(minuten)}</span>
          {!kompakt && (
            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-linie" aria-hidden>
              <span
                className="block h-full rounded-full"
                style={{ width: `${anteil * 100}%`, backgroundColor: minuten > WOCHENMINUTEN ? DESIGN_FARBWERTE.fehler : DESIGN_FARBWERTE.stahl }}
              />
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function TafelZeile({
  zeile,
  tage,
  letzte,
  darfPlanen,
  onNeu,
  onOeffnen,
}: {
  zeile: Zeile
  tage: Date[]
  letzte: boolean
  darfPlanen: boolean
  onNeu: (vorgabe: TerminVorgabe) => void
  onOeffnen: (termin: PlanTermin) => void
}) {
  const wer = zeile.mitarbeiter ? name(zeile.mitarbeiter) : 'niemanden'
  return (
    <>
      <div className={cn('flex items-center border-linie px-3 py-2.5', !letzte && 'border-b')} role="rowheader">
        <ZeilenKopf zeile={zeile} tage={tage} />
      </div>
      {tage.map((tag) => {
        const amTag = zeile.termine.filter((t) => beruehrtTag(t, tag))
        return (
          <div
            key={isoDatum(tag)}
            role="gridcell"
            onClick={darfPlanen ? () => onNeu({ tag, mitarbeiterId: zeile.mitarbeiter?.id }) : undefined}
            className={cn(
              'group/zelle relative flex min-h-[76px] flex-col gap-1 border-l border-linie p-1.5',
              !letzte && 'border-b',
              istHeute(tag) && 'bg-signal-tint/40',
              darfPlanen && 'cursor-pointer hover:bg-beton',
            )}
          >
            {amTag.map((t) => (
              <TerminChip key={t.id} termin={t} tag={tag} mitarbeiter={zeile.mitarbeiter} onOeffnen={onOeffnen} />
            ))}
            {darfPlanen && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onNeu({ tag, mitarbeiterId: zeile.mitarbeiter?.id })
                }}
                className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-grau opacity-0 shadow-sm transition-opacity hover:bg-linie hover:text-graphit focus-visible:opacity-100 group-hover/zelle:opacity-100"
                aria-label={`Termin am ${format(tag, 'EEEE, dd.MM.', { locale: de })} für ${wer} anlegen`}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )
      })}
    </>
  )
}

function TerminChip({
  termin,
  tag,
  mitarbeiter,
  onOeffnen,
  gross,
}: {
  termin: PlanTermin
  tag: Date
  mitarbeiter: Mitarbeiter | null
  onOeffnen: (termin: PlanTermin) => void
  gross?: boolean
}) {
  const abwesend = abwesenheit(termin.art)
  const farbe = mitarbeiter && !abwesend ? mitarbeiter.farbe : null
  const ort = einsatzort(termin)
  const weitere = termin.termin_mitarbeiter.length - (mitarbeiter ? 1 : 0)
  if (abwesend) {
    // Abwesenheit: die Art groß und mit Zeichen, damit Urlaub und Krankheit auf einen Blick zu unterscheiden sind.
    const Zeichen = abwesend.icon
    const label = TERMIN_ARTEN[termin.art]
    const eigenerTitel = termin.titel.trim() !== '' && termin.titel.trim().toLowerCase() !== label.toLowerCase()
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onOeffnen(termin)
        }}
        className={cn('w-full rounded-md px-2 py-1 text-left leading-snug transition-[filter] hover:brightness-95', gross ? 'text-[15px]' : 'text-[13px]', abwesend.chip)}
        title={`${label} · ${zeitAmTag(termin, tag)}${eigenerTitel ? ` · ${termin.titel}` : ''}`}
        data-abwesenheit={termin.art}
      >
        <span className="flex items-center gap-1.5 font-semibold">
          <Zeichen className={cn('shrink-0', gross ? 'h-4 w-4' : 'h-3.5 w-3.5')} strokeWidth={1.9} aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        <span className="zahl block text-[0.86em] opacity-85">{zeitAmTag(termin, tag)}</span>
        {eigenerTitel && <span className={cn('block', !gross && 'line-clamp-2')}>{termin.titel}</span>}
        {mitarbeiter && weitere > 0 && <span className="block text-[0.86em] opacity-75">+ {weitere} weitere</span>}
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onOeffnen(termin)
      }}
      className={cn(
        'w-full rounded-md px-2 py-1 text-left leading-snug transition-[filter] hover:brightness-95',
        gross ? 'text-[15px]' : 'text-[13px]',
        !farbe && 'border border-linie-stark bg-white text-graphit',
      )}
      style={farbe ? { backgroundColor: farbe, color: textfarbeAuf(farbe) } : undefined}
      title={`${zeitAmTag(termin, tag)} · ${termin.titel}${ort ? ` · ${ort}` : ''}`}
    >
      <span className="block text-[0.86em] opacity-85">
        <span className="zahl">{zeitAmTag(termin, tag)}</span>
        {termin.art !== 'einsatz' && ` · ${TERMIN_ARTEN[termin.art]}`}
      </span>
      <span className={cn('block font-semibold', gross ? '' : 'line-clamp-2')}>{termin.titel}</span>
      {ort && <span className={cn('block opacity-85', !gross && 'truncate')}>{ort}</span>}
      {termin.fahrzeuge && (
        <span className={cn('flex items-center gap-1 text-[0.86em] opacity-85', !gross && 'truncate')}>
          <Truck className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden />
          <span className="truncate">{termin.fahrzeuge.name}</span>
        </span>
      )}
      {mitarbeiter && weitere > 0 && <span className="block text-[0.86em] opacity-75">+ {weitere} weitere</span>}
    </button>
  )
}
