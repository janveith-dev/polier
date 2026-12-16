import { Zap } from 'lucide-react'
import { flaeche, raumRechnen, type RaumMasse } from '#/features/aufmass/rechnen'
import { zeilenMenge, type ZeilenAngaben } from '#/features/aufmass/zeilen'
import { euro, menge as mengeText, zeilenSumme } from '#/lib/geld'

// Stilisierte Ansicht eines Raums im Aufmaß, komplett aus HTML und CSS. Rein
// dekorativ, deshalb für Screenreader ausgeblendet. Raum und Preise sind
// erfunden, gerechnet wird mit denselben Regeln wie in der App.

const RAUM: RaumMasse = {
  laenge_m: 5.2,
  breite_m: 4.1,
  hoehe_m: 2.5,
  zusatz_wand_m2: 0,
  zusatz_decke_m2: 0,
  abzuege: [
    { art: 'tuer', breite_m: 0.885, hoehe_m: 2.01, anzahl: 1 },
    { art: 'fenster', breite_m: 1.2, hoehe_m: 1.4, anzahl: 2 },
  ],
}

const LEISTUNGEN: (ZeilenAngaben & { kurztext: string; einheit: string; aus: string; preis_cents: number })[] = [
  { kurztext: 'Wände streichen, zweifach', einheit: 'm²', aus: 'Wandfläche', quelle: 'wand', anzahl: 1, formel: null, preis_cents: 1250 },
  { kurztext: 'Decke streichen, zweifach', einheit: 'm²', aus: 'Deckenfläche', quelle: 'decke', anzahl: 1, formel: null, preis_cents: 1400 },
  { kurztext: 'Tür lackieren, beidseitig', einheit: 'Stk', aus: 'Anzahl Türen', quelle: 'tueren', anzahl: 1, formel: null, preis_cents: 14500 },
]

export function AufmassAnsicht() {
  const ergebnis = raumRechnen(RAUM)
  const zeilen = LEISTUNGEN.map((l) => ({ ...l, menge: zeilenMenge(l, RAUM, ergebnis).menge }))
  const netto = zeilen.reduce((s, z) => s + zeilenSumme(z.menge, z.preis_cents, 0), 0)
  const mass = (label: string, wert: number) => (
    <div className="min-w-0 rounded-knopf border border-linie-stark bg-white px-2.5 py-1.5">
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-grau">{label}</div>
      <div className="zahl text-right text-[14px]">{mengeText(wert)}</div>
    </div>
  )
  const feld = (label: string, wert: string, zusatz?: string) => (
    <div>
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-grau">{label}</div>
      <div className="zahl text-[14px] font-medium">{wert}</div>
      {zusatz && <div className="zahl hidden whitespace-nowrap text-[10.5px] text-grau min-[430px]:block">{zusatz}</div>}
    </div>
  )

  return (
    <figure className="mx-auto w-full max-w-[420px]">
      <div aria-hidden className="overflow-hidden rounded-karte border border-white/10 bg-beton text-graphit shadow-[0_30px_80px_-30px_rgb(0_0_0/0.7)]">
        <div className="masskante !h-1" />
        <div className="p-3.5">
          <div className="overflow-hidden rounded-karte border border-linie bg-white">
            <div className="flex items-center gap-2 border-b border-linie px-3.5 py-2.5">
              <span className="zahl flex h-6 w-6 items-center justify-center rounded-full bg-graphit text-[11px] font-medium text-white">1</span>
              <span className="text-[15px] font-semibold">Wohnzimmer</span>
            </div>
            <div className="grid grid-cols-3 gap-2 px-3.5 pt-3">
              {mass('Länge m', RAUM.laenge_m)}
              {mass('Breite m', RAUM.breite_m)}
              {mass('Höhe m', RAUM.hoehe_m)}
            </div>
            <p className="zahl px-3.5 pt-2 text-[11.5px] text-grau">1 × Tür 0,885 × 2,01 · 2 × Fenster 1,2 × 1,4</p>
            <div className="mt-3 grid grid-cols-4 gap-2 border-y border-linie bg-beton/60 px-3.5 py-2.5">
              {feld('Wand', `${flaeche(ergebnis.wand)} m²`, `${flaeche(ergebnis.wand_brutto)} − ${flaeche(ergebnis.abzug)}`)}
              {feld('Decke', `${flaeche(ergebnis.decke)} m²`)}
              {feld('Boden', `${flaeche(ergebnis.boden)} m²`)}
              {feld('Umfang', `${flaeche(ergebnis.umfang)} m`)}
            </div>
            <div className="px-3.5 py-3">
              <div className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-grau">Leistungen</div>
              <ul className="mt-1.5 flex flex-col divide-y divide-linie">
                {zeilen.map((z) => (
                  <li key={z.kurztext} className="flex items-baseline gap-2 py-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{z.kurztext}</span>
                      <span className="block text-[11.5px] text-grau">Menge aus {z.aus}</span>
                    </span>
                    <span className="zahl whitespace-nowrap text-[13.5px] font-medium">
                      {mengeText(z.menge)} {z.einheit}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3 rounded-karte bg-graphit px-3.5 py-3 text-white">
            <span className="flex h-8 items-center gap-1.5 rounded-knopf bg-signal px-3 text-[13px] font-semibold">
              <Zap className="h-3.5 w-3.5" />
              Blitzangebot
            </span>
            <span className="ml-auto text-right">
              <span className="block text-[10px] uppercase tracking-[0.12em] text-white/60">{zeilen.length} Positionen</span>
              <span className="zahl block text-[15px] font-medium">{euro(netto)} netto</span>
            </span>
          </div>
        </div>
      </div>
      <figcaption className="sr-only">
        Beispiel aus dem Aufmaß: Ein Wohnzimmer mit 5,20 mal 4,10 Metern und 2,50 Metern Höhe ergibt {flaeche(ergebnis.wand)} Quadratmeter Wand und {flaeche(ergebnis.decke)} Quadratmeter Decke. Daraus
        entstehen drei Positionen für das Angebot.
      </figcaption>
    </figure>
  )
}
