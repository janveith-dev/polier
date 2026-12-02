import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { Dateien } from '#/features/dateien/dateien'
import { FAHRZEUG_ARTEN, FAHRZEUG_STATUS, useFahrzeugSpeichern, type Fahrzeug } from './abfragen'

type Werte = { art: string; name: string; kennzeichen: string | null; status: string; pruefung_bis: string | null; notiz: string | null }

const FELDER: FeldDef<Werte>[] = [
  { name: 'art', label: 'Art', art: 'auswahl', pflicht: true, optionen: Object.entries(FAHRZEUG_ARTEN).map(([wert, label]) => ({ wert, label })) },
  { name: 'status', label: 'Status', art: 'auswahl', pflicht: true, optionen: Object.entries(FAHRZEUG_STATUS).map(([wert, v]) => ({ wert, label: v.label })) },
  { name: 'name', label: 'Name', pflicht: true, platzhalter: 'z. B. Sprinter weiß, Bohrhammer Hilti', spalten: 2 },
  { name: 'kennzeichen', label: 'Kennzeichen oder Inventarnummer', hinweis: 'Beim Fahrzeug das Kennzeichen, beim Gerät die Inventarnummer.' },
  { name: 'pruefung_bis', label: 'Prüfung bis', art: 'datum', hinweis: 'Hauptuntersuchung, UVV oder Geräteprüfung.' },
  { name: 'notiz', label: 'Notiz', art: 'mehrzeilig', platzhalter: 'Schlüssel, Zubehör, Standort …' },
]

export function FahrzeugDialog({
  offen,
  onOffen,
  fahrzeug,
  artVorgabe = 'fahrzeug',
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  fahrzeug?: Fahrzeug
  artVorgabe?: 'fahrzeug' | 'geraet'
}) {
  const speichern = useFahrzeugSpeichern()
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={fahrzeug ? 'Eintrag bearbeiten' : artVorgabe === 'geraet' ? 'Neues Gerät' : 'Neues Fahrzeug'}>
      <Formular
        key={fahrzeug?.id ?? `neu-${artVorgabe}`}
        felder={FELDER}
        start={{
          art: fahrzeug?.art ?? artVorgabe,
          name: fahrzeug?.name ?? '',
          kennzeichen: fahrzeug?.kennzeichen ?? null,
          status: fahrzeug?.status ?? 'verfuegbar',
          pruefung_bis: fahrzeug?.pruefung_bis ?? null,
          notiz: fahrzeug?.notiz ?? null,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          await speichern.mutateAsync({ id: fahrzeug?.id, werte })
          toast.success(fahrzeug ? 'Gespeichert' : 'Angelegt')
          onOffen(false)
        }}
        zusatz={
          fahrzeug && (
            <div className="mt-5">
              <p className="mb-2 text-sm font-semibold">Fotos und Dokumente</p>
              <Dateien bezug="fahrzeug" bezugId={fahrzeug.id} kompakt />
            </div>
          )
        }
      />
    </Dialog>
  )
}
