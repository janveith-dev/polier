import { useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Karte, Laden, Meldung } from '#/components/ui/bausteine'
import { BetragEingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { kostensaetzeAbfrage, useKostensatzSetzen } from '#/features/nachkalkulation/abfragen'
import { betrag, euro } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'

const STANDARD = '__standard'

/** Kostensätze: was eine Arbeitsstunde den Betrieb kostet. Sieht und pflegt nur der Inhaber. */
export function KostenReiter() {
  const { betrieb, abo } = useKontext()
  const { data: saetze, isPending } = useQuery(kostensaetzeAbfrage)
  const { data: mitarbeiter = [] } = useQuery(mitarbeiterAbfrage)
  const setzen = useKostensatzSetzen()
  const [werte, setWerte] = useState<Record<string, number | null>>({})
  const [laedt, setLaedt] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const gespeichert = (schluessel: string): number | null =>
    saetze?.find((s) => (schluessel === STANDARD ? s.mitarbeiter_id === null : s.mitarbeiter_id === schluessel))?.kostensatz_cents ?? null

  // Nach dem Laden und nach jedem Speichern mit dem Stand der Datenbank beginnen.
  useEffect(() => {
    if (!saetze) return
    const start: Record<string, number | null> = { [STANDARD]: null }
    for (const s of saetze) start[s.mitarbeiter_id ?? STANDARD] = s.kostensatz_cents
    setWerte(start)
  }, [saetze])

  if (isPending) return <Laden />

  const aktive = mitarbeiter.filter((m) => m.aktiv)
  const schluessel = [STANDARD, ...aktive.map((m) => m.id)]
  const geaendert = schluessel.filter((k) => (werte[k] ?? null) !== gespeichert(k))
  const standard = werte[STANDARD] ?? null

  async function absenden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    setLaedt(true)
    try {
      for (const k of geaendert) await setzen.mutateAsync({ mitarbeiterId: k === STANDARD ? null : k, cents: werte[k] ?? null })
      toast.success('Kostensätze gespeichert')
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    } finally {
      setLaedt(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Meldung variante="stahl">
        <strong>Der Kostensatz ist, was dich eine Arbeitsstunde kostet:</strong> Bruttolohn plus Lohnnebenkosten, umgelegt auf die Stunden, die wirklich auf
        Baustellen laufen. Nicht der Verrechnungssatz, den der Kunde zahlt (bei dir {euro(betrieb.stundensatz_cents)}). Mit dem Kostensatz bewertet Polier die
        erfassten Stunden in der Nachkalkulation. Die Sätze siehst nur du; das Büro bekommt die Summe je Auftrag.
      </Meldung>
      <Karte className="p-5">
        <form onSubmit={absenden} noValidate>
          <h3>Standard für den Betrieb</h3>
          <p className="text-grau">Gilt für alle, bei denen unten nichts steht.</p>
          <div className="mt-3 max-w-[220px]">
            <Feld label="Kosten je Stunde">
              {(id) => <BetragEingabe id={id} wert={standard} onWert={(w) => setWerte((alt) => ({ ...alt, [STANDARD]: w }))} placeholder="z. B. 38,00" disabled={!abo.schreibbar} />}
            </Feld>
          </div>

          <h3 className="mt-6">Je Mitarbeiter</h3>
          <p className="text-grau">Nur eintragen, wenn jemand deutlich mehr oder weniger kostet als der Standard.</p>
          <ul className="mt-3 divide-y divide-linie border-y border-linie">
            {aktive.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-4 py-2.5">
                <label htmlFor={`satz-${m.id}`} className="min-w-0 break-words font-semibold">
                  {name(m)}
                </label>
                <BetragEingabe
                  id={`satz-${m.id}`}
                  className="w-32 shrink-0"
                  wert={werte[m.id] ?? null}
                  onWert={(w) => setWerte((alt) => ({ ...alt, [m.id]: w }))}
                  placeholder={standard !== null ? betrag(standard) : 'Standard'}
                  disabled={!abo.schreibbar}
                />
              </li>
            ))}
          </ul>
          {fehler && (
            <Meldung variante="fehler" className="mt-3">
              {fehler}
            </Meldung>
          )}
          <div className="mt-4 flex justify-end">
            <Knopf type="submit" laedt={laedt} disabled={geaendert.length === 0 || !abo.schreibbar}>
              Speichern
            </Knopf>
          </div>
        </form>
      </Karte>
    </div>
  )
}
