import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Copy, Mail, MessageCircle, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Laden, Meldung } from '#/components/ui/bausteine'
import { Dialog } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf, knopfKlassen } from '#/components/ui/knopf'
import { kundeAbfrage } from '#/features/kunden/abfragen'
import { mailBereitAbfrage, useMailSenden } from '#/features/mail/abfragen'
import { textbausteineAbfrage, type Textbaustein } from '#/features/textbausteine/abfragen'
import { datum, heuteInDeutschland, uhrzeit } from '#/lib/format'
import { euro } from '#/lib/geld'
import { istBuero, useKontext } from '#/lib/kontext'
import { kopieren } from '#/lib/kopieren'
import { daten, supabase, type Zeile } from '#/lib/supabase'
import {
  anredeKontakt,
  anredeZeile,
  betreffUndText,
  mailtoLink,
  passendeVorlagen,
  platzhalterFuellen,
  standardBetreff,
  standardText,
  startVorlage,
  verlaufText,
  whatsappLink,
  whatsappNummer,
  type NachrichtAnlass,
  type PlatzhalterWerte,
} from './nachricht'

/** Wozu geschrieben wird. Daraus kommen die Werte für die Platzhalter und der Platz im Verlauf. */
export interface NachrichtBezug {
  /** Leer bei einer Anfrage, zu der es noch keinen Kunden gibt. */
  kundeId: string | null
  /** Freier Kontakt einer Anfrage. Was hier steht, geht den Angaben beim Kunden vor. */
  kontakt?: { name?: string | null; email?: string | null; telefon?: string | null }
  anlass: NachrichtAnlass | null
  nummer?: string | null
  titel?: string | null
  betragCents?: number | null
  /** Angebot gültig bis, Rechnung fällig am, Wartung fällig am, Link gültig bis */
  datum?: string | null
  /** Beginn des geplanten Termins */
  termin?: string | null
  /** Adresse der Seite für den Kunden: Rechnung im Portal, Bewertung, Abschlussbericht, Projektseite */
  link?: string | null
  verlauf?: { anfrage_id?: string | null; angebot_id?: string | null; auftrag_id?: string | null; rechnung_id?: string | null }
  /**
   * Eine von Polier vorbereitete Nachricht als Vorlage mit Platzhaltern (erste
   * Zeile „Betreff: …“). Der Entwurf beginnt damit; die eigenen Vorlagen
   * bleiben wählbar.
   */
  vorschlag?: string | null
  /**
   * Die XRechnung zur Rechnung in `verlauf.rechnung_id`. Verschickt Polier
   * selbst, kann sie als Datei mitgehen.
   */
  erechnung?: string | null
}

/** Kennung des vorbereiteten Textes in der Auswahl der Vorlagen. Eigene Vorlagen haben eine UUID. */
const VORSCHLAG = 'vorschlag-von-polier'

export function NachrichtDialog({
  bezug,
  onZu,
  onVerschickt,
}: {
  bezug: NachrichtBezug | null
  onZu: () => void
  /** Läuft, wenn die Nachricht aus Polier gesendet oder ans Mailprogramm oder an WhatsApp übergeben wurde. */
  onVerschickt?: () => void
}) {
  const kundeId = bezug?.kundeId ?? null
  const kunde = useQuery({ ...kundeAbfrage(kundeId ?? ''), enabled: kundeId !== null })
  const empfaenger = kunde.data?.anzeigename ?? bezug?.kontakt?.name
  const bausteine = useQuery({ ...textbausteineAbfrage, enabled: bezug !== null })
  return (
    <Dialog
      offen={bezug !== null}
      onOffen={(offen) => !offen && onZu()}
      titel="Nachricht schreiben"
      beschreibung={empfaenger ? `Empfänger: ${empfaenger}` : undefined}
    >
      {bezug === null ? null : kunde.error || bausteine.error ? (
        <Meldung variante="fehler">{(kunde.error ?? bausteine.error)?.message}</Meldung>
      ) : (kundeId !== null && !kunde.data) || !bausteine.data ? (
        <Laden className="py-8" />
      ) : (
        <Entwurf key={`${bezug.kundeId}-${bezug.nummer ?? ''}-${bezug.titel ?? ''}`} bezug={bezug} kunde={kunde.data ?? null} bausteine={bausteine.data} onZu={onZu} onVerschickt={onVerschickt} />
      )}
    </Dialog>
  )
}

