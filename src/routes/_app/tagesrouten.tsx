import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'
import { ArrowDown, ArrowUp, CalendarRange, ChevronLeft, ChevronRight, Clock, MapPin, MapPinOff, Navigation, Phone, Route as RouteIcon, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink, knopfKlassen } from '#/components/ui/knopf'
import { kartenLink } from '#/features/auftraege/abfragen'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { zeitAmTag } from '#/features/planung/woche'
import { routenTagAbfrage, tagesrouteAbfrage, useTagesrouteSpeichern, type Stopp } from '#/features/tagesrouten/abfragen'
import { MAPS_MAX_STOPPS, gleicheFolge, mapsRoute, nachUhrzeit, routeOrdnen, verschieben, zuSpeichern } from '#/features/tagesrouten/route'
import { datumAusParameter } from '#/features/zeiten/stundenzettel'
import { cn } from '#/lib/cn'
import { anschrift, isoDatum } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'
import { TERMIN_ARTEN } from '#/lib/status'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const Route = createFileRoute('/_app/tagesrouten')({
  validateSearch: (s: Record<string, unknown>): { tag?: string; mitarbeiter?: string } => ({
    tag: datumAusParameter(s.tag),
    mitarbeiter: typeof s.mitarbeiter === 'string' && UUID.test(s.mitarbeiter) ? s.mitarbeiter : undefined,
  }),
  component: Tagesrouten,
})

function Tagesrouten() {
  const suche = Route.useSearch()
  const navigate = Route.useNavigate()
  const { mitarbeiter: ich } = useKontext()
  const buero = istBuero(ich.rolle)

  const heute = isoDatum()
  const tag = suche.tag ?? heute
  // Monteure sehen die eigene Route. Fremde gibt die Datenbank ihnen ohnehin nicht.
  const mitarbeiterId = buero ? (suche.mitarbeiter ?? ich.id) : ich.id
  const { data: alle = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: buero })
  const person = mitarbeiterId === ich.id ? ich : alle.find((m) => m.id === mitarbeiterId)

  const zuTag = (neu: string) => void navigate({ search: (alt) => ({ ...alt, tag: neu === heute ? undefined : neu }), replace: true })
  const datum = parseISO(tag)

  return (
    <div className="mx-auto max-w-3xl">
      <Seitenkopf
        titel="Tagesroute"
        untertitel={buero ? 'Die Termine eines Tages in der Reihenfolge, in der sie angefahren werden.' : 'Deine Termine in der Reihenfolge, in der du sie anfährst.'}
        aktionen={
          <KnopfLink to="/planung" variante="sekundaer">
            <CalendarRange className="h-4 w-4" />
            Plantafel
          </KnopfLink>
        }
      />

      {/* Handy: Knöpfe und Datum in einer Zeile, der Wochentag darunter. Ab Tablet steht alles in einer Zeile. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-1">
          <Knopf variante="sekundaer" className="h-11 w-11 px-0" onClick={() => zuTag(isoDatum(addDays(datum, -1)))} aria-label="Vorheriger Tag">
            <ChevronLeft className="h-5 w-5" />
          </Knopf>
          <Knopf variante="sekundaer" className="h-11" onClick={() => zuTag(heute)} disabled={tag === heute}>
            Heute
          </Knopf>
          <Knopf variante="sekundaer" className="h-11 w-11 px-0" onClick={() => zuTag(isoDatum(addDays(datum, 1)))} aria-label="Nächster Tag">
            <ChevronRight className="h-5 w-5" />
          </Knopf>
        </div>
        <p className="order-last w-full font-display text-[20px] font-semibold leading-tight sm:order-none sm:w-auto sm:flex-1" data-testid="routen-tag">
          {format(datum, 'EEEE', { locale: de })}
          <span className="zahl ml-2 font-sans text-[15px] font-normal text-grau">{format(datum, 'dd.MM.yyyy')}</span>
        </p>
        <Eingabe
          type="date"
          value={tag}
          onChange={(e) => {
            const neu = datumAusParameter(e.target.value)
            if (neu) zuTag(neu)
          }}
          className="ml-auto h-11 w-auto"
          aria-label="Tag wählen"
          title="Tag wählen"
        />
      </div>

      {buero && (
        <Feld label="Mitarbeiter" className="mb-4 sm:max-w-xs">
          {(id) => (
            <Auswahl id={id} className="h-11" value={mitarbeiterId} onChange={(e) => void navigate({ search: (alt) => ({ ...alt, mitarbeiter: e.target.value === ich.id ? undefined : e.target.value }), replace: true })}>
              {[ich, ...alle.filter((m) => m.id !== ich.id && (m.aktiv || m.id === mitarbeiterId))].map((m) => (
                <option key={m.id} value={m.id}>
                  {name(m)}
                  {m.id === ich.id ? ' (ich)' : ''}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
      )}

      {/* Je Person und Tag ein eigener Stand: Ungespeichertes vom Vortag soll nicht mitwandern. */}
      <RoutenTagAnsicht key={`${mitarbeiterId}:${tag}`} mitarbeiterId={mitarbeiterId} tag={tag} vorname={mitarbeiterId === ich.id ? null : (person?.vorname ?? null)} />
    </div>
  )
}

