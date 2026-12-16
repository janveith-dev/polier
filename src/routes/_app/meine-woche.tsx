import { useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, format, startOfDay } from 'date-fns'
import { de } from 'date-fns/locale'
import { CalendarCheck, CalendarRange, HardHat, MapPin, NotebookPen, NotebookText, Phone, Route as RouteIcon, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Laden, Leer, Seitenkopf } from '#/components/ui/bausteine'
import { Dialog } from '#/components/ui/dialog'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { FotoKnopf } from '#/features/dateien/foto-knopf'
import { mitarbeiterAbfrage } from '#/features/mitarbeiter/abfragen'
import { einsatzort, kartenLink, kundeVon, meineTermineAbfrage, type MeinTermin } from '#/features/planung/abfragen'
import { BautagebuchSchnell } from '#/features/planung/bautagebuch-schnell'
import { beruehrtTag, zeitAmTag } from '#/features/planung/woche'
import { useTagesberichtOeffnen } from '#/features/tagesberichte/abfragen'
import { Stempeluhr } from '#/features/zeiten/stempeluhr'
import { isoDatum, wochenstart } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { TERMIN_ARTEN, istAbwesenheit } from '#/lib/status'

export const Route = createFileRoute('/_app/meine-woche')({ component: MeineWoche })