function Entwurf({
  bezug,
  kunde,
  bausteine,
  onZu,
  onVerschickt,
}: {
  bezug: NachrichtBezug
  kunde: Zeile<'kunden'> | null
  bausteine: Textbaustein[]
  onZu: () => void
  onVerschickt?: () => void
}) {
  const { betrieb, mitarbeiter, abo } = useKontext()
  const queryClient = useQueryClient()
  const bereit = useQuery(mailBereitAbfrage)
  const senden = useMailSenden()
  // Polier verschickt nur fürs Büro und nicht im Lesemodus; die Datenbank prüft dasselbe.
  const polierSendet = bereit.data === true && istBuero(mitarbeiter.rolle) && abo.schreibbar
  const vorlagen = passendeVorlagen(bausteine, bezug.anlass)
  const ich = `${mitarbeiter.vorname} ${mitarbeiter.nachname}`.trim()
  const werte: PlatzhalterWerte = {
    anrede: kunde ? anredeZeile(kunde) : anredeKontakt(bezug.kontakt?.name),
    name: kunde?.anzeigename ?? bezug.kontakt?.name,
    nummer: bezug.nummer,
    titel: bezug.titel,
    betrag: bezug.betragCents == null ? null : euro(bezug.betragCents),
    datum: bezug.datum ? datum(bezug.datum) : null,
    termin: bezug.termin ? `${datum(bezug.termin)} um ${uhrzeit(bezug.termin)} Uhr` : null,
    link: bezug.link,
    betrieb: betrieb.name,
    telefon: betrieb.telefon,
    ich,
  }

  const vorschlag = bezug.vorschlag?.trim() ? bezug.vorschlag : null

  function ausVorlage(id: string): { betreff: string; text: string } {
    const vorlage = id === VORSCHLAG && vorschlag ? { text: vorschlag } : vorlagen.find((v) => v.id === id)
    if (!vorlage) return { betreff: standardBetreff(bezug.anlass, werte), text: standardText(bezug.anlass, werte, !!bezug.datum && bezug.datum >= heuteInDeutschland()) }
    const teile = betreffUndText(vorlage.text)
    return {
      betreff: teile.betreff ? platzhalterFuellen(teile.betreff, werte).text : standardBetreff(bezug.anlass, werte),
      text: platzhalterFuellen(teile.text, werte).text,
    }
  }

  const gehtAuf = (v: Textbaustein) => platzhalterFuellen(v.text, werte).offen.length === 0
  const start = vorschlag ? VORSCHLAG : startVorlage(vorlagen, bezug.anlass, bezug.link, gehtAuf)
  const [vorlageId, setVorlageId] = useState(start)
  const [nachricht, setNachricht] = useState(() => ausVorlage(start))
  const [festhalten, setFesthalten] = useState(true)
  // Privatkunden brauchen die E-Rechnung in aller Regel nicht; Firmen und Behörden lesen sie ein.
  const [anhaengen, setAnhaengen] = useState(kunde?.art !== 'privat')
  const mitERechnung = polierSendet && !!bezug.erechnung && !!bezug.verlauf?.rechnung_id

  // Was jetzt noch in Klammern steht und bekannt ist, hat keinen Wert bekommen.
  const offen = [...new Set([...platzhalterFuellen(nachricht.text, {}).offen, ...platzhalterFuellen(nachricht.betreff, {}).offen])]
  const leer = nachricht.text.trim() === ''
  const adresse = (bezug.kontakt?.email ?? kunde?.email ?? '').trim()
  const mail = mailtoLink(adresse, nachricht.betreff, nachricht.text)
  const nummer = whatsappNummer(bezug.kontakt?.telefon) ?? whatsappNummer(kunde?.mobil) ?? whatsappNummer(kunde?.telefon)

  const eintragen = useMutation({
    mutationFn: async (kanal: 'email' | 'whatsapp') =>
      daten(
        await supabase
          .from('aktivitaeten')
          .insert({
            ...bezug.verlauf,
            kunde_id: bezug.kundeId,
            art: kanal,
            text: verlaufText(kanal, kanal === 'email' ? adresse : `+${nummer}`, nachricht.betreff, nachricht.text),
          })
          .select('id'),
      ),
    onSuccess: () => {
      toast.success('Im Verlauf festgehalten')
      void queryClient.invalidateQueries({ queryKey: ['verlauf'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard', 'aktivitaeten'] })
    },
    onError: (e) => toast.error(`Nicht im Verlauf festgehalten: ${e.message}`),
  })

  async function abschicken() {
    try {
      const ergebnis = await senden.mutateAsync({
        an: adresse,
        anName: kunde?.anzeigename ?? bezug.kontakt?.name,
        betreff: nachricht.betreff,
        text: nachricht.text,
        anlass: bezug.anlass,
        kundeId: bezug.kundeId,
        anfrageId: bezug.verlauf?.anfrage_id,
        angebotId: bezug.verlauf?.angebot_id,
        auftragId: bezug.verlauf?.auftrag_id,
        rechnungId: bezug.verlauf?.rechnung_id,
        erechnung: mitERechnung && anhaengen ? bezug.erechnung : null,
      })
      if (ergebnis.status === 'fehlgeschlagen') {
        toast.error(`Nicht gesendet: ${ergebnis.fehler}`)
        return
      }
      toast.success(mitERechnung && anhaengen ? `E-Mail mit E-Rechnung an ${adresse} gesendet` : `E-Mail an ${adresse} gesendet`)
      onVerschickt?.()
      onZu()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
    }
  }

  // Der Link öffnet sich von selbst; hier kommt nur der Eintrag dazu.
  function geoeffnet(kanal: 'email' | 'whatsapp') {
    if (festhalten) eintragen.mutate(kanal)
    onVerschickt?.()
    onZu()
  }

  return (
    <div className="flex flex-col gap-3.5">
      {vorlagen.length > 0 || vorschlag ? (
        <Feld label="Vorlage">
          {(id) => (
            <Auswahl
              id={id}
              value={vorlageId}
              onChange={(e) => {
                setVorlageId(e.target.value)
                setNachricht(ausVorlage(e.target.value))
              }}
            >
              {vorschlag && <option value={VORSCHLAG}>Vorschlag von Polier</option>}
              {vorlagen.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.titel}
                </option>
              ))}
              <option value="">Ohne Vorlage</option>
            </Auswahl>
          )}
        </Feld>
      ) : (
        <p className="text-sm text-grau">Noch keine Vorlage für Nachrichten. Angelegt werden sie in den Einstellungen unter Textbausteine.</p>
      )}
      <Feld label="Betreff" hinweis="Nur für die E-Mail.">
        {(id) => <Eingabe id={id} value={nachricht.betreff} onChange={(e) => setNachricht((alt) => ({ ...alt, betreff: e.target.value }))} />}
      </Feld>
      <Feld label="Nachricht">
        {(id) => <Textfeld id={id} rows={10} value={nachricht.text} onChange={(e) => setNachricht((alt) => ({ ...alt, text: e.target.value }))} />}
      </Feld>
      {offen.length > 0 && (
        <Meldung variante="hinweis">
          Ohne Wert geblieben: {offen.map((p) => `{${p}}`).join(', ')}. Ergänz die Stelle im Text, bevor du abschickst.
          {polierSendet && ' Solange sie offen ist, verschickt Polier die Nachricht nicht.'}
        </Meldung>
      )}
      <label className="flex items-start gap-2.5">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={festhalten} onChange={(e) => setFesthalten(e.target.checked)} />
        <span>
          <span className="font-semibold">Im Verlauf festhalten</span>
          <span className="block text-sm text-grau">
            Empfänger und Text stehen danach {kunde ? 'beim Kunden und am Vorgang' : 'am Vorgang'}.{polierSendet && ' Was Polier selbst verschickt, steht immer dort.'}
          </span>
        </span>
      </label>

      {mitERechnung && (
        <label className="flex items-start gap-2.5">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={anhaengen} onChange={(e) => setAnhaengen(e.target.checked)} />
          <span>
            <span className="font-semibold">E-Rechnung anhängen</span>
            <span className="block text-sm text-grau">
              Die XRechnung geht als Datei mit, wenn du über „Senden“ verschickst. Firmen und Behörden lesen sie in ihre Buchhaltung ein.
            </span>
          </span>
        </label>
      )}

      {polierSendet && !betrieb.email?.trim() && (
        <Meldung variante="hinweis">
          Damit Polier für dich verschickt, fehlt die E-Mail-Adresse deines Betriebs. An sie gehen die Antworten.{' '}
          <Link to="/einstellungen" className="font-semibold underline">
            Zu den Einstellungen
          </Link>
        </Meldung>
      )}

      <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {polierSendet && (
          <Knopf onClick={() => void abschicken()} laedt={senden.isPending} disabled={!mail || leer || nachricht.betreff.trim() === '' || !betrieb.email?.trim() || offen.length > 0}>
            <Send className="h-4 w-4" />
            Senden
          </Knopf>
        )}
        {mail && !leer ? (
          <a href={mail} onClick={() => geoeffnet('email')} className={knopfKlassen(polierSendet ? 'sekundaer' : 'primaer')}>
            <Mail className="h-4 w-4" />
            E-Mail öffnen
          </a>
        ) : (
          <Knopf variante={polierSendet ? 'sekundaer' : 'primaer'} disabled>
            <Mail className="h-4 w-4" />
            E-Mail öffnen
          </Knopf>
        )}
        {nummer && !leer ? (
          <a href={whatsappLink(nummer, nachricht.text)} target="_blank" rel="noopener noreferrer" onClick={() => geoeffnet('whatsapp')} className={knopfKlassen('sekundaer')}>
            <MessageCircle className="h-4 w-4" />
            WhatsApp öffnen
          </a>
        ) : (
          <Knopf variante="sekundaer" disabled>
            <MessageCircle className="h-4 w-4" />
            WhatsApp öffnen
          </Knopf>
        )}
        <Knopf
          variante="sekundaer"
          disabled={leer}
          onClick={() => void kopieren(nachricht.text).then((ok) => (ok ? toast.success('Text kopiert') : toast.error('Kopieren hat nicht geklappt.')))}
        >
          <Copy className="h-4 w-4" />
          Text kopieren
        </Knopf>
      </div>
      <p className="text-sm text-grau">
        {[!mail && 'Es ist keine E-Mail-Adresse hinterlegt.', !nummer && 'Es steht keine Nummer da, die sich für WhatsApp eignet.'].filter(Boolean).join(' ')}{' '}
        {polierSendet
          ? `„Senden“ verschickt die E-Mail gleich aus Polier, im Namen von ${betrieb.name}. Antworten kommen an ${betrieb.email?.trim() || 'die Adresse deines Betriebs'}.`
          : 'Polier verschickt nichts selbst: Die Nachricht öffnet sich in deinem Mailprogramm oder in WhatsApp, abgeschickt wird dort.'}
      </p>
    </div>
  )
}
