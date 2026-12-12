import { useMemo } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addDays, addMonths, endOfMonth, parseISO, startOfMonth } from 'date-fns'
import { Printer } from 'lucide-react'
import { Karte, Laden, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { zeitenAbfrage } from '#/features/zeiten/abfragen'
import { datumAusParameter, stundenzettel } from '#/features/zeiten/stundenzettel'
import { StundenzettelBlatt } from '#/features/zeiten/stundenzettel-blatt'
import { dauer, isoDatum, wochenstart } from '#/lib/format'
import { istBuero, useKontext } from '#/lib/kontext'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const Route = createFileRoute('/_app/zeiterfassung_/druck')({
  validateSearch: (s: Record<string, unknown>): { mitarbeiter?: string; von?: string; bis?: string } => ({
    mitarbeiter: typeof s.mitarbeiter === 'string' && UUID.test(s.mitarbeiter) ? s.mitarbeiter : undefined,
    von: datumAusParameter(s.von),
    bis: datumAusParameter(s.bis),
  }),
  component: StundenzettelDruck,
})

function StundenzettelDruck() {
  const suche = Route.useSearch()
  const navigate = Route.useNavigate()
  const { mitarbeiter: ich, betrieb } = useKontext()
  const buero = istBuero(ich.rolle)

  // Ohne Angabe: die laufende Woche. Nur „von“: sieben Tage ab dort.
  const von = suche.von ?? isoDatum(wochenstart(new Date()))
  const bis = suche.bis && suche.bis >= von ? suche.bis : isoDatum(addDays(parseISO(von), suche.bis ? 0 : 6))
  // Monteure drucken nur den eigenen Zettel. Fremde Zeiten gibt die Datenbank ihnen ohnehin nicht.
  const mitarbeiterId = buero ? (suche.mitarbeiter ?? ich.id) : ich.id

  const { data: alle = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: buero })
  const person = mitarbeiterId === ich.id ? ich : alle.find((m) => m.id === mitarbeiterId)
  const { data: zeiten, isPending } = useQuery(zeitenAbfrage(parseISO(von), addDays(parseISO(bis), 1), mitarbeiterId))
  const zettel = useMemo(() => stundenzettel(zeiten ?? []), [zeiten])

  const zeitraum = (start: Date, ende: Date) => void navigate({ search: (alt) => ({ ...alt, von: isoDatum(start), bis: isoDatum(ende) }), replace: true })
  const heute = new Date()
  const montag = wochenstart(heute)
  const schnell: { label: string; start: Date; ende: Date }[] = [
    { label: 'Diese Woche', start: montag, ende: addDays(montag, 6) },
    { label: 'Letzte Woche', start: addDays(montag, -7), ende: addDays(montag, -1) },
    { label: 'Dieser Monat', start: startOfMonth(heute), ende: endOfMonth(heute) },
    { label: 'Letzter Monat', start: startOfMonth(addMonths(heute, -1)), ende: endOfMonth(addMonths(heute, -1)) },
  ]
  const offen = zettel.minuten - zettel.freigegebenMinuten

  return (
    <>
      <div className="nicht-drucken">
        <Seitenkopf
          titel="Stundenzettel"
          zurueck={{ to: '/zeiterfassung' }}
          untertitel="Im Druckdialog „Als PDF speichern“ wählen, um ein PDF zu bekommen."
          aktionen={
            <Knopf onClick={() => window.print()} disabled={isPending}>
              <Printer className="h-4 w-4" />
              Drucken / als PDF speichern
            </Knopf>
          }
        />
        <Karte className="mx-auto mb-5 max-w-[210mm] p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
            {buero && (
              <Feld label="Mitarbeiter" className="col-span-2 sm:min-w-52">
                {(id) => (
                  <Auswahl id={id} value={mitarbeiterId} onChange={(e) => void navigate({ search: (alt) => ({ ...alt, mitarbeiter: e.target.value }), replace: true })}>
                    {alle
                      .filter((m) => m.aktiv || m.id === mitarbeiterId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {name(m)}
                          {m.aktiv ? '' : ' (inaktiv)'}
                        </option>
                      ))}
                  </Auswahl>
                )}
              </Feld>
            )}
            <Feld label="Von">
              {(id) => (
                <Eingabe
                  id={id}
                  type="date"
                  value={von}
                  onChange={(e) => {
                    const neu = datumAusParameter(e.target.value)
                    if (neu) void navigate({ search: (alt) => ({ ...alt, von: neu, bis: bis < neu ? neu : bis }), replace: true })
                  }}
                />
              )}
            </Feld>
            <Feld label="Bis">
              {(id) => (
                <Eingabe
                  id={id}
                  type="date"
                  min={von}
                  value={bis}
                  onChange={(e) => {
                    const neu = datumAusParameter(e.target.value)
                    if (neu) void navigate({ search: (alt) => ({ ...alt, von, bis: neu < von ? von : neu }), replace: true })
                  }}
                />
              )}
            </Feld>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {schnell.map((s) => (
              <Knopf key={s.label} variante="sekundaer" groesse="klein" onClick={() => zeitraum(s.start, s.ende)} aria-pressed={isoDatum(s.start) === von && isoDatum(s.ende) === bis}>
                {s.label}
              </Knopf>
            ))}
          </div>
          {zettel.laufend > 0 && <Meldung className="mt-3">Eine laufende Uhr steht nicht auf dem Zettel. Stoppe sie, dann zählt sie mit.</Meldung>}
          {offen > 0 && (
            <Meldung variante="stahl" className="mt-3">
              {dauer(offen)} sind noch nicht freigegeben. Der Zettel weist das aus.
            </Meldung>
          )}
        </Karte>
      </div>

      {isPending ? <Laden /> : <StundenzettelBlatt absender={betrieb} mitarbeiter={name(person)} von={von} bis={bis} zettel={zettel} />}
    </>
  )
}
