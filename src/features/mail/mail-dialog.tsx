import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Copy, Mail, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Dialog } from '#/components/ui/dialog'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf, knopfKlassen } from '#/components/ui/knopf'
import { mailtoLink } from '#/features/nachrichten/nachricht'
import { istBuero, useKontext } from '#/lib/kontext'
import { kopieren } from '#/lib/kopieren'
import { mailBereitAbfrage, useMailSenden } from './abfragen'
import type { MailEingabe } from './versand'

/**
 * Eine fertig vorbereitete E-Mail, die nicht an einen Kunden geht (etwa die
 * Bestellung an den Lieferanten): ansehen, ändern, abschicken. Verschickt
 * Polier nicht selbst, bleibt das Mailprogramm.
 */
export function MailDialog({
  vorschlag,
  titel,
  hinweis,
  onZu,
  onGesendet,
}: {
  vorschlag: MailEingabe | null
  titel: string
  /** Was nach dem Senden außerdem passiert, in einem Satz. Steht nur da, wenn Polier verschickt. */
  hinweis?: string
  onZu: () => void
  /** Läuft, wenn der Mailserver die Mail angenommen hat. Die Meldung dazu zeigt der Aufrufer. */
  onGesendet?: (an: string) => void | Promise<void>
}) {
  return (
    <Dialog offen={vorschlag !== null} onOffen={(offen) => !offen && onZu()} titel={titel} beschreibung={vorschlag?.anName ? `Empfänger: ${vorschlag.anName}` : undefined}>
      {vorschlag && <Entwurf vorschlag={vorschlag} hinweis={hinweis} onZu={onZu} onGesendet={onGesendet} />}
    </Dialog>
  )
}

function Entwurf({
  vorschlag,
  hinweis,
  onZu,
  onGesendet,
}: {
  vorschlag: MailEingabe
  hinweis?: string
  onZu: () => void
  onGesendet?: (an: string) => void | Promise<void>
}) {
  const { betrieb, mitarbeiter, abo } = useKontext()
  const bereit = useQuery(mailBereitAbfrage)
  const senden = useMailSenden()
  const [nachDemSenden, setNachDemSenden] = useState(false)
  // Polier verschickt nur fürs Büro und nicht im Lesemodus; die Datenbank prüft dasselbe.
  const polierSendet = bereit.data === true && istBuero(mitarbeiter.rolle) && abo.schreibbar
  const [an, setAn] = useState(vorschlag.an)
  const [betreff, setBetreff] = useState(vorschlag.betreff)
  const [text, setText] = useState(vorschlag.text)

  const adresse = an.trim()
  const leer = text.trim() === ''
  const mail = mailtoLink(adresse, betreff, text)
  const antwortAn = betrieb.email?.trim() ?? ''
  const laeuft = senden.isPending || nachDemSenden

  async function abschicken() {
    try {
      const ergebnis = await senden.mutateAsync({ ...vorschlag, an: adresse, betreff, text })
      if (ergebnis.status === 'fehlgeschlagen') {
        toast.error(`Nicht gesendet: ${ergebnis.fehler}`)
        return
      }
      if (onGesendet) {
        setNachDemSenden(true)
        await onGesendet(adresse)
      } else toast.success(`E-Mail an ${adresse} gesendet`)
      onZu()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
    } finally {
      setNachDemSenden(false)
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      <Feld label="An">{(id) => <Eingabe id={id} type="email" inputMode="email" autoComplete="off" value={an} onChange={(e) => setAn(e.target.value)} />}</Feld>
      <Feld label="Betreff">{(id) => <Eingabe id={id} value={betreff} onChange={(e) => setBetreff(e.target.value)} />}</Feld>
      <Feld label="Nachricht">{(id) => <Textfeld id={id} rows={12} value={text} onChange={(e) => setText(e.target.value)} />}</Feld>

      {polierSendet && antwortAn === '' && (
        <Meldung variante="hinweis">
          Damit Polier für dich verschickt, fehlt die E-Mail-Adresse deines Betriebs. An sie gehen die Antworten.{' '}
          <Link to="/einstellungen" className="font-semibold underline">
            Zu den Einstellungen
          </Link>
        </Meldung>
      )}

      <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {polierSendet && (
          <Knopf onClick={() => void abschicken()} laedt={laeuft} disabled={!mail || leer || betreff.trim() === '' || antwortAn === ''}>
            <Send className="h-4 w-4" />
            Senden
          </Knopf>
        )}
        {mail && !leer ? (
          <a href={mail} onClick={onZu} className={knopfKlassen(polierSendet ? 'sekundaer' : 'primaer')}>
            <Mail className="h-4 w-4" />
            Im Mailprogramm öffnen
          </a>
        ) : (
          <Knopf variante={polierSendet ? 'sekundaer' : 'primaer'} disabled>
            <Mail className="h-4 w-4" />
            Im Mailprogramm öffnen
          </Knopf>
        )}
        <Knopf
          variante="sekundaer"
          disabled={leer}
          onClick={() => void kopieren(text).then((ok) => (ok ? toast.success('Text kopiert') : toast.error('Kopieren hat nicht geklappt.')))}
        >
          <Copy className="h-4 w-4" />
          Text kopieren
        </Knopf>
      </div>
      <p className="text-sm text-grau">
        {!mail && 'Das ist keine vollständige E-Mail-Adresse. '}
        {polierSendet
          ? `„Senden“ verschickt die E-Mail gleich aus Polier, im Namen von ${betrieb.name}. Antworten kommen an ${antwortAn || 'die Adresse deines Betriebs'}.${hinweis ? ` ${hinweis}` : ''}`
          : 'Polier verschickt hier nichts selbst: Die Nachricht öffnet sich in deinem Mailprogramm, abgeschickt wird dort.'}
      </p>
    </div>
  )
}
