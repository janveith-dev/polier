import { useEffect, useState } from 'react'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { cn } from '#/lib/cn'
import { VERLUST_GRUENDE } from '#/lib/status'
import type { VerlustGrund } from './abfragen'

/** Fragt nach dem Grund, bevor eine Anfrage auf „Verloren“ geht. */
export function VerlustDialog({
  offen,
  titel,
  laedt,
  onAbbrechen,
  onBestaetigt,
}: {
  offen: boolean
  titel?: string
  laedt?: boolean
  onAbbrechen: () => void
  onBestaetigt: (grund: VerlustGrund) => void
}) {
  const [grund, setGrund] = useState<VerlustGrund | null>(null)
  useEffect(() => {
    if (offen) setGrund(null)
  }, [offen])

  return (
    <Dialog
      offen={offen}
      onOffen={(o) => !o && onAbbrechen()}
      titel="Warum verloren?"
      beschreibung={titel ? `„${titel}“ geht auf Verloren. Der Grund hilft dir später bei der Auswertung.` : undefined}
      breite="schmal"
    >
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Verlustgrund">
        {(Object.entries(VERLUST_GRUENDE) as [VerlustGrund, string][]).map(([wert, label]) => (
          <button
            key={wert}
            type="button"
            role="radio"
            aria-checked={grund === wert}
            onClick={() => setGrund(wert)}
            className={cn(
              'h-11 rounded-knopf border px-3 text-left text-[15px] font-semibold transition-colors',
              grund === wert ? 'border-signal bg-signal-tint text-signal-hover' : 'border-linie-stark bg-white hover:bg-beton',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
        <Knopf disabled={!grund} laedt={laedt} onClick={() => grund && onBestaetigt(grund)}>
          Als verloren ablegen
        </Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
