import { Badge } from '#/components/ui/bausteine'
import { NACHWEIS_STATUS, subAmpel, type NachweisKern } from './nachweise'

const TEXT = { gueltig: 'Nachweise gültig', laeuft_ab: 'Nachweis läuft ab', abgelaufen: 'Nachweis abgelaufen' } as const

/** Gesamtstatus der Nachweise plus der Hinweis, wenn die Freistellung nach § 48b ganz fehlt. */
export function NachweisAmpel({ nachweise }: { nachweise: readonly NachweisKern[] }) {
  const ampel = subAmpel(nachweise)
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {ampel.status ? (
        <Badge variante={NACHWEIS_STATUS[ampel.status].variante}>{TEXT[ampel.status]}</Badge>
      ) : (
        <Badge>Keine Nachweise</Badge>
      )}
      {ampel.freistellungFehlt && <Badge variante="fehler">Freistellung § 48b fehlt</Badge>}
    </span>
  )
}
