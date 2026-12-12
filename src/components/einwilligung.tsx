import { useEffect, useState } from 'react'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { einwilligungSetzen, messungEingerichtet, messungStarten, useEinwilligung } from '#/lib/einwilligung'

/**
 * Hinweis am unteren Rand der öffentlichen Seiten. Erscheint nur, wenn eine
 * Messung eingerichtet ist und der Besucher noch nicht entschieden hat. Beide
 * Antworten stehen gleichwertig nebeneinander.
 */
export function EinwilligungsHinweis() {
  const einwilligung = useEinwilligung()
  useEffect(messungStarten, [einwilligung])
  if (!messungEingerichtet || einwilligung !== null) return null
  return (
    <div role="region" aria-label="Einwilligung in die Messung" className="fixed inset-x-0 bottom-0 z-40 border-t border-linie bg-white shadow-karte-hover">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 md:flex-row md:items-center md:gap-6">
        <p className="min-w-0 flex-1 text-[15px]">
          Wir würden gern zählen, wie oft diese Seiten besucht werden, um sie besser zu machen. Das passiert nur, wenn du zustimmst. Ohne Zustimmung funktioniert alles genauso.
        </p>
        <div className="grid grid-cols-2 gap-2 md:flex">
          <Knopf variante="sekundaer" onClick={() => einwilligungSetzen(false)}>
            Ablehnen
          </Knopf>
          <Knopf variante="sekundaer" onClick={() => einwilligungSetzen(true)}>
            Zustimmen
          </Knopf>
        </div>
      </div>
    </div>
  )
}

/** Link „Cookie-Einstellungen“ mit Dialog: zeigt, was gespeichert wird, und lässt die Entscheidung ändern. */
export function CookieEinstellungen({ className }: { className?: string }) {
  const einwilligung = useEinwilligung()
  const [offen, setOffen] = useState(false)
  const entscheiden = (messung: boolean) => {
    setOffen(false)
    einwilligungSetzen(messung)
  }
  return (
    <>
      <button type="button" className={className} onClick={() => setOffen(true)}>
        Cookie-Einstellungen
      </button>
      <Dialog offen={offen} onOffen={setOffen} titel="Cookie-Einstellungen" breite="schmal">
        <div className="grid gap-4 text-[15px]">
          <div>
            <p className="font-semibold">Notwendig</p>
            <p className="text-grau">
              Polier speichert im Browser deine Anmeldung und diese Auswahl. Ohne das funktioniert die Anmeldung nicht, deshalb lässt es sich nicht abschalten.
            </p>
          </div>
          <div>
            <p className="font-semibold">Messung</p>
            {messungEingerichtet ? (
              <p className="text-grau">
                Zählt Besuche der öffentlichen Seiten. Derzeit: {einwilligung?.messung ? 'erlaubt' : einwilligung ? 'abgelehnt' : 'noch nicht entschieden'}. In der App selbst und
                auf den Seiten für deine Kunden wird nicht gemessen.
              </p>
            ) : (
              <p className="text-grau">Auf diesen Seiten wird nichts gemessen. Es gibt hier nichts einzustellen.</p>
            )}
          </div>
        </div>
        <DialogAktionen>
          {messungEingerichtet ? (
            <>
              <Knopf variante="sekundaer" onClick={() => entscheiden(false)}>
                Ablehnen
              </Knopf>
              <Knopf variante="sekundaer" onClick={() => entscheiden(true)}>
                Zustimmen
              </Knopf>
            </>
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
