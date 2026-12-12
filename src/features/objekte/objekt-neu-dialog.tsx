import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Dialog } from '#/components/ui/dialog'
import { Feld } from '#/components/ui/eingabe'
import { kundeAbfrage, type Objekt } from '#/features/kunden/abfragen'
import { ObjektFormular } from '#/features/kunden/kunde-dialog'
import { KundeWahl } from '#/features/kunden/kunde-wahl'

/** Objekt direkt aus der Objektliste anlegen: erst der Kunde, dann der Einsatzort. */
export function ObjektNeuDialog({ offen, onOffen, onAngelegt }: { offen: boolean; onOffen: (o: boolean) => void; onAngelegt: (o: Objekt) => void }) {
  const [kundeId, setKundeId] = useState<string | null>(null)
  const { data: kunde, isPending } = useQuery({ ...kundeAbfrage(kundeId ?? ''), enabled: kundeId !== null })
  const schliessen = (o: boolean) => {
    if (!o) setKundeId(null)
    onOffen(o)
  }
  return (
    <Dialog offen={offen} onOffen={schliessen} titel="Neues Objekt" beschreibung="Ein Einsatzort gehört immer zu einem Kunden.">
      <div className="flex flex-col gap-4">
        <Feld label="Kunde" pflicht>
          {(id) => <KundeWahl id={id} wert={kundeId} onWert={setKundeId} pflicht />}
        </Feld>
        {kundeId === null ? (
          <p className="text-grau">Wähl zuerst den Kunden oder leg ihn mit dem Plus neu an. Seine Anschrift wird vorbelegt.</p>
        ) : isPending || !kunde ? (
          <p className="text-grau">Lädt …</p>
        ) : (
          <ObjektFormular
            kunde={kunde}
            onAbbrechen={() => schliessen(false)}
            onFertig={(o) => {
              schliessen(false)
              onAngelegt(o)
            }}
          />
        )}
      </div>
    </Dialog>
  )
}
