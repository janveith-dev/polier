import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { useKundeSpeichern } from '#/features/kunden/abfragen'
import { daten, supabase } from '#/lib/supabase'
import type { Anfrage } from './abfragen'

type Werte = {
  art: string
  firma: string | null
  vorname: string | null
  nachname: string | null
  telefon: string | null
  email: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
}

const FELDER: FeldDef<Werte>[] = [
  {
    name: 'art',
    label: 'Art',
    art: 'auswahl',
    pflicht: true,
    optionen: [
      { wert: 'privat', label: 'Privat' },
      { wert: 'firma', label: 'Firma' },
      { wert: 'oeffentlich', label: 'Öffentliche Hand' },
    ],
  },
  { name: 'firma', label: 'Firma / Einrichtung', zeigen: (w) => w.art !== 'privat' },
  { name: 'vorname', label: 'Vorname' },
  { name: 'nachname', label: 'Nachname' },
  { name: 'telefon', label: 'Telefon', art: 'tel' },
  { name: 'email', label: 'E-Mail', art: 'email' },
  { name: 'strasse', label: 'Straße und Hausnummer', spalten: 2 },
  { name: 'plz', label: 'PLZ' },
  { name: 'ort', label: 'Ort' },
]

/** „Petra Wagner“ → Vorname Petra, Nachname Wagner. Ein einzelnes Wort gilt als Nachname. */
function nameTeilen(name: string | null): { vorname: string | null; nachname: string | null } {
  const teile = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (teile.length === 0) return { vorname: null, nachname: null }
  if (teile.length === 1) return { vorname: null, nachname: teile[0] }
  return { vorname: teile.slice(0, -1).join(' '), nachname: teile.at(-1) ?? null }
}

/** Macht aus dem freien Kontakt einer Anfrage einen Kunden und hängt die Anfrage daran. */
export function KontaktZuKunde({
  offen,
  onOffen,
  anfrage,
  onAngelegt,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  anfrage: Anfrage
  onAngelegt?: (kundeId: string) => void
}) {
  const queryClient = useQueryClient()
  const kundeSpeichern = useKundeSpeichern()
  const { vorname, nachname } = nameTeilen(anfrage.kontakt_name)
  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Kunde anlegen" beschreibung="Die Angaben aus der Anfrage sind schon eingetragen. Ergänze, was fehlt.">
      <Formular
        key={anfrage.id}
        felder={FELDER}
        start={{
          art: 'privat',
          firma: null,
          vorname,
          nachname,
          telefon: anfrage.kontakt_telefon,
          email: anfrage.kontakt_email,
          strasse: null,
          plz: null,
          ort: anfrage.ort,
        }}
        absenden="Kunde anlegen"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          if (!werte.firma && !werte.vorname && !werte.nachname) throw new Error('Gib einen Namen oder eine Firma an.')
          const kunde = await kundeSpeichern.mutateAsync({
            werte: { ...werte, firma: werte.art === 'privat' ? null : werte.firma, quelle: anfrage.quelle },
          })
          daten(await supabase.from('anfragen').update({ kunde_id: kunde.id }).eq('id', anfrage.id).select('id').single())
          await queryClient.invalidateQueries({ queryKey: ['anfragen'] })
          toast.success('Kunde angelegt und mit der Anfrage verknüpft')
          onOffen(false)
          onAngelegt?.(kunde.id)
        }}
      />
    </Dialog>
  )
}
