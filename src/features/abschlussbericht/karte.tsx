import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, ExternalLink, Mail, FileCheck2, Pencil, Plus, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Meldung } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { portalUrl } from '#/features/angebote/abfragen'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { linkLage } from '#/features/portal/abfragen'
import { datum, datumZeit, relativ } from '#/lib/format'
import { kopieren } from '#/lib/kopieren'
import { useKontext } from '#/lib/kontext'
import { berichtAbfrage, berichtLinksAbfrage, fotosLesen, useBerichtFreigeben } from './abfragen'
import { BerichtDialog } from './bericht-dialog'

/** Abschlussbericht am Auftrag: schreiben, freigeben, Stand des Links. Nur fürs Büro. */
export function AbschlussberichtKarte({ auftragId, kundeId, titel }: { auftragId: string; kundeId: string | null; titel: string }) {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: bericht, isPending } = useQuery(berichtAbfrage(auftragId))
  const { data: links = [] } = useQuery(berichtLinksAbfrage(auftragId))
  const freigeben = useBerichtFreigeben(auftragId)
  const [dialog, setDialog] = useState(false)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)

  const aktiverLink = links.find((l) => linkLage(l) === 'aktiv')
  const letzter = links[0]
  const lage = letzter ? linkLage(letzter) : null

  async function linkKopieren(url: string) {
    if (await kopieren(url)) toast.success('Link zum Bericht kopiert')
    else toast.error('Der Link ließ sich nicht kopieren.')
  }

  function freigabe() {
    freigeben.mutate(undefined, {
      onSuccess: async (url) => {
        if (await kopieren(url)) toast.success('Bericht freigegeben, Link kopiert')
        else toast.success('Bericht freigegeben. Den Link findest du unter Kundenlinks.')
      },
      onError: (e) => toast.error(e.message),
    })
  }

  return (
    <Karte>
      <KartenKopf
        titel="Abschlussbericht"
        aktion={
          schreibbar && !isPending && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setDialog(true)}>
              {bericht ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {bericht ? 'Ändern' : 'Bericht schreiben'}
            </Knopf>
          )
        }
      />
      {isPending ? null : !bericht ? (
        <p className="px-5 py-6 text-grau">
          Zum Abschluss bekommt der Kunde eine Seite mit Zusammenfassung, Fotos und Hinweisen, per Link und ohne Preise. Das wirkt professionell und spart Rückfragen.
        </p>
      ) : (
        <div className="flex flex-col gap-4 p-5">
          {bericht.zusammenfassung && <p className="line-clamp-4 whitespace-pre-wrap break-words">{bericht.zusammenfassung}</p>}
          <p className="flex flex-wrap items-center gap-2 text-sm text-grau">
            <Badge>{fotosLesen(bericht.fotos).length} Fotos</Badge>
            {bericht.leistungen_zeigen && <Badge>Leistungen</Badge>}
            {bericht.bautagebuch_zeigen && <Badge variante="hinweis">Bautagebuch</Badge>}
            <span>Stand {datumZeit(bericht.aktualisiert_am)}</span>
          </p>

          {aktiverLink ? (
            <div className="rounded-kachel border border-erfolg/25 bg-erfolg-tint p-4">
              <p className="flex items-center gap-2 font-semibold text-erfolg">
                <FileCheck2 className="h-4 w-4" strokeWidth={1.8} />
                Freigegeben
              </p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[15px]">
                <dt className="text-grau">Link gültig bis</dt>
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
                    onClick={() => setNachricht({ kundeId, anlass: 'bericht', link: portalUrl(aktiverLink.token), titel, datum: aktiverLink.gueltig_bis, verlauf: { auftrag_id: auftragId } })}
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
            <Meldung variante="stahl">
              {lage === 'gesperrt' && 'Der letzte Link ist gesperrt. '}
              {lage === 'abgelaufen' && `Der letzte Link ist am ${datum(letzter?.gueltig_bis)} abgelaufen. `}
              {lage === null && 'Noch nicht freigegeben. '}
              Mit der Freigabe entsteht ein Link, der 180 Tage gilt.
            </Meldung>
          )}

          {schreibbar && !aktiverLink && (
            <div>
              <Knopf onClick={freigabe} laedt={freigeben.isPending}>
                <Send className="h-4 w-4" />
                Freigeben und Link kopieren
              </Knopf>
            </div>
          )}
        </div>
      )}
      {/* Nur eingehängt, solange er offen ist. Ein Schlüssel aus dem Stand würde ihn nach dem Speichern neu aufbauen: Er bliebe dann offen. */}
      {dialog && <BerichtDialog auftragId={auftragId} bericht={bericht ?? null} offen={dialog} onOffen={setDialog} />}
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
    </Karte>
  )
}
