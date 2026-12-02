import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Plus } from 'lucide-react'
import { Badge, Karte, KartenKopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { datum } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { PROTOKOLL_STATUS, auftragProtokolleAbfrage, protokollStatus } from './abfragen'
import { ProtokollDialog } from './protokoll-dialog'
import { maengelLesen, offeneMaengel } from './typen'

/** Protokolle eines Auftrags, für die Auftragsseite. Neue Protokolle übernehmen Auftrag, Kunde und Objekt. */
export function ProtokolleKarte({ auftragId, kundeId, objektId }: { auftragId: string; kundeId: string; objektId: string | null }) {
  const { abo } = useKontext()
  const { data: protokolle = [] } = useQuery(auftragProtokolleAbfrage(auftragId))
  const [neu, setNeu] = useState(false)

  return (
    <Karte>
      <KartenKopf
        titel="Protokolle"
        aktion={
          abo.schreibbar && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setNeu(true)}>
              <Plus className="h-4 w-4" />
              Protokoll
            </Knopf>
          )
        }
      />
      {protokolle.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch kein Protokoll zu diesem Auftrag.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {protokolle.map((p) => {
            const status = PROTOKOLL_STATUS[protokollStatus(p.status)]
            const offen = p.mit_maengelliste ? offeneMaengel(maengelLesen(p.maengel)) : 0
            return (
              <li key={p.id}>
                <Link to="/protokolle/$protokollId" params={{ protokollId: p.id }} className="flex items-center gap-3 px-5 py-3 hover:bg-beton/60 active:bg-beton">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold">{p.titel}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                      <span className="zahl">{datum(p.durchgefuehrt_am)}</span>
                      <Badge variante={status.variante}>{status.label}</Badge>
                      {offen > 0 && (
                        <Badge variante="hinweis">
                          {offen} {offen === 1 ? 'Mangel' : 'Mängel'} offen
                        </Badge>
                      )}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-grau-hell" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <ProtokollDialog offen={neu} onOffen={setNeu} auftrag={{ id: auftragId, kundeId, objektId }} />
    </Karte>
  )
}
