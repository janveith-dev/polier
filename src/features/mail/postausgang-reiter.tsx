import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { MailX, Paperclip, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Laden, Leer, Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { datumZeit } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { mailBereitAbfrage, postausgangAbfrage, useMailNochmal, type PostausgangMail } from './abfragen'
import { automatikHinweis, HOECHSTE_VERSUCHE, MAIL_STAND, mailStand, nochmalMoeglich } from './stand'

/** Was Polier verschickt hat, was hängt und was gescheitert ist. */
export function PostausgangReiter() {
  const { betrieb, abo } = useKontext()
  const bereit = useQuery(mailBereitAbfrage)
  const mails = useQuery(postausgangAbfrage)
  const nochmal = useMailNochmal()
  const [offen, setOffen] = useState<PostausgangMail | null>(null)
  const antwortAn = betrieb.email?.trim() ?? ''

  async function nochmalSenden(mail: PostausgangMail) {
    try {
      const ergebnis = await nochmal.mutateAsync(mail.id)
      if (ergebnis.status === 'fehlgeschlagen') toast.error(`Nicht gesendet: ${ergebnis.fehler}`)
      else toast.success(`E-Mail an ${mail.an} gesendet`)
      setOffen(null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Karte className="p-5">
        <h3>E-Mails aus Polier</h3>
        {bereit.isPending ? (
          <Laden className="py-4" />
        ) : bereit.data ? (
          <>
            <p className="mt-1 text-grau">
              Polier verschickt Nachrichten an deine Kunden selbst. Beim Kunden steht {betrieb.name} als Absender, verschickt wird über die Adresse von Polier.
              {antwortAn !== '' && ` Antworten kommen an ${antwortAn}.`}
            </p>
            {antwortAn === '' && (
              <Meldung variante="hinweis" className="mt-3">
                Es fehlt die E-Mail-Adresse deines Betriebs. Ohne sie verschickt Polier nichts, weil Antworten sonst ins Leere gingen.{' '}
                <Link to="/einstellungen" search={{ reiter: 'betrieb' }} className="font-semibold underline">
                  Adresse eintragen
                </Link>
              </Meldung>
            )}
          </>
        ) : (
          <p className="mt-1 text-grau">
            Polier verschickt hier noch nicht selbst. Nachrichten öffnen sich in deinem Mailprogramm oder in WhatsApp, abgeschickt wird dort.
          </p>
        )}
      </Karte>

      <Karte>
        <KartenKopf titel="Postausgang" />
        {mails.error ? (
          <Meldung variante="fehler" className="m-5">
            {mails.error.message}
          </Meldung>
        ) : !mails.data ? (
          <Laden className="py-8" />
        ) : mails.data.length === 0 ? (
          <Leer icon={MailX} titel="Noch nichts verschickt" text="Hier steht jede E-Mail, die Polier für dich verschickt hat, und ob sie angenommen wurde." />
        ) : (
          <ul className="divide-y divide-linie">
            {mails.data.map((mail) => {
              const stand = MAIL_STAND[mailStand(mail)]
              return (
                <li key={mail.id}>
                  <button type="button" onClick={() => setOffen(mail)} className="flex w-full flex-col gap-1 px-5 py-3 text-left hover:bg-beton sm:flex-row sm:items-center sm:gap-4">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{mail.betreff}</span>
                      <span className="block truncate text-sm text-grau">
                        An {mail.an_name ? `${mail.an_name} · ` : ''}
                        {mail.an}
                        {mail.anhang_name && ' · mit Anhang'}
                        {mail.automatisch && ' · automatisch'}
                      </span>
                      {mail.fehler && <span className="block text-sm text-fehler">{mail.fehler}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="zahl text-sm text-grau">{datumZeit(mail.gesendet_am ?? mail.erstellt_am)}</span>
                      <Badge variante={stand.variante}>{stand.label}</Badge>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Karte>

      <Dialog offen={offen !== null} onOffen={(o) => !o && setOffen(null)} titel={offen?.betreff ?? ''} beschreibung={offen ? `An ${offen.an}` : undefined}>
        {offen && (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-grau">
              <Badge variante={MAIL_STAND[mailStand(offen)].variante}>{MAIL_STAND[mailStand(offen)].label}</Badge>
              <span className="zahl">{datumZeit(offen.gesendet_am ?? offen.erstellt_am)}</span>
              {offen.mitarbeiter && (
                <span>
                  von {offen.mitarbeiter.vorname} {offen.mitarbeiter.nachname}
                </span>
              )}
              {offen.automatisch && <span>automatisch von Polier</span>}
            </div>
            {offen.fehler && (
              <Meldung variante="fehler" className="mt-3">
                {offen.fehler}
              </Meldung>
            )}
            {mailStand(offen) === 'unklar' && !offen.automatisch && (
              <Meldung variante="hinweis" className="mt-3">
                Für diese Mail kam keine Rückmeldung. Sie kann angekommen sein. Frag im Zweifel beim Kunden nach, bevor du sie noch einmal schickst.
              </Meldung>
            )}
            {automatikHinweis(offen) && (
              <Meldung variante="hinweis" className="mt-3">
                {automatikHinweis(offen)}
              </Meldung>
            )}
            <pre className="mt-3 max-h-[45vh] overflow-auto whitespace-pre-wrap wrap-anywhere rounded-knopf border border-linie bg-beton p-3 font-sans text-sm">{offen.text}</pre>
            {offen.anhang_name && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-grau">
                <Paperclip className="h-4 w-4 shrink-0" />
                <span className="min-w-0 break-all">Anhang: {offen.anhang_name}</span>
              </p>
            )}
            <DialogAktionen>
              <Knopf variante="sekundaer" onClick={() => setOffen(null)}>
                Schließen
              </Knopf>
              {bereit.data && abo.schreibbar && nochmalMoeglich(offen) && (
                <Knopf onClick={() => void nochmalSenden(offen)} laedt={nochmal.isPending}>
                  <RotateCw className="h-4 w-4" />
                  {offen.status === 'wartet' ? 'Jetzt senden' : 'Noch einmal senden'}
                </Knopf>
              )}
            </DialogAktionen>
            {!offen.automatisch && !nochmalMoeglich(offen) && offen.status === 'fehlgeschlagen' && offen.versuche >= HOECHSTE_VERSUCHE && (
              <p className="mt-2 text-sm text-grau">Der Versand ist dreimal gescheitert. Schreib die Nachricht neu, am besten mit geprüfter Adresse.</p>
            )}
          </>
        )}
      </Dialog>
    </div>
  )
}
