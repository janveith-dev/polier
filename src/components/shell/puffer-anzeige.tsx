import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CloudUpload, TriangleAlert, WifiOff } from 'lucide-react'
import { cn } from '#/lib/cn'
import { datumZeit } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { vorgangText } from '#/lib/puffer'
import { pufferAbgelehnteVerwerfen, useOnline, usePuffer, usePufferNachtrag } from '#/features/zeiten/puffer-speicher'
import { Meldung } from '../ui/bausteine'
import { Dialog, DialogAktionen } from '../ui/dialog'
import { Knopf } from '../ui/knopf'

/**
 * Zeigt im Kopf der App, wenn das Netz fehlt oder gestempelte Zeiten noch auf
 * dem Gerät warten, und trägt sie nach, sobald es geht. Ohne Anlass ist
 * nichts zu sehen.
 */
export function PufferAnzeige() {
  const { mitarbeiter } = useKontext()
  const online = useOnline()
  const stand = usePuffer(mitarbeiter.id)
  const nachtragen = usePufferNachtrag(mitarbeiter.id)
  const [offen, setOffen] = useState(false)
  const jetzt = useMutation({ mutationFn: nachtragen })

  const wartend = stand.wartend.length
  const abgelehnt = stand.abgelehnt.length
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
        beschreibung="Stempelst du ohne Netz, merkt sich dieses Gerät Start und Stop mit der Uhrzeit des Drückens. Polier trägt beides nach, sobald das Netz wieder da ist."
        breite="schmal"
      >
        <div className="flex flex-col gap-4">
          {!online && <Meldung variante="stahl">Gerade besteht keine Verbindung. Lesen geht mit dem, was schon geladen ist; Speichern außerhalb der Stempeluhr braucht Netz.</Meldung>}

          {abgelehnt > 0 && (
            <div>
              <h3 className="font-semibold text-fehler">Nicht übernommen</h3>
              <ul className="mt-1.5 divide-y divide-linie rounded-knopf border border-fehler/30">
                {stand.abgelehnt.map((e) => (
                  <li key={e.schluessel} className="px-3 py-2">
                    <span className="block font-medium">
                      {vorgangText(e.vorgang)} · {datumZeit(e.angelegt_am)}
                    </span>
                    <span className="block text-sm text-grau">{e.grund}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-grau">Trag diese Zeit bitte von Hand in der Zeiterfassung nach. Danach kannst du den Hinweis entfernen.</p>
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
              </ul>
              <p className="mt-2 text-sm text-grau">Die Einträge liegen nur auf diesem Gerät. Lösch die Browserdaten nicht, bevor sie übertragen sind.</p>
            </div>
          ) : (
            abgelehnt === 0 && <p className="text-grau">Es wartet nichts. Alles, was du gestempelt hast, ist übertragen.</p>
          )}
        </div>
        <DialogAktionen>
          {abgelehnt > 0 && (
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
