import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Auswahl } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { kundenAuswahlAbfrage } from './abfragen'
import { KundeDialog } from './kunde-dialog'

/** Kunde auswählen oder an Ort und Stelle neu anlegen. */
export function KundeWahl({ id, wert, onWert, pflicht }: { id?: string; wert: string | null; onWert: (kundeId: string | null) => void; pflicht?: boolean }) {
  const { data: kunden = [] } = useQuery(kundenAuswahlAbfrage)
  const [neu, setNeu] = useState(false)
  return (
    <div className="flex gap-2">
      <Auswahl id={id} value={wert ?? ''} onChange={(e) => onWert(e.target.value || null)} required={pflicht}>
        <option value="">{pflicht ? 'Kunde wählen' : 'Kein Kunde'}</option>
        {kunden.map((k) => (
          <option key={k.id} value={k.id}>
            {k.anzeigename}
            {k.ort ? ` · ${k.ort}` : ''}
          </option>
        ))}
      </Auswahl>
      <Knopf variante="sekundaer" groesse="icon" className="shrink-0" onClick={() => setNeu(true)} aria-label="Neuen Kunden anlegen">
        <Plus className="h-4 w-4" />
      </Knopf>
      <KundeDialog offen={neu} onOffen={setNeu} onGespeichert={(k) => onWert(k.id)} />
    </div>
  )
}
