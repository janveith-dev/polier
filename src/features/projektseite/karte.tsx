import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, ExternalLink, Mail, Link2, Send, Settings2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Meldung } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { portalUrl } from '#/features/angebote/abfragen'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { linkLage } from '#/features/portal/abfragen'
import { auftragProtokolleAbfrage, protokollStatus, useProtokollFreigabe } from '#/features/protokolle/abfragen'
import { datum, datumZeit, relativ } from '#/lib/format'
import { kopieren } from '#/lib/kopieren'
import { useKontext } from '#/lib/kontext'
import { projektLinksAbfrage, projektseiteAbfrage, useProjektseiteFreigeben } from './abfragen'
import { ProjektseiteDialog } from './einstellungen-dialog'

/** Projektseite am Auftrag: anlegen, einstellen, Protokolle freigeben, Stand des Links. Nur fürs Büro. */
export function ProjektseiteKarte({ auftragId, kundeId, titel }: { auftragId: string; kundeId: string | null; titel: string }) {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: seite, isPending } = useQuery(projektseiteAbfrage(auftragId))
  const { data: links = [] } = useQuery(projektLinksAbfrage(auftragId))
  const { data: protokolle = [] } = useQuery(auftragProtokolleAbfrage(auftragId))
  const freigeben = useProjektseiteFreigeben(auftragId)
  const protokollFreigabe = useProtokollFreigabe()
  const [dialog, setDialog] = useState(false)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)

  const aktiverLink = links.find((l) => linkLage(l) === 'aktiv')
  const letzter = links.at(0)
  const lage = letzter ? linkLage(letzter) : null
  const abgeschlossene = protokolle.filter((p) => protokollStatus(p.status) === 'abgeschlossen')

  async function linkKopieren(url: string) {
    if (await kopieren(url)) toast.success('Link zur Projektseite kopiert')
    else toast.error('Der Link ließ sich nicht kopieren.')
  }

  function freigabe() {
    freigeben.mutate(undefined, {
      onSuccess: async (url) => {
        if (await kopieren(url)) toast.success('Projektseite steht, Link kopiert')
        else toast.success('Projektseite steht. Den Link findest du unter Kundenlinks.')
      },
      onError: (e) => toast.error(e.message),
    })
  }

  function protokollSetzen(id: string, sichtbar: boolean) {
    protokollFreigabe.mutate(
      { id, sichtbar },
      {
        onSuccess: () => toast.success(sichtbar ? 'Protokoll für den Kunden freigegeben' : 'Freigabe zurückgenommen'),
        onError: (e) => toast.error(e.message),
      },
    )
  }

  return (
    <Karte>
      <KartenKopf
        titel="Projektseite"
        aktion={
          schreibbar &&
          seite && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setDialog(true)}>
              <Settings2 className="h-4 w-4" />
              Einstellen
            </Knopf>
          )
        }
      />
      {isPending ? null : !seite ? (
        <div className="flex flex-col items-start gap-4 px-5 py-6">
          <p className="text-grau">
            Ein Link für den Kunden zum ganzen Auftrag: Stand, kommende Einsätze und die Protokolle, die du freigibst. Ohne Anmeldung und ohne Preise. Das spart den Anruf „Wann kommt ihr
            denn?“.
          </p>
          {schreibbar && (
            <Knopf onClick={freigabe} laedt={freigeben.isPending}>
              <Send className="h-4 w-4" />
              Anlegen und Link kopieren
            </Knopf>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-5">
          {seite.hinweis && <p className="line-clamp-3 whitespace-pre-wrap break-words">{seite.hinweis}</p>}
          <p className="flex flex-wrap items-center gap-2 text-sm text-grau">
            <Badge variante={seite.termine_zeigen ? 'neutral' : 'hinweis'}>{seite.termine_zeigen ? 'Termine sichtbar' : 'Termine ausgeblendet'}</Badge>
            {seite.unterlagen_zeigen && <Badge variante="hinweis">Unterlagen mit Preisen</Badge>}
          </p>

          {aktiverLink ? (
            <div className="rounded-kachel border border-erfolg/25 bg-erfolg-tint p-4">
              <p className="flex items-center gap-2 font-semibold text-erfolg">
                <Link2 className="h-4 w-4" strokeWidth={1.8} />
                Link ist gültig
              </p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[15px]">
                <dt className="text-grau">Gültig bis</dt>
                <dd className="zahl">{datum(aktiverLink.gueltig_bis)}</dd>
                <dt className="text-grau">Aufrufe</dt>
                <dd className="zahl">{aktiverLink.aufrufe}</dd>
                <dt className="text-grau">Zuletzt geöffnet</dt>
                <dd>{aktiverLink.zuletzt_geoeffnet_am ? `${datumZeit(aktiverLink.zuletzt_geoeffnet_am)} (${relativ(aktiverLink.zuletzt_geoeffnet_am)})` : 'noch nicht'}</dd>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <Knopf variante="sekundaer" groesse="klein" onClick={() => void linkKopieren(portalUrl(aktiverLink.token))}>
                  <Copy className="h-4 w-4" />
                  Link kopieren
                </Knopf>
                {kundeId && (
                  <Knopf
                    variante="sekundaer"
                    groesse="klein"
                    onClick={() => setNachricht({ kundeId, anlass: 'projekt', link: portalUrl(aktiverLink.token), titel, datum: aktiverLink.gueltig_bis, verlauf: { auftrag_id: auftragId } })}
                  >
                    <Mail className="h-4 w-4" />
                    Dem Kunden schreiben
                  </Knopf>
                )}
                <a
                  href={`/portal/${aktiverLink.token}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-2 rounded-knopf border border-linie-stark bg-white px-3 text-sm font-semibold hover:bg-beton"
                >
                  <ExternalLink className="h-4 w-4" />
                  Vorschau
                </a>
              </div>
              <p className="mt-2 text-sm text-grau">Deine Vorschau zählt nicht als Aufruf.</p>
            </div>
          ) : (
            <>
              <Meldung variante="stahl">
                {lage === 'gesperrt' && 'Der Link ist gesperrt. Der Kunde sieht die Seite gerade nicht. '}
                {lage === 'abgelaufen' && `Der Link ist am ${datum(letzter?.gueltig_bis)} abgelaufen. `}
                Ein neuer Link gilt 180 Tage. Den alten gibst du unter Kundenlinks wieder frei.
              </Meldung>
              {schreibbar && (
                <div>
                  <Knopf onClick={freigabe} laedt={freigeben.isPending}>
                    <Send className="h-4 w-4" />
                    Neuen Link anlegen und kopieren
                  </Knopf>
                </div>
              )}
            </>
          )}

          <div>
            <p className="eyebrow">Protokolle für den Kunden</p>
            {abgeschlossene.length === 0 ? (
              <p className="mt-1.5 text-sm text-grau">Freigeben lässt sich ein Protokoll, sobald es abgeschlossen ist. Bisher ist zu diesem Auftrag keines abgeschlossen.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {abgeschlossene.map((p) => (
                  <li key={p.id}>
                    <label className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 shrink-0 accent-signal"
                        checked={p.portal_sichtbar}
                        disabled={!schreibbar || (protokollFreigabe.isPending && protokollFreigabe.variables.id === p.id)}
                        onChange={(e) => protokollSetzen(p.id, e.target.checked)}
                      />
                      <span className="min-w-0">
                        <span className="break-words font-semibold">{p.titel}</span> <span className="zahl whitespace-nowrap text-sm text-grau">{datum(p.durchgefuehrt_am)}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {/* Nur eingehängt, solange er offen ist: So startet er jedes Mal mit dem gespeicherten Stand. */}
      {dialog && seite && <ProjektseiteDialog seite={seite} offen={dialog} onOffen={setDialog} />}
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
    </Karte>
  )
}