function MeineWoche() {
  const { mitarbeiter: ich } = useKontext()
  // Heute bis Ende der nächsten Woche, damit freitags schon der Montag zu sehen ist.
  const heute = useMemo(() => startOfDay(new Date()), [])
  const montag = wochenstart(heute)
  const bis = addDays(montag, 14)
  const { data: termine, isPending } = useQuery(meineTermineAbfrage(ich.id, heute, bis))
  const { data: kollegen = [] } = useQuery(mitarbeiterAbfrage)
  const [tagebuch, setTagebuch] = useState<{ id: string; nummer: string | null; titel: string } | null>(null)

  const heutige = (termine ?? []).filter((t) => beruehrtTag(t, heute))

  // Kommende Tage, getrennt nach dieser und nächster Woche. Nur Tage mit Terminen.
  const kommend = useMemo(() => {
    const tage: { tag: Date; termine: MeinTermin[]; naechsteWoche: boolean }[] = []
    for (let tag = addDays(heute, 1); tag < bis; tag = addDays(tag, 1)) {
      const amTag = (termine ?? []).filter((t) => beruehrtTag(t, tag))
      if (amTag.length > 0) tage.push({ tag, termine: amTag, naechsteWoche: tag >= addDays(montag, 7) })
    }
    return tage
  }, [termine, heute, bis, montag])

  // Aufträge der eigenen Einsätze, ohne Doppelte: Vorschläge fürs Bautagebuch.
  const meineAuftraege = useMemo(() => {
    const map = new Map<string, { id: string; nummer: string | null; titel: string }>()
    for (const t of termine ?? []) if (t.auftraege) map.set(t.auftraege.id, t.auftraege)
    return [...map.values()]
  }, [termine])

  const mit = (t: MeinTermin) =>
    kollegen
      .filter((k) => k.id !== ich.id && t.termin_mitarbeiter.some((z) => z.mitarbeiter_id === k.id))
      .map((k) => k.vorname)
      .join(', ')

  const anzahl = heutige.filter((t) => !istAbwesenheit(t.art)).length

  return (
    <>
      <Seitenkopf
        titel={`Hallo ${ich.vorname}.`}
        untertitel={
          <>
            {format(heute, 'EEEE, d. MMMM', { locale: de })} ·{' '}
            {isPending ? 'Lädt …' : anzahl === 0 ? 'Heute ist nichts geplant.' : anzahl === 1 ? 'Heute steht ein Einsatz an.' : `Heute stehen ${anzahl} Einsätze an.`}
          </>
        }
        aktionen={
          <>
            <KnopfLink to="/tagesrouten" variante="sekundaer">
              <RouteIcon className="h-4 w-4" />
              Route des Tages
            </KnopfLink>
            <KnopfLink to="/planung" variante="sekundaer">
              <CalendarRange className="h-4 w-4" />
              Plantafel
            </KnopfLink>
          </>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
        <section className="flex flex-col gap-3 lg:col-span-2" aria-label="Heute">
          <h2>Heute</h2>
          {isPending ? (
            <Karte>
              <Laden />
            </Karte>
          ) : heutige.length === 0 ? (
            <Karte>
              <Leer
                icon={CalendarCheck}
                titel="Heute ist nichts geplant"
                text={kommend.length > 0 ? 'Der nächste Einsatz steht weiter unten.' : 'Für dich steht in dieser und der nächsten Woche nichts auf der Plantafel.'}
              />
            </Karte>
          ) : (
            heutige.map((t) => <EinsatzKarte key={t.id} termin={t} tag={heute} mit={mit(t)} onTagebuch={setTagebuch} />)
          )}
        </section>

        {/* Auf dem Handy direkt unter den heutigen Einsätzen, am Schreibtisch die rechte Spalte. */}
        <div className="flex flex-col gap-5 lg:row-span-2">
          <Stempeluhr auftragId={heutige.find((t) => t.auftraege)?.auftraege?.id} />
          <Karte>
            <KartenKopf titel="Bautagebuch" />
            <div className="p-5">
              <BautagebuchSchnell vorschlaege={meineAuftraege} />
            </div>
          </Karte>
        </div>

        <section className="flex flex-col gap-3 lg:col-span-2" aria-label="Kommende Einsätze">
          <h2>Die nächsten Tage</h2>
          {kommend.length === 0 ? (
            <Karte>
              <p className="px-5 py-6 text-grau">{isPending ? 'Lädt …' : 'Bis Ende nächster Woche ist nichts weiter geplant.'}</p>
            </Karte>
          ) : (
            <Karte>
              <ul className="divide-y divide-linie">
                {kommend.map(({ tag, termine: amTag, naechsteWoche }) => (
                  <li key={isoDatum(tag)} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:gap-5">
                    <div className="w-32 shrink-0">
                      <div className="font-semibold">{format(tag, 'EEEE', { locale: de })}</div>
                      <div className="zahl text-sm text-grau">
                        {format(tag, 'dd.MM.')}
                        {naechsteWoche && ' · nächste Woche'}
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                      {amTag.map((t) => (
                        <EinsatzZeile key={t.id} termin={t} tag={tag} mit={mit(t)} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Karte>
          )}
        </section>
      </div>

      <Dialog
        offen={tagebuch !== null}
        onOffen={(offen) => !offen && setTagebuch(null)}
        titel="Bautagebuch"
        beschreibung={tagebuch ? `${tagebuch.nummer} · ${tagebuch.titel}` : undefined}
        breite="schmal"
      >
        {tagebuch && <BautagebuchSchnell key={tagebuch.id} auftragId={tagebuch.id} onGespeichert={() => setTagebuch(null)} />}
      </Dialog>
    </>
  )
}

function Kontakt({ termin }: { termin: MeinTermin }) {
  const ort = einsatzort(termin)
  const kunde = kundeVon(termin)
  const telefon = kunde?.mobil ?? kunde?.telefon
  if (!ort && !telefon) return null
  return (
    <div className="flex flex-col gap-1.5">
      {ort && (
        <a href={kartenLink(ort)} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-2 font-semibold hover:text-signal-hover">
          <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
          {ort}
        </a>
      )}
      {telefon && (
        <a href={`tel:${telefon}`} className="zahl inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
          <Phone className="h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
          {telefon}
        </a>
      )}
    </div>
  )
}

/** Ein heutiger Einsatz, groß: alles, was man auf der Baustelle braucht. */
function EinsatzKarte({
  termin,
  tag,
  mit,
  onTagebuch,
}: {
  termin: MeinTermin
  tag: Date
  mit: string
  onTagebuch: (auftrag: { id: string; nummer: string | null; titel: string }) => void
}) {
  const kunde = kundeVon(termin)
  const { abo } = useKontext()
  const navigate = useNavigate()
  const bericht = useTagesberichtOeffnen()
  // Der Tagesbericht von heute: Gibt es ihn schon, geht er auf, sonst wird er angelegt.
  const zumTagesbericht = (auftragId: string) =>
    bericht.mutate(
      { auftragId, datum: isoDatum(tag) },
      {
        onSuccess: ({ id }) => void navigate({ to: '/tagesberichte/$tagesberichtId', params: { tagesberichtId: id } }),
        onError: (e) => toast.error(e.message, { duration: 8000 }),
      },
    )
  return (
    <Karte className="overflow-hidden">
      <div className="masskante" aria-hidden />
      <div className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="zahl text-[17px] font-medium">{zeitAmTag(termin, tag)}</span>
          {termin.art !== 'einsatz' && <Badge variante={istAbwesenheit(termin.art) ? 'neutral' : 'stahl'}>{TERMIN_ARTEN[termin.art]}</Badge>}
        </div>
        <div>
          <h3 className="text-[22px]">{termin.titel}</h3>
          {kunde && <p className="text-grau">{kunde.anzeigename}</p>}
        </div>
        <Kontakt termin={termin} />
        {mit && (
          <p className="inline-flex items-center gap-2 text-grau">
            <Users className="h-4 w-4 shrink-0" strokeWidth={1.7} />
            Mit {mit}
          </p>
        )}
        {termin.notiz && <p className="whitespace-pre-wrap rounded-kachel bg-beton px-3 py-2">{termin.notiz}</p>}
        {termin.auftraege && (
          <div className="flex flex-wrap gap-2 pt-1">
            <KnopfLink to="/auftraege/$auftragId" params={{ auftragId: termin.auftraege.id }} variante="sekundaer">
              <HardHat className="h-4 w-4" />
              Auftrag {termin.auftraege.nummer}
            </KnopfLink>
            <FotoKnopf bezug="auftrag" bezugId={termin.auftraege.id} ziel="am Auftrag" />
            <Knopf variante="sekundaer" onClick={() => termin.auftraege && onTagebuch(termin.auftraege)}>
              <NotebookPen className="h-4 w-4" />
              Bautagebuch
            </Knopf>
            {abo.schreibbar && (
              <Knopf variante="sekundaer" onClick={() => termin.auftraege && zumTagesbericht(termin.auftraege.id)} laedt={bericht.isPending}>
                {!bericht.isPending && <NotebookText className="h-4 w-4" />}
                Tagesbericht
              </Knopf>
            )}
          </div>
        )}
      </div>
    </Karte>
  )
}

/** Ein kommender Einsatz, kompakt. */
function EinsatzZeile({ termin, tag, mit }: { termin: MeinTermin; tag: Date; mit: string }) {
  const kunde = kundeVon(termin)
  const ort = einsatzort(termin)
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="zahl text-sm text-grau">{zeitAmTag(termin, tag)}</span>
        {termin.auftraege ? (
          <Link to="/auftraege/$auftragId" params={{ auftragId: termin.auftraege.id }} className="font-semibold hover:text-signal-hover">
            {termin.titel}
          </Link>
        ) : (
          <span className="font-semibold">{termin.titel}</span>
        )}
        {/* „Urlaub“ heißt meist auch so: Dann reicht der Titel. */}
        {termin.art !== 'einsatz' && termin.titel.trim() !== TERMIN_ARTEN[termin.art] && <span className="text-sm text-grau">{TERMIN_ARTEN[termin.art]}</span>}
      </p>
      <p className="text-sm text-grau">
        {[kunde?.anzeigename, mit && `mit ${mit}`, termin.fahrzeuge?.name].filter(Boolean).join(' · ')}
        {ort && (
          <>
            {(kunde || mit || termin.fahrzeuge) && ' · '}
            <a href={kartenLink(ort)} target="_blank" rel="noopener noreferrer" className="underline decoration-linie-stark underline-offset-2 hover:text-graphit">
              {ort}
            </a>
          </>
        )}
      </p>
    </div>
  )
}
