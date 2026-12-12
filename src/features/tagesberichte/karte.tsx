import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, NotebookText } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { datum, datumKurz, dauer, isoDatum } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { BERICHT_STATUS, auftragTagesberichteAbfrage, berichtStatus, useTagesberichtOeffnen } from './abfragen'

/** Tagesberichte eines Auftrags, für die Auftragsseite: Liste und der Einstieg für heute oder einen anderen Tag. */
export function TagesberichteKarte({ auftragId }: { auftragId: string }) {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const { data: berichte = [] } = useQuery(auftragTagesberichteAbfrage(auftragId))
  const oeffnen = useTagesberichtOeffnen()
  const heute = isoDatum()
  const [tag, setTag] = useState(heute)

  function los() {
    if (!tag) return
    oeffnen.mutate(
      { auftragId, datum: tag },
      {
        onSuccess: ({ id }) => void navigate({ to: '/tagesberichte/$tagesberichtId', params: { tagesberichtId: id } }),
        onError: (e) => toast.error(e.message, { duration: 8000 }),
      },
    )
  }

  return (
    <Karte>
      <KartenKopf titel="Tagesberichte" />
      {abo.schreibbar && (
        <div className="flex flex-col gap-2 border-b border-linie p-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
          <Knopf variante="sekundaer" className="h-11 w-full sm:w-auto" onClick={los} laedt={oeffnen.isPending} disabled={!tag}>
            {!oeffnen.isPending && <NotebookText className="h-4 w-4 shrink-0" />}
            <span className="truncate">{tag === heute || !tag ? 'Tagesbericht für heute' : `Tagesbericht für ${datumKurz(tag)}`}</span>
          </Knopf>
          {/* Das Datum daneben ist nur für Nachträge: Der Normalfall ist ein Tipp auf den Knopf. */}
          <label className="flex items-center gap-2 text-sm text-grau">
            <span className="shrink-0">Anderer Tag</span>
            <Eingabe type="date" value={tag} max={heute} onChange={(e) => setTag(e.target.value)} className="h-11 min-w-0 flex-1 sm:w-auto sm:flex-none" />
          </label>
        </div>
      )}
      {berichte.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch kein Tagesbericht. Er hält fest, was an einem Tag gemacht wurde, mit Stunden, Material und Unterschrift.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {berichte.map((b) => {
            const status = BERICHT_STATUS[berichtStatus(b.status)]
            return (
              <li key={b.id}>
                <Link to="/tagesberichte/$tagesberichtId" params={{ tagesberichtId: b.id }} className="flex min-h-14 items-center gap-3 px-5 py-3 hover:bg-beton/60 active:bg-beton">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold" title={datum(b.datum)}>
                      {datumKurz(b.datum)}
                    </span>
                    <Badge variante={status.variante}>{status.label}</Badge>
                  </span>
                  <span className="zahl shrink-0 whitespace-nowrap">{b.minuten === null ? '–' : dauer(b.minuten)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-grau-hell" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Karte>
  )
}
