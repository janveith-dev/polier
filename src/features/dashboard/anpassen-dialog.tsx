import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { ANSICHTEN, KACHELN, kachelnFuer, type Ansicht, type KachelSchluessel } from './einstellungen'
import type { Rolle } from '#/lib/kontext'

/** „Dashboard anpassen“: Haken je Kachel der aktuellen Ansicht. Jede Änderung wird sofort gemerkt. */
export function AnpassenDialog({
  offen,
  onOffen,
  ansicht,
  rolle,
  aus,
  onAus,
}: {
  offen: boolean
  onOffen: (offen: boolean) => void
  ansicht: Ansicht
  rolle: Rolle
  aus: KachelSchluessel[]
  onAus: (aus: KachelSchluessel[]) => void
}) {
  const kacheln = kachelnFuer(ansicht, rolle)
  const umschalten = (k: KachelSchluessel, sichtbar: boolean) => onAus(sichtbar ? aus.filter((x) => x !== k) : [...aus, k])
  const zuruecksetzen = () => onAus(aus.filter((k) => !kacheln.includes(k)))
  const ausgeblendet = kacheln.filter((k) => aus.includes(k)).length
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Dashboard anpassen" beschreibung={`Ansicht ${ANSICHTEN[ansicht].label}. Das gilt nur für dich.`} breite="schmal">
      <ul className="flex flex-col">
        {kacheln.map((k) => (
          <li key={k}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-knopf px-1 hover:bg-beton/60">
              <input type="checkbox" className="h-4 w-4 accent-signal" checked={!aus.includes(k)} onChange={(e) => umschalten(k, e.target.checked)} />
              <span className="font-semibold">{KACHELN[k].label}</span>
            </label>
          </li>
        ))}
      </ul>
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={zuruecksetzen} disabled={ausgeblendet === 0}>
          Zurücksetzen
        </Knopf>
        <Knopf onClick={() => onOffen(false)}>Fertig</Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
