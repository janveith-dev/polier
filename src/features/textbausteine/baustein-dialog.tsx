import { Link } from '@tanstack/react-router'
import { Badge } from '#/components/ui/bausteine'
import { Dialog } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { useKontext } from '#/lib/kontext'

interface Baustein {
  id: string
  titel: string
  text: string
  art?: string
}

/**
 * Auswahl eines Textbausteins für ein Textfeld. Steht im Feld schon etwas,
 * entscheidet der Nutzer, ob der Baustein dazukommt oder den Text ersetzt.
 */
export function BausteinDialog({
  offen,
  onOffen,
  titel,
  bausteine,
  vorhanden,
  onGewaehlt,
}: {
  offen: boolean
  onOffen: (offen: boolean) => void
  titel: string
  bausteine: readonly Baustein[]
  /** Im Feld steht schon Text. */
  vorhanden: boolean
  onGewaehlt: (text: string, modus: 'anhaengen' | 'ersetzen') => void
}) {
  const { mitarbeiter } = useKontext()
  const waehlen = (b: Baustein, modus: 'anhaengen' | 'ersetzen') => {
    onGewaehlt(b.text, modus)
    onOffen(false)
  }
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={titel} beschreibung={vorhanden ? 'Häng den Baustein an deinen Text an oder ersetz den Text damit.' : undefined}>
      {bausteine.length === 0 ? (
        <p className="py-6 text-center text-grau">
          Für diese Stelle gibt es noch keinen Textbaustein.{' '}
          {mitarbeiter.rolle === 'admin' ? (
            <>
              Du legst sie in den{' '}
              <Link to="/einstellungen" search={{ reiter: 'textbausteine' }} className="font-semibold text-signal-hover hover:underline">
                Einstellungen unter Textbausteine
              </Link>{' '}
              an.
            </>
          ) : (
            'Der Inhaber legt sie in den Einstellungen unter Textbausteine an.'
          )}
        </p>
      ) : (
        <ul className="-mx-2 max-h-[60vh] divide-y divide-linie overflow-y-auto">
          {bausteine.map((b) => (
            <li key={b.id} className="flex flex-col gap-2 px-2 py-3 sm:flex-row sm:items-start sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{b.titel}</span>
                  {b.art === 'hinweis' && <Badge>Hinweis</Badge>}
                </div>
                <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-sm text-grau">{b.text}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Knopf variante="sekundaer" groesse="klein" onClick={() => waehlen(b, 'anhaengen')}>
                  {vorhanden ? 'Anhängen' : 'Einfügen'}
                </Knopf>
                {vorhanden && (
                  <Knopf variante="still" groesse="klein" onClick={() => waehlen(b, 'ersetzen')}>
                    Ersetzen
                  </Knopf>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
