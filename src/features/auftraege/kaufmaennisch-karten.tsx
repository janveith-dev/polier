import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Badge, Karte, KartenKopf, ZeilenLink } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Dialog } from '#/components/ui/dialog'
import { Formular } from '#/components/formular'
import { euro } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import { ANGEBOT_STATUS } from '#/lib/status'
import { auftragAngeboteAbfrage, useNachtragAnlegen, type AuftragDetail } from './abfragen'

// Nur für Büro-Rollen. Monteure bekommen diese Karten nicht zu sehen, und die
// Datenbank liefert ihnen für Angebote und Rechnungen ohnehin nichts.

// Zeile eines Belegs: auf dem Handy Titel oben und Angaben darunter (Betrag
// rechts), ab Tablet alles in einer Zeile mit dem Betrag vor den Badges.
const ZEILE = 'flex flex-col gap-1 px-5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3'
const ZEILE_ANGABEN = 'flex flex-wrap items-center gap-x-3 gap-y-1'

/** Auftragswert: Nettosumme der angenommenen Angebote und Nachträge. */
function auftragswert(angebote: { status: string; netto_cents: number }[]): number {
  return angebote.filter((a) => a.status === 'angenommen').reduce((s, a) => s + a.netto_cents, 0)
}

export function AngeboteKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const { data: angebote = [] } = useQuery(auftragAngeboteAbfrage(auftrag.id))
  const anlegen = useNachtragAnlegen(auftrag)
  const [offen, setOffen] = useState(false)
  const wert = auftragswert(angebote)
  const kannNachtrag = abo.schreibbar && auftrag.status !== 'storniert'

  return (
    <Karte>
      <KartenKopf
        titel="Angebote und Nachträge"
        aktion={
          kannNachtrag && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setOffen(true)}>
              <Plus className="h-4 w-4" />
              Nachtrag
            </Knopf>
          )
        }
      />
      {angebote.length === 0 ? (
        <p className="px-5 py-6 text-grau">Dieser Auftrag ist ohne Angebot entstanden. Kommt etwas dazu, leg einen Nachtrag an.</p>
      ) : (
        <>
          <ul className="divide-y divide-linie">
            {angebote.map((a) => (
              <li key={a.id} className={ZEILE}>
                <ZeilenLink to="/angebote/$angebotId" params={{ angebotId: a.id }} className="min-w-0 break-words sm:flex-1 sm:truncate">
                  <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                </ZeilenLink>
                <span className={ZEILE_ANGABEN}>
                  {a.typ === 'nachtrag' && <Badge variante="signal">Nachtrag</Badge>}
                  <Badge variante={ANGEBOT_STATUS[a.status].variante}>{ANGEBOT_STATUS[a.status].label}</Badge>
                  <span className="zahl ml-auto sm:order-first sm:ml-0">{euro(a.netto_cents)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline justify-between gap-3 border-t border-linie-stark px-5 py-3">
            <span className="font-semibold">Auftragswert netto</span>
            <span className="zahl text-lg font-medium">{euro(wert)}</span>
          </div>
        </>
      )}

      <Dialog offen={offen} onOffen={setOffen} titel="Nachtrag anlegen" beschreibung="Zusatzleistung zu diesem Auftrag. Du trägst gleich die Positionen ein." breite="schmal">
        <Formular
          key={String(offen)}
          felder={[{ name: 'titel', label: 'Titel', pflicht: true, platzhalter: 'z. B. Zusätzlich Küche streichen', spalten: 2 }]}
          start={{ titel: '' }}
          absenden="Nachtrag anlegen"
          onAbbrechen={() => setOffen(false)}
          onAbsenden={async ({ titel }) => {
            const nachtrag = await anlegen.mutateAsync(titel)
            setOffen(false)
            await navigate({ to: '/angebote/$angebotId', params: { angebotId: nachtrag.id } })
          }}
        />
      </Dialog>
    </Karte>
  )
}
