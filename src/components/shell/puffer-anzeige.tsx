import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CloudUpload, Download, TriangleAlert, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { datumZeit } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { vorgangText } from '#/lib/puffer'
import { entwurfText } from '#/features/protokolle/entwurf'
import { entwurfVergessen, useProtokollEntwuerfe } from '#/features/protokolle/entwurf-speicher'
import { pufferAbgelehnteVerwerfen, pufferFoto, useOnline, usePuffer, usePufferNachtrag } from '#/features/zeiten/puffer-speicher'
import { Meldung } from '../ui/bausteine'
import { Dialog, DialogAktionen } from '../ui/dialog'
import { Knopf } from '../ui/knopf'

/** Holt ein abgelehntes Foto aus dem Fotolager des Geräts und gibt es als Datei heraus. */
async function bildSichern(id: string, name: string) {
  const bild = await pufferFoto(id)
  if (!bild) {
    toast.error('Das Bild liegt nicht mehr auf diesem Gerät.')
    return
  }
  const adresse = URL.createObjectURL(bild)
  const link = document.createElement('a')
  link.href = adresse
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000)
}

/**
 * Zeigt im Kopf der App, wenn das Netz fehlt oder Stempelzeiten, Einträge ins
 * Bautagebuch, Fotos und Eingaben in Protokollen noch auf dem Gerät warten,
 * und trägt sie nach, sobald es geht. Ohne Anlass ist nichts zu sehen.
 */