function RoutenTagAnsicht({ mitarbeiterId, tag, vorname }: { mitarbeiterId: string; tag: string; vorname: string | null }) {
  const { betrieb, abo, mitarbeiter: ich } = useKontext()
  const buero = istBuero(ich.rolle)
  const tagAbfrage = useQuery(routenTagAbfrage(mitarbeiterId, tag))
  const routeAbfrage = useQuery(tagesrouteAbfrage(mitarbeiterId, tag))
  const speichern = useTagesrouteSpeichern()

  // Was hier umsortiert oder als Start eingetragen wurde. null: nichts angefasst, es gilt der gespeicherte Stand.
  const [folge, setFolge] = useState<string[] | null>(null)
  const [start, setStart] = useState<string | null>(null)

  const stopps = tagAbfrage.data?.stopps
  const route = routeAbfrage.data
  const zeitlich = useMemo(() => nachUhrzeit(stopps ?? []).map((s) => s.id), [stopps])
  const gespeichert = useMemo(() => routeOrdnen(stopps ?? [], route?.reihenfolge).map((s) => s.id), [stopps, route])
  const geordnet = useMemo(() => routeOrdnen(stopps ?? [], folge ?? route?.reihenfolge), [stopps, folge, route])
  const aktuell = geordnet.map((s) => s.id)

  const betriebsadresse = anschrift(betrieb)
  const startGespeichert = route?.start_adresse ?? ''
  const startText = start ?? startGespeichert
  const startAdresse = startText.trim() || betriebsadresse
  const maps = useMemo(
    () =>
      mapsRoute(
        startAdresse,
        geordnet.map((s) => ({ id: s.id, adresse: s.adresse })),
      ),
    [startAdresse, geordnet],
  )

  if (tagAbfrage.isPending || routeAbfrage.isPending) return <Laden />
  if (tagAbfrage.isError || routeAbfrage.isError) {
    return (
      <Meldung variante="fehler">
        Die Route ließ sich nicht laden. {(tagAbfrage.error ?? routeAbfrage.error)?.message}
      </Meldung>
    )
  }

  const abwesend = tagAbfrage.data.abwesend
  const umsortiert = !gleicheFolge(aktuell, zeitlich)
  const geaendert = !gleicheFolge(aktuell, gespeichert) || startText.trim() !== startGespeichert.trim()
  const wer = vorname ?? 'Du'

  function schieben(index: number, richtung: -1 | 1) {
    setFolge(verschieben(aktuell, index, richtung))
  }

  function sichern() {
    speichern.mutate(
      { mitarbeiterId, tag, reihenfolge: zuSpeichern(aktuell, zeitlich), startAdresse: startText.trim() || null },
      {
        onSuccess: () => {
          setFolge(null)
          setStart(null)
          toast.success('Route gespeichert')
        },
        onError: (e) => toast.error(e.message, { duration: 8000 }),
      },
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {abwesend.length > 0 && (
        <Meldung>
          {vorname ? `${vorname} fehlt` : 'Du fehlst'} an diesem Tag laut Plantafel: {abwesend.map((a) => (a.titel.trim() && a.titel.trim() !== TERMIN_ARTEN[a.art] ? `${TERMIN_ARTEN[a.art]} (${a.titel.trim()})` : TERMIN_ARTEN[a.art])).join(', ')}.
        </Meldung>
      )}

      {geordnet.length === 0 ? (
        <Karte>
          <Leer
            icon={RouteIcon}
            titel="Keine Termine an diesem Tag"
            text={`${vorname ? `${vorname} hat` : 'Du hast'} an diesem Tag nichts auf der Plantafel. Die Route entsteht aus den Terminen dort.`}
            aktion={
              buero ? (
                <KnopfLink to="/planung" search={{ woche: tag }} variante="sekundaer">
                  <CalendarRange className="h-4 w-4" />
                  Zur Plantafel
                </KnopfLink>
              ) : undefined
            }
          />
        </Karte>
      ) : (
        <>
          <Karte className="p-4 sm:p-5">
            <Feld label="Start" hinweis={startText.trim() ? undefined : betriebsadresse ? `Leer heißt: ab Betrieb, ${betriebsadresse}.` : 'Leer heißt: ab deinem Standort.'}>
              {(id) => (
                <Eingabe
                  id={id}
                  className="h-11"
                  value={startText}
                  maxLength={300}
                  onChange={(e) => setStart(e.target.value)}
                  placeholder={betriebsadresse || 'Straße, PLZ Ort'}
                  autoComplete="off"
                  disabled={!abo.schreibbar}
                />
              )}
            </Feld>
          </Karte>

          <ol className="flex flex-col gap-3" data-testid="stopps">
            {geordnet.map((stopp, index) => (
              <StoppKarte
                key={stopp.id}
                stopp={stopp}
                nummer={index + 1}
                tag={tag}
                erster={index === 0}
                letzter={index === geordnet.length - 1}
                einzeln={geordnet.length < 2}
                ohneAdresse={maps.ohneAdresse.includes(stopp.id)}
                zuViel={maps.zuViele.includes(stopp.id)}
                schreibbar={abo.schreibbar}
                onHoch={() => schieben(index, -1)}
                onRunter={() => schieben(index, 1)}
              />
            ))}
          </ol>

          {(maps.ohneAdresse.length > 0 || maps.zuViele.length > 0) && (
            <Meldung>
              {maps.ohneAdresse.length > 0 && (
                <p>
                  {maps.ohneAdresse.length === 1 ? 'Ein Stopp hat keine Adresse' : `${maps.ohneAdresse.length} Stopps haben keine Adresse`} und fehlt in der Maps-Route. Trag am Termin einen Ort ein
                  oder beim Kunden die Anschrift.
                </p>
              )}
              {maps.zuViele.length > 0 && (
                <p>
                  Google Maps nimmt höchstens {MAPS_MAX_STOPPS} Stopps in eine Route. {maps.zuViele.length === 1 ? 'Der letzte Stopp fehlt' : `Die letzten ${maps.zuViele.length} Stopps fehlen`} darin: Fahr sie
                  über „Navigation“ einzeln an.
                </p>
              )}
            </Meldung>
          )}

          <div className="nicht-drucken sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 -mx-1 rounded-karte border border-linie bg-white p-3 shadow-karte lg:bottom-4">
            {geaendert && abo.schreibbar && (
              <p className="mb-2 text-sm font-semibold text-hinweis" role="status" data-testid="route-ungespeichert">
                Noch nicht gespeichert.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {maps.url ? (
                <a href={maps.url} target="_blank" rel="noopener noreferrer" className={knopfKlassen('primaer', 'normal', 'col-span-2 h-12 text-base sm:px-6')} data-testid="route-oeffnen">
                  <Navigation className="h-5 w-5" />
                  Route öffnen
                </a>
              ) : (
                <Knopf className="col-span-2 h-12 text-base sm:px-6" disabled title="Kein Stopp hat eine Adresse.">
                  <Navigation className="h-5 w-5" />
                  Route öffnen
                </Knopf>
              )}
              {abo.schreibbar && (
                <>
                  <Knopf variante="sekundaer" className={cn('h-12', geordnet.length < 2 && 'col-span-2')} onClick={sichern} laedt={speichern.isPending} disabled={!geaendert}>
                    {!speichern.isPending && <Save className="h-4 w-4" />}
                    Speichern
                  </Knopf>
                  {geordnet.length > 1 && (
                    <Knopf variante="sekundaer" className="h-12" onClick={() => setFolge(zeitlich)} disabled={!umsortiert}>
                      <Clock className="h-4 w-4" />
                      Nach Uhrzeit
                    </Knopf>
                  )}
                </>
              )}
            </div>
            {/* Auf dem Handy bleibt die Leiste flach: Dort steht der Start schon im Feld oben. */}
            <p className={cn('mt-2 text-sm text-grau', maps.url && 'hidden sm:block')}>
              {maps.url
                ? `${wer === 'Du' ? 'Du startest' : `${wer} startet`} ${startText.trim() ? `ab ${startText.trim()}` : betriebsadresse ? 'am Betrieb' : 'am eigenen Standort'}. Die Route öffnet sich in Google Maps.`
                : 'Kein Stopp hat eine Adresse. Ohne Adresse gibt es keine Route.'}
            </p>
          </div>
        </>
      )}
    </div>
  )
}

interface StoppKarteProps {
  stopp: Stopp
  nummer: number
  tag: string
  erster: boolean
  letzter: boolean
  einzeln: boolean
  ohneAdresse: boolean
  zuViel: boolean
  schreibbar: boolean
  onHoch: () => void
  onRunter: () => void
}

function StoppKarte({ stopp, nummer, tag, erster, letzter, einzeln, ohneAdresse, zuViel, schreibbar, onHoch, onRunter }: StoppKarteProps) {
  const pfeil = 'h-12 w-12 px-0'
  return (
    <li>
      <Karte className={cn('flex gap-3 p-4', (ohneAdresse || zuViel) && 'border-hinweis/40')} data-testid="stopp" data-stopp={stopp.id}>
        <span className="zahl flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-graphit text-[15px] font-semibold text-white" aria-label={`Stopp ${nummer}`}>
          {nummer}
        </span>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="zahl font-medium">{zeitAmTag(stopp, parseISO(tag))}</span>
              {stopp.art !== 'einsatz' && <Badge variante="stahl">{TERMIN_ARTEN[stopp.art]}</Badge>}
            </div>
            <h3 className="mt-0.5 break-words text-[19px] leading-snug">
              {stopp.auftrag ? (
                <Link to="/auftraege/$auftragId" params={{ auftragId: stopp.auftrag.id }} className="hover:text-signal-hover">
                  {stopp.titel}
                </Link>
              ) : (
                stopp.titel
              )}
            </h3>
            {stopp.kunde && <p className="break-words text-grau">{stopp.kunde}</p>}
          </div>

          {stopp.adresse ? (
            <p className="flex items-start gap-2">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
              <span className="min-w-0 break-words">
                {stopp.adressZusatz && <span className="block font-semibold">{stopp.adressZusatz}</span>}
                {stopp.adresse}
              </span>
            </p>
          ) : (
            <p className="flex items-start gap-2 font-semibold text-hinweis">
              <MapPinOff className="mt-1 h-4 w-4 shrink-0" strokeWidth={1.7} />
              Ohne Adresse: fehlt in der Route
            </p>
          )}
          {zuViel && <p className="text-sm font-semibold text-hinweis">Passt nicht mehr in die Maps-Route. Über „Navigation“ einzeln anfahren.</p>}
          {stopp.notiz && <p className="whitespace-pre-wrap break-words rounded-kachel bg-beton px-3 py-2 text-sm">{stopp.notiz}</p>}

          {(stopp.adresse || stopp.telefon) && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              {stopp.adresse && (
                <a href={kartenLink(stopp.adresse)} target="_blank" rel="noopener noreferrer" className={knopfKlassen('sekundaer', 'normal', 'h-11')}>
                  <Navigation className="h-4 w-4" />
                  Navigation
                </a>
              )}
              {stopp.telefon && (
                <a href={`tel:${stopp.telefon.replace(/[^\d+]/g, '')}`} className={knopfKlassen('sekundaer', 'normal', 'h-11')} title={stopp.telefon}>
                  <Phone className="h-4 w-4" />
                  <span>
                    Anrufen<span className="zahl ml-2 hidden font-normal text-grau sm:inline">{stopp.telefon}</span>
                  </span>
                </a>
              )}
            </div>
          )}
        </div>

        {schreibbar && !einzeln && (
          <div className="flex shrink-0 flex-col gap-2">
            <Knopf variante="sekundaer" className={pfeil} onClick={onHoch} disabled={erster} aria-label={`Stopp ${nummer} nach oben`}>
              <ArrowUp className="h-5 w-5" />
            </Knopf>
            <Knopf variante="sekundaer" className={pfeil} onClick={onRunter} disabled={letzter} aria-label={`Stopp ${nummer} nach unten`}>
              <ArrowDown className="h-5 w-5" />
            </Knopf>
          </div>
        )}
      </Karte>
    </li>
  )
}
