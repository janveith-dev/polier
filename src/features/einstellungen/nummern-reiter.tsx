import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Karte, Laden, Meldung } from '#/components/ui/bausteine'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { nummernkreiseAbfrage, nummerVorschau, useNummernkreisSpeichern, wirksameNaechste, type NummernArt, type Nummernkreis } from './abfragen'

const ARTEN: Record<NummernArt, { titel: string; text: string }> = {
  kunde: { titel: 'Kundennummern', text: 'Vergeben beim Anlegen eines Kunden.' },
  angebot: { titel: 'Angebotsnummern', text: 'Vergeben beim Anlegen eines Angebots.' },
  auftrag: { titel: 'Auftragsnummern', text: 'Vergeben, sobald aus einem Angebot ein Auftrag wird.' },
  rechnung: { titel: 'Rechnungsnummern', text: 'Vergeben beim Festschreiben. Stornorechnungen laufen im selben Kreis.' },
  bestellung: { titel: 'Bestellnummern', text: 'Vergeben beim Anlegen einer Bestellung.' },
}
const REIHENFOLGE: NummernArt[] = ['kunde', 'angebot', 'auftrag', 'rechnung', 'bestellung']

function KreisFormular({ kreis }: { kreis: Nummernkreis }) {
  const speichern = useNummernkreisSpeichern()
  const jahr = new Date().getFullYear()
  const bisher = wirksameNaechste(kreis, jahr)
  const [praefix, setPraefix] = useState(kreis.praefix)
  const [mitJahr, setMitJahr] = useState(kreis.mit_jahr)
  const [stellen, setStellen] = useState(String(kreis.stellen))
  const [naechste, setNaechste] = useState(String(bisher))
  const [fehler, setFehler] = useState<string | null>(null)
  const art = ARTEN[kreis.art as NummernArt]

  const stellenZahl = Number(stellen)
  const naechsteZahl = Number(naechste)
  const gueltig = Number.isInteger(stellenZahl) && stellenZahl >= 1 && stellenZahl <= 8 && Number.isInteger(naechsteZahl) && naechsteZahl >= 1
  const geaendert = praefix.trim() !== kreis.praefix || mitJahr !== kreis.mit_jahr || stellenZahl !== kreis.stellen || naechsteZahl !== bisher

  function absenden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    const p = praefix.trim()
    if (!/^[A-Za-z0-9ÄÖÜäöü]{1,8}$/.test(p)) return setFehler('Das Präfix besteht aus 1 bis 8 Buchstaben oder Ziffern.')
    if (!Number.isInteger(stellenZahl) || stellenZahl < 1 || stellenZahl > 8) return setFehler('Stellen: 1 bis 8.')
    if (!Number.isInteger(naechsteZahl) || naechsteZahl < 1) return setFehler('Die nächste Nummer ist eine ganze Zahl ab 1.')
    // Nur vorwärts: Eine kleinere Zahl würde bereits vergebene Nummern doppelt erzeugen.
    if (naechsteZahl < bisher) return setFehler(`Die nächste Nummer lässt sich nur erhöhen. Aktuell steht der Zähler bei ${bisher}.`)
    speichern.mutate(
      {
        kreis,
        // Bei Kreisen mit Jahr gilt der Zähler für das laufende Jahr.
        werte: { praefix: p, mit_jahr: mitJahr, stellen: stellenZahl, naechste: naechsteZahl, jahr: mitJahr ? jahr : kreis.jahr },
      },
      { onSuccess: () => toast.success(`${art.titel} gespeichert`), onError: (err) => setFehler(err.message) },
    )
  }

  return (
    <Karte className="p-5">
      <form onSubmit={absenden} noValidate>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div>
            <h3>{art.titel}</h3>
            <p className="text-grau">{art.text}</p>
          </div>
          <div className="text-right max-sm:text-left">
            <div className="eyebrow">Nächste Nummer</div>
            <div className="zahl text-[19px] font-medium" data-testid={`vorschau-${kreis.art}`}>
              {gueltig ? nummerVorschau(praefix.trim() || '?', mitJahr, stellenZahl, naechsteZahl, jahr) : '–'}
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-4">
          <Feld label="Präfix">{(id) => <Eingabe id={id} value={praefix} maxLength={8} onChange={(e) => setPraefix(e.target.value)} />}</Feld>
          <Feld label="Stellen">
            {(id) => <Eingabe id={id} type="number" inputMode="numeric" min={1} max={8} step={1} value={stellen} onChange={(e) => setStellen(e.target.value)} />}
          </Feld>
          <Feld label="Zähler steht bei">
            {(id) => <Eingabe id={id} type="number" inputMode="numeric" min={bisher} step={1} className="zahl" value={naechste} onChange={(e) => setNaechste(e.target.value)} />}
          </Feld>
          <label className="flex items-center gap-2.5 self-end pb-2">
            <input type="checkbox" className="h-4 w-4 accent-signal" checked={mitJahr} onChange={(e) => setMitJahr(e.target.checked)} />
            <span className="font-semibold">Mit Jahr</span>
          </label>
        </div>
        {mitJahr && <p className="mt-2 text-sm text-grau">Mit Jahr beginnt der Zähler in jedem neuen Jahr wieder bei 1.</p>}
        {fehler && (
          <Meldung variante="fehler" className="mt-3">
            {fehler}
          </Meldung>
        )}
        <div className="mt-4 flex justify-end">
          <Knopf type="submit" variante="sekundaer" laedt={speichern.isPending} disabled={!geaendert}>
            Speichern
          </Knopf>
        </div>
      </form>
    </Karte>
  )
}

export function NummernReiter() {
  const { data: kreise, isPending } = useQuery(nummernkreiseAbfrage)
  if (isPending) return <Laden />
  const sortiert = REIHENFOLGE.map((art) => kreise?.find((k) => k.art === art)).filter((k): k is Nummernkreis => Boolean(k))
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Meldung variante="stahl">
        <strong>Rechnungsnummern müssen fortlaufend und einmalig sein.</strong> Polier vergibt sie erst beim Festschreiben, deshalb entstehen keine Lücken. Den
        Zähler kannst du nur erhöhen, zum Beispiel wenn du aus einem anderen Programm umziehst und dort schon Nummern vergeben hast.
      </Meldung>
      {sortiert.map((k) => (
        // Nach dem Speichern mit frischen Werten neu aufbauen
        <KreisFormular key={`${k.art}-${k.praefix}-${k.mit_jahr}-${k.stellen}-${k.naechste}-${k.jahr}`} kreis={k} />
      ))}
    </div>
  )
}