export function PufferAnzeige() {
  const { mitarbeiter } = useKontext()
  const online = useOnline()
  const stand = usePuffer(mitarbeiter.id)
  const nachtragen = usePufferNachtrag(mitarbeiter.id)
  const [offen, setOffen] = useState(false)
  const jetzt = useMutation({ mutationFn: nachtragen })

  const entwuerfe = useProtokollEntwuerfe(mitarbeiter.id)
  const entwuerfeWartend = entwuerfe.filter((e) => e.zustand === 'wartet')
  /** Protokolle, bei denen der Nutzer entscheidet: inzwischen geändert oder vom Server abgelehnt. */
  const entwuerfeOffen = entwuerfe.filter((e) => e.zustand !== 'wartet')
  const wartend = stand.wartend.length + entwuerfeWartend.length
  const abgelehnt = stand.abgelehnt.length + entwuerfeOffen.length
  if (online && wartend === 0 && abgelehnt === 0) return null

  const art = abgelehnt > 0 ? 'abgelehnt' : wartend > 0 ? 'wartend' : 'offline'
  const Bild = art === 'abgelehnt' ? TriangleAlert : art === 'wartend' ? CloudUpload : WifiOff
  const text = art === 'abgelehnt' ? `${abgelehnt} nicht übernommen` : art === 'wartend' ? `${wartend} ${wartend === 1 ? 'wartet' : 'warten'}` : 'Kein Netz'

  return (
    <>
      <button
        type="button"
        onClick={() => setOffen(true)}
        aria-label={art === 'offline' ? 'Kein Netz' : `Zwischenspeicher: ${text}`}
        className={cn(
          'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-sm font-semibold',
          art === 'abgelehnt' ? 'border-fehler/40 bg-fehler-tint text-fehler' : art === 'wartend' ? 'border-hinweis/40 bg-hinweis-tint text-graphit' : 'border-linie-stark bg-beton text-grau',
        )}
      >
        <Bild className="h-4 w-4" strokeWidth={1.8} />
        {/* Auf dem Handy bleibt neben der Suche nur Platz für die Zahl. */}
        <span className="max-sm:hidden">{text}</span>
        {art !== 'offline' && <span className="zahl sm:hidden">{art === 'abgelehnt' ? abgelehnt : wartend}</span>}
      </button>

      <Dialog
        offen={offen}
        onOffen={setOffen}
        titel={online ? 'Zwischenspeicher' : 'Kein Netz'}
        beschreibung="Stempeln, Einträge ins Bautagebuch, Fotos und Eingaben in Protokollen merkt sich dieses Gerät, wenn das Netz fehlt. Polier trägt alles nach, sobald es wieder da ist."
        breite="schmal"
      >
        <div className="flex flex-col gap-4">
          {!online && (
            <Meldung variante="stahl">
              Gerade besteht keine Verbindung. Lesen geht mit dem, was schon geladen ist. Stempeln, ins Bautagebuch schreiben, Fotos aufnehmen und ein offenes Protokoll ausfüllen geht weiter, alles andere braucht Netz.
            </Meldung>
          )}

          {abgelehnt > 0 && (
            <div>
              <h3 className="font-semibold text-fehler">Nicht übernommen</h3>
              <ul className="mt-1.5 divide-y divide-linie rounded-knopf border border-fehler/30">
                {stand.abgelehnt.map((e) => {
                  const v = e.vorgang
                  return (
                    <li key={e.schluessel} className="px-3 py-2">
                      <span className="block font-medium">
                        {vorgangText(v)} · {datumZeit(e.angelegt_am)}
                      </span>
                      <span className="block text-sm text-grau">{e.grund}</span>
                      {v.art === 'tagebuch_anlegen' && <p className="mt-1.5 whitespace-pre-wrap break-words rounded-knopf bg-beton px-2.5 py-2 text-sm">{v.werte.text}</p>}
                      {v.art === 'foto_anlegen' && (
                        <Knopf variante="sekundaer" groesse="klein" className="mt-1.5" onClick={() => void bildSichern(v.id, v.werte.name)}>
                          <Download className="h-4 w-4" />
                          Bild sichern
                        </Knopf>
                      )}
                    </li>
                  )
                })}
                {entwuerfeOffen.map((e) => (
                  <li key={e.protokoll_id} className="px-3 py-2">
                    <span className="block font-medium">
                      {entwurfText(e)} · {datumZeit(e.gemerkt_am)}
                    </span>
                    <span className="block text-sm text-grau">{e.grund ?? 'Die Eingaben wurden nicht von selbst übernommen.'}</span>
                    {e.zustand === 'verwaist' ? (
                      // Ohne Protokoll gibt es keine Seite mehr, auf der sich entscheiden ließe.
                      <Knopf variante="sekundaer" groesse="klein" className="mt-1.5" onClick={() => entwurfVergessen(mitarbeiter.id, e.protokoll_id)}>
                        Eingaben entfernen
                      </Knopf>
                    ) : (
                      <Link
                        to="/protokolle/$protokollId"
                        params={{ protokollId: e.protokoll_id }}
                        onClick={() => setOffen(false)}
                        className="mt-1.5 inline-flex min-h-9 items-center font-semibold text-stahl underline-offset-2 hover:underline"
                      >
                        Protokoll öffnen und entscheiden
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              {stand.abgelehnt.length > 0 && (
                <p className="mt-2 text-sm text-grau">Trag das bitte von Hand nach. Ein Bild kannst du vorher sichern: Mit dem Hinweis verschwindet es von diesem Gerät.</p>
              )}
              {entwuerfeOffen.length > 0 && <p className="mt-2 text-sm text-grau">Die Eingaben zu einem Protokoll bleiben auf diesem Gerät, bis du sie dort übernimmst oder verwirfst.</p>}
            </div>
          )}

          {wartend > 0 ? (
            <div>
              <h3 className="font-semibold">Wartet auf Netz</h3>
              <ul className="mt-1.5 divide-y divide-linie rounded-knopf border border-linie">
                {stand.wartend.map((e) => (
                  <li key={e.schluessel} className="flex items-baseline justify-between gap-3 px-3 py-2">
                    <span className="font-medium">{vorgangText(e.vorgang)}</span>
                    <span className="zahl shrink-0 text-sm text-grau">{datumZeit(e.angelegt_am)}</span>
                  </li>
                ))}
                {entwuerfeWartend.map((e) => (
                  <li key={e.protokoll_id} className="flex items-baseline justify-between gap-3 px-3 py-2">
                    <span className="min-w-0 break-words font-medium">{entwurfText(e)}</span>
                    <span className="zahl shrink-0 text-sm text-grau">{datumZeit(e.gemerkt_am)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-grau">Die Einträge liegen nur auf diesem Gerät. Lösch die Browserdaten nicht, bevor sie übertragen sind.</p>
            </div>
          ) : (
            abgelehnt === 0 && <p className="text-grau">Es wartet nichts. Alles ist übertragen.</p>
          )}
        </div>
        <DialogAktionen>
          {stand.abgelehnt.length > 0 && (
            <Knopf variante="sekundaer" onClick={() => pufferAbgelehnteVerwerfen(mitarbeiter.id)}>
              Hinweis entfernen
            </Knopf>
          )}
          {wartend > 0 ? (
            <Knopf onClick={() => jetzt.mutate()} laedt={jetzt.isPending} disabled={!online}>
              Jetzt nachtragen
            </Knopf>
          ) : (
            <Knopf variante="sekundaer" onClick={() => setOffen(false)}>
              Schließen
            </Knopf>
          )}
        </DialogAktionen>
      </Dialog>
    </>
  )
}
