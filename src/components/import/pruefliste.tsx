import { Badge, Tabelle, Td, Th, type BadgeVariante } from '#/components/ui/bausteine'

export interface PruefZeile {
  /** Zeilennummer in der Datei (die Kopfzeile ist Zeile 1). */
  nr: number
  titel: string
  detail?: string
  status: { text: string; variante: BadgeVariante }
  hinweise: string[]
}

const MAX_ANZEIGE = 50

/** Schritt 3: Zeilen mit Status. Tabelle am Desktop, Karten am Handy, nur die ersten 50. */
export function Pruefliste({ zeilen }: { zeilen: PruefZeile[] }) {
  const sichtbar = zeilen.slice(0, MAX_ANZEIGE)
  const rest = zeilen.length - sichtbar.length
  return (
    <>
      <div className="hidden md:block">
        <Tabelle>
          <thead>
            <tr>
              <Th>Zeile</Th>
              <Th>Eintrag</Th>
              <Th>Status</Th>
              <Th>Hinweis</Th>
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((z) => (
              <tr key={z.nr} className="align-top">
                <Td className="zahl w-16 text-grau">{z.nr}</Td>
                <Td>
                  <span className="font-semibold">{z.titel}</span>
                  {z.detail && <span className="block text-sm text-grau">{z.detail}</span>}
                </Td>
                <Td>
                  <Badge variante={z.status.variante}>{z.status.text}</Badge>
                </Td>
                <Td className="text-sm text-grau">{z.hinweise.join(' · ') || '–'}</Td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </div>
      <ul className="divide-y divide-linie md:hidden">
        {sichtbar.map((z) => (
          <li key={z.nr} className="px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words font-semibold">{z.titel}</span>
              <Badge variante={z.status.variante}>{z.status.text}</Badge>
            </div>
            <div className="mt-0.5 text-sm text-grau">
              <span>Zeile <span className="zahl">{z.nr}</span></span>
              {z.detail && <span className="break-words"> · {z.detail}</span>}
            </div>
            {z.hinweise.length > 0 && <div className="mt-1 break-words text-sm text-grau">{z.hinweise.join(' · ')}</div>}
          </li>
        ))}
      </ul>
      {rest > 0 && <p className="border-t border-linie px-5 py-3 text-sm text-grau">und {rest.toLocaleString('de-DE')} weitere</p>}
    </>
  )
}
