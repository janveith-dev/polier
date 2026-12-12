import { MonatsSaeulen } from '#/components/ui/monats-saeulen'
import { euro } from '#/lib/geld'

interface Monat {
  monat: string
  netto_cents: number
}

/** Netto-Umsatz je Monat als Säulen. Achse in ganzen Euro. */
export function UmsatzDiagramm({ daten }: { daten: Monat[] }) {
  return (
    <MonatsSaeulen
      was="Umsatz netto"
      daten={daten.map((d) => ({ monat: d.monat, wert: d.netto_cents / 100 }))}
      text={(wert) => euro(Math.round(wert * 100))}
      kurz={(wert) =>
        `${Math.round(wert)
          .toString()
          .replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`
      }
    />
  )
}
