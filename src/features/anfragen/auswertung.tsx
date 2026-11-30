import { Karte, KartenKopf, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { ANFRAGE_QUELLEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { BRETT_TAGE, type AnfrageZeile } from './abfragen'

interface Zeile {
  quelle: Enums['anfrage_quelle']
  anfragen: number
  mitAngebot: number
  gewonnen: number
  verloren: number
}

const prozent = (teil: number, ganzes: number) => (ganzes === 0 ? '–' : `${Math.round((teil / ganzes) * 100)} %`)

/** Woher kommen die Anfragen, aus denen etwas wird? */
export function Auswertung({ anfragen }: { anfragen: readonly AnfrageZeile[] }) {
  const jeQuelle = new Map<Enums['anfrage_quelle'], Zeile>()
  for (const a of anfragen) {
    const z = jeQuelle.get(a.quelle) ?? { quelle: a.quelle, anfragen: 0, mitAngebot: 0, gewonnen: 0, verloren: 0 }
    z.anfragen += 1
    // Ein Angebot zählt, sobald eines am Vorgang hängt, auch wenn er später verloren ging.
    if (a.status === 'angebot' || a.status === 'gewonnen' || a.angebote.length > 0) z.mitAngebot += 1
    if (a.status === 'gewonnen') z.gewonnen += 1
    if (a.status === 'verloren') z.verloren += 1
    jeQuelle.set(a.quelle, z)
  }
  const zeilen = [...jeQuelle.values()].sort((x, y) => y.anfragen - x.anfragen)
  if (zeilen.length === 0) return null
  const gesamt = zeilen.reduce(
    (s, z) => ({ anfragen: s.anfragen + z.anfragen, mitAngebot: s.mitAngebot + z.mitAngebot, gewonnen: s.gewonnen + z.gewonnen, verloren: s.verloren + z.verloren }),
    { anfragen: 0, mitAngebot: 0, gewonnen: 0, verloren: 0 },
  )

  return (
    <Karte className="mt-6">
      <KartenKopf titel="Angebotsquote je Quelle" />
      <Tabelle>
        <thead>
          <tr>
            <Th>Quelle</Th>
            <Th rechts>Anfragen</Th>
            <Th rechts>Mit Angebot</Th>
            <Th rechts>Angebotsquote</Th>
            <Th rechts>Gewonnen</Th>
            <Th rechts>Gewinnquote</Th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.quelle}>
              <Td className="font-semibold">{ANFRAGE_QUELLEN[z.quelle]}</Td>
              <Td zahl>{z.anfragen}</Td>
              <Td zahl>{z.mitAngebot}</Td>
              <Td zahl>{prozent(z.mitAngebot, z.anfragen)}</Td>
              <Td zahl>{z.gewonnen}</Td>
              <Td zahl>{prozent(z.gewonnen, z.gewonnen + z.verloren)}</Td>
            </tr>
          ))}
          {zeilen.length > 1 && (
            <tr className="bg-beton/60 font-semibold">
              <Td className="border-b-0">Alle Quellen</Td>
              <Td zahl className="border-b-0">
                {gesamt.anfragen}
              </Td>
              <Td zahl className="border-b-0">
                {gesamt.mitAngebot}
              </Td>
              <Td zahl className="border-b-0">
                {prozent(gesamt.mitAngebot, gesamt.anfragen)}
              </Td>
              <Td zahl className="border-b-0">
                {gesamt.gewonnen}
              </Td>
              <Td zahl className="border-b-0">
                {prozent(gesamt.gewonnen, gesamt.gewonnen + gesamt.verloren)}
              </Td>
            </tr>
          )}
        </tbody>
      </Tabelle>
      <p className="border-t border-linie px-5 py-3 text-sm text-grau">
        Gezählt werden offene Anfragen und alle, die in den letzten {BRETT_TAGE} Tagen gewonnen oder verloren wurden. Gewinnquote: gewonnen von allen
        entschiedenen.
      </p>
    </Karte>
  )
}
