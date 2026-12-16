import { useState } from 'react'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { useProjektseiteSpeichern, type Projektseite } from './abfragen'

/** Was der Kunde auf der Projektseite sieht: Nachricht, Einsätze, Unterlagen. */
export function ProjektseiteDialog({ seite, offen, onOffen }: { seite: Projektseite; offen: boolean; onOffen: (o: boolean) => void }) {
  const speichern = useProjektseiteSpeichern(seite.auftrag_id)
  const [hinweis, setHinweis] = useState(seite.hinweis ?? '')
  const [termine, setTermine] = useState(seite.termine_zeigen)
  const [unterlagen, setUnterlagen] = useState(seite.unterlagen_zeigen)
  const [meldung, setMeldung] = useState<string | null>(null)

  function absenden(e: React.FormEvent) {
    e.preventDefault()
    setMeldung(null)
    speichern.mutate(
      { hinweis: hinweis.trim() || null, termine_zeigen: termine, unterlagen_zeigen: unterlagen },
      {
        onSuccess: () => {
          toast.success('Projektseite gespeichert')
          onOffen(false)
        },
        onError: (err) => setMeldung(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Projektseite" beschreibung="Das sieht der Kunde über seinen Link, mit „Sie“ angesprochen. Änderungen gelten sofort.">
      <form onSubmit={absenden} noValidate className="flex flex-col gap-4">
        <Feld label="Nachricht an den Kunden" hinweis="Steht oben auf der Seite. Zum Beispiel, was bis zum ersten Tag vorbereitet sein soll.">
          {(id) => <Textfeld id={id} rows={4} maxLength={2000} value={hinweis} onChange={(e) => setHinweis(e.target.value)} />}
        </Feld>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Was der Kunde zusätzlich sieht</legend>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={termine} onChange={(e) => setTermine(e.target.checked)} />
            <span>
              <span className="font-semibold">Termine</span>
              <span className="block text-sm text-grau">
                Geplanter Beginn und geplantes Ende des Auftrags, dazu Tag und Uhrzeit der kommenden Einsätze aus der Plantafel. Titel, Notizen und wer kommt, bleiben bei dir.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={unterlagen} onChange={(e) => setUnterlagen(e.target.checked)} />
            <span>
              <span className="font-semibold">Unterlagen</span>
              <span className="block text-sm text-grau">Verweist auf Angebot, Rechnungen und Abschlussbericht dieses Auftrags, soweit es dafür schon einen gültigen Kundenlink gibt.</span>
            </span>
          </label>
          {unterlagen && (
            <Meldung variante="hinweis">
              <strong>Angebot und Rechnungen zeigen Preise.</strong> Wer den Link zur Projektseite hat, kommt damit auch an diese Belege. Gib ihn nur an den Auftraggeber.
            </Meldung>
          )}
        </fieldset>

        {meldung && <Meldung variante="fehler">{meldung}</Meldung>}
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={speichern.isPending}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
