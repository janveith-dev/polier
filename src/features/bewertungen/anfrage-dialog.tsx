import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Copy, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { kundenAuswahlAbfrage } from '#/features/kunden/abfragen'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { kopieren } from '#/lib/kopieren'
import { kundenAuftraegeAbfrage, useBewertungAnfragen } from './abfragen'

/** Bewertung anfragen: Kunde, auf Wunsch ein Auftrag. Der Link landet in der Zwischenablage; von hier geht er auch gleich als Nachricht raus. */
export function BewertungAnfrageDialog({ offen, onOffen }: { offen: boolean; onOffen: (offen: boolean) => void }) {
  const { data: kunden = [] } = useQuery(kundenAuswahlAbfrage)
  const [kundeId, setKundeId] = useState('')
  const [auftragId, setAuftragId] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const [kopiert, setKopiert] = useState(false)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)
  const auftraege = useQuery(kundenAuftraegeAbfrage(kundeId || null))
  const anfragen = useBewertungAnfragen()

  function schliessen(neu: boolean) {
    onOffen(neu)
    if (!neu) {
      setKundeId('')
      setAuftragId('')
      setLink(null)
      setKopiert(false)
      anfragen.reset()
    }
  }

  // Die Nachricht übernimmt: Dieser Dialog geht zu, der Entwurf mit dem Link auf.
  function schreiben() {
    if (!link) return
    setNachricht({ kundeId, anlass: 'bewertung', link, titel: auftraege.data?.find((a) => a.id === auftragId)?.titel, verlauf: { auftrag_id: auftragId || null } })
    schliessen(false)
  }

  function absenden(e: React.FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!kundeId) return
    anfragen.mutate(
      { kundeId, auftragId: auftragId || null },
      {
        onSuccess: async (url) => {
          setLink(url)
          const ok = await kopieren(url)
          setKopiert(ok)
          if (ok) toast.success('Link zur Bewertung kopiert')
        },
      },
    )
  }

  return (
    <>
    <Dialog offen={offen} onOffen={schliessen} titel="Bewertung anfragen" beschreibung="Der Kunde bekommt einen Link, ohne Konto. Du schickst ihn per E-Mail oder Messenger." breite="schmal">
      {link ? (
        <div className="flex flex-col gap-3">
          <Meldung variante="erfolg">
            {kopiert ? 'Der Link ist in der Zwischenablage.' : 'Der Link ließ sich nicht automatisch kopieren. Kopiere ihn hier.'}
          </Meldung>
          <Feld label="Link">{(id) => <Eingabe id={id} readOnly value={link} onFocus={(e) => e.currentTarget.select()} />}</Feld>
          <DialogAktionen>
            <Knopf
              variante="sekundaer"
              onClick={async () => {
                const ok = await kopieren(link)
                setKopiert(ok)
                if (ok) toast.success('Link zur Bewertung kopiert')
                else toast.error('Der Link ließ sich nicht kopieren.')
              }}
            >
              {kopiert ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              Noch einmal kopieren
            </Knopf>
            <Knopf variante="sekundaer" onClick={() => schliessen(false)}>
              Fertig
            </Knopf>
            <Knopf onClick={schreiben}>
              <Mail className="h-4 w-4" />
              Dem Kunden schreiben
            </Knopf>
          </DialogAktionen>
        </div>
      ) : (
        <form onSubmit={absenden} noValidate className="flex flex-col gap-3.5">
          <Feld label="Kunde" pflicht>
            {(id) => (
              <Auswahl
                id={id}
                value={kundeId}
                onChange={(e) => {
                  setKundeId(e.target.value)
                  setAuftragId('')
                }}
              >
                <option value="">Kunde wählen</option>
                {kunden.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.anzeigename}
                    {k.ort ? ` · ${k.ort}` : ''}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          <Feld label="Auftrag" hinweis="Auf Wunsch. Der Kunde sieht den Titel des Auftrags auf der Seite.">
            {(id) => (
              <Auswahl id={id} value={auftragId} onChange={(e) => setAuftragId(e.target.value)} disabled={!kundeId}>
                <option value="">Ohne Auftrag</option>
                {(auftraege.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nummer} · {a.titel}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
          {anfragen.isError && <Meldung variante="fehler">{anfragen.error.message}</Meldung>}
          <DialogAktionen>
            <Knopf variante="sekundaer" onClick={() => schliessen(false)}>
              Abbrechen
            </Knopf>
            <Knopf type="submit" laedt={anfragen.isPending} disabled={!kundeId}>
              Link erzeugen und kopieren
            </Knopf>
          </DialogAktionen>
        </form>
      )}
    </Dialog>
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
    </>
  )
}
