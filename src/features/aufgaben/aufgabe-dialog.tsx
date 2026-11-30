import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { kundenAuswahlAbfrage } from '#/features/kunden/abfragen'
import { mitarbeiterAbfrage } from '#/features/mitarbeiter/abfragen'
import { isoDatum } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { AUFGABEN_ARTEN, useAufgabeSpeichern, type Aufgabe } from './abfragen'

type Werte = {
  titel: string
  art: string
  faellig_am: string | null
  zugewiesen_an: string | null
  kunde_id: string | null
  notiz: string | null
}

export function AufgabeDialog({ offen, onOffen, aufgabe }: { offen: boolean; onOffen: (o: boolean) => void; aufgabe?: Aufgabe }) {
  const { mitarbeiter: ich } = useKontext()
  const speichern = useAufgabeSpeichern()
  const { data: kunden = [] } = useQuery({ ...kundenAuswahlAbfrage, enabled: offen })
  const { data: mitarbeiter = [] } = useQuery({ ...mitarbeiterAbfrage, enabled: offen })

  const felder: FeldDef<Werte>[] = [
    { name: 'titel', label: 'Was ist zu tun?', pflicht: true, spalten: 2, platzhalter: 'z. B. Bei Familie Wagner wegen Angebot nachhaken' },
    { name: 'art', label: 'Art', art: 'auswahl', pflicht: true, optionen: Object.entries(AUFGABEN_ARTEN).map(([wert, label]) => ({ wert, label })) },
    { name: 'faellig_am', label: 'Fällig am', art: 'datum', pflicht: true },
    {
      name: 'zugewiesen_an',
      label: 'Wer kümmert sich?',
      art: 'auswahl',
      optionen: mitarbeiter.filter((m) => m.aktiv || m.id === aufgabe?.zugewiesen_an).map((m) => ({ wert: m.id, label: `${m.vorname} ${m.nachname}`.trim() })),
    },
    {
      name: 'kunde_id',
      label: 'Kunde',
      art: 'auswahl',
      optionen: kunden.map((k) => ({ wert: k.id, label: `${k.anzeigename ?? 'Unbenannt'}${k.ort ? ` · ${k.ort}` : ''}` })),
    },
    { name: 'notiz', label: 'Notiz', art: 'mehrzeilig' },
  ]

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={aufgabe ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}>
      <Formular
        key={aufgabe?.id ?? 'neu'}
        felder={felder}
        start={{
          titel: aufgabe?.titel ?? '',
          art: aufgabe?.art ?? 'nachfassen',
          faellig_am: aufgabe?.faellig_am ?? isoDatum(),
          zugewiesen_an: aufgabe ? aufgabe.zugewiesen_an : ich.id,
          kunde_id: aufgabe?.kunde_id ?? null,
          notiz: aufgabe?.notiz ?? null,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          await speichern.mutateAsync({
            id: aufgabe?.id,
            werte: {
              titel: werte.titel,
              art: werte.art,
              faellig_am: werte.faellig_am ?? isoDatum(),
              zugewiesen_an: werte.zugewiesen_an,
              kunde_id: werte.kunde_id,
              notiz: werte.notiz,
            },
          })
          toast.success(aufgabe ? 'Aufgabe gespeichert' : 'Aufgabe angelegt')
          onOffen(false)
        }}
      />
    </Dialog>
  )
}
