import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Karte, KartenKopf } from '#/components/ui/bausteine'
import { Dialog } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Formular, type FeldDef } from '#/components/formular'
import { eigeneFelderAbfrage, useFeldwerteSpeichern } from './abfragen'
import { felderDesBereichs, optionenVon, wertAnzeigen, werteLesen, werteZusammenfuehren, type FeldBereich, type FeldTyp } from './felder'

type Eingaben = Record<string, unknown>

/**
 * „Weitere Angaben“: die eigenen Felder des Betriebs an einem Kunden, Objekt
 * oder Auftrag. Ohne angelegte Felder ist die Karte nicht da.
 */
export function EigeneFelderKarte({ bereich, id, werte, darfAendern, className }: { bereich: FeldBereich; id: string; werte: unknown; darfAendern: boolean; className?: string }) {
  const { data: alle = [] } = useQuery(eigeneFelderAbfrage)
  const speichern = useFeldwerteSpeichern(bereich, id)
  const [offen, setOffen] = useState(false)
  const felder = felderDesBereichs(alle, bereich)
  if (felder.length === 0) return null

  const gespeichert = werteLesen(werte)
  const maske: FeldDef<Eingaben>[] = felder.map((f) => {
    const basis = { name: f.schluessel, label: f.bezeichnung, hinweis: f.hilfe ?? undefined }
    switch (f.typ as FeldTyp) {
      case 'zahl':
        return { ...basis, art: 'zahl' }
      case 'datum':
        return { ...basis, art: 'datum' }
      case 'ja_nein':
        return { ...basis, art: 'auswahl', optionen: [{ wert: 'ja', label: 'Ja' }, { wert: 'nein', label: 'Nein' }] }
      case 'auswahl': {
        // Ein gespeicherter Wert, den es in der Auswahl nicht mehr gibt, bleibt wählbar, bis er ersetzt wird.
        const alt = gespeichert[f.schluessel]
        const optionen = optionenVon(f)
        return { ...basis, art: 'auswahl', optionen: [...optionen, ...(typeof alt === 'string' && !optionen.includes(alt) ? [alt] : [])].map((o) => ({ wert: o, label: o })) }
      }
      default:
        return { ...basis, art: 'text', spalten: 2 }
    }
  })
  const start: Eingaben = Object.fromEntries(
    felder.map((f) => {
      const w = gespeichert[f.schluessel] ?? null
      return [f.schluessel, f.typ === 'ja_nein' ? (w === true ? 'ja' : w === false ? 'nein' : null) : w]
    }),
  )

  return (
    <Karte className={className}>
      <KartenKopf
        titel="Weitere Angaben"
        aktion={
          darfAendern && (
            <Knopf variante="still" groesse="klein" onClick={() => setOffen(true)} aria-label="Weitere Angaben bearbeiten">
              <Pencil className="h-4 w-4" />
              Bearbeiten
            </Knopf>
          )
        }
      />
      <div className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
        {felder.map((f) => (
          <Angabe key={f.id} label={f.bezeichnung}>
            {wertAnzeigen(f, gespeichert[f.schluessel])}
          </Angabe>
        ))}
      </div>

      <Dialog offen={offen} onOffen={setOffen} titel="Weitere Angaben">
        <Formular<Eingaben>
          key={offen ? 'offen' : 'zu'}
          felder={maske}
          start={start}
          absenden="Speichern"
          onAbbrechen={() => setOffen(false)}
          onAbsenden={async (eingaben) => {
            // Eine alte Auswahl, die es nicht mehr gibt, soll beim Speichern anderer Felder nicht verloren gehen.
            const mitAlten = felder.map((f) => {
              const alt = gespeichert[f.schluessel]
              return f.typ === 'auswahl' && typeof alt === 'string' && eingaben[f.schluessel] === alt ? { ...f, optionen: [...optionenVon(f), alt] } : f
            })
            await speichern.mutateAsync(werteZusammenfuehren(werte, mitAlten, eingaben))
            toast.success('Angaben gespeichert')
            setOffen(false)
          }}
        />
      </Dialog>
    </Karte>
  )
}
