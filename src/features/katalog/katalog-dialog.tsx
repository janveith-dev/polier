import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { EINHEITEN, LEISTUNGSARTEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { useKatalogSpeichern, type KatalogPosition } from './abfragen'

type Werte = {
  nummer: string | null
  kurztext: string
  langtext: string | null
  einheit: string
  leistungsart: string
  preis_cents: number | null
  ek_cents: number | null
  // Auswahlfelder liefern Text, gespeichert wird die Zahl.
  ust_satz: string
  kategorie: string | null
  aktiv: boolean
}

function felder(einheit: string): FeldDef<Werte>[] {
  const einheiten = (EINHEITEN as readonly string[]).includes(einheit) ? [...EINHEITEN] : [einheit, ...EINHEITEN]
  return [
    { name: 'kurztext', label: 'Kurztext', pflicht: true, spalten: 2, platzhalter: 'z. B. Wände streichen, zweifach' },
    { name: 'langtext', label: 'Langtext', art: 'mehrzeilig', hinweis: 'Steht im Angebot unter dem Kurztext. Beschreib, was genau gemacht wird.' },
    { name: 'nummer', label: 'Nummer', platzhalter: 'z. B. M-200' },
    { name: 'kategorie', label: 'Kategorie', platzhalter: 'z. B. Anstrich' },
    { name: 'einheit', label: 'Einheit', art: 'auswahl', pflicht: true, optionen: einheiten.map((e) => ({ wert: e, label: e })) },
    { name: 'leistungsart', label: 'Art', art: 'auswahl', pflicht: true, optionen: Object.entries(LEISTUNGSARTEN).map(([wert, label]) => ({ wert, label })) },
    { name: 'preis_cents', label: 'Verkaufspreis netto', art: 'betrag', pflicht: true },
    { name: 'ek_cents', label: 'Einkaufspreis netto', art: 'betrag', hinweis: 'Für die Marge. Der Kunde sieht ihn nie.' },
    {
      name: 'ust_satz',
      label: 'Umsatzsteuer',
      art: 'auswahl',
      pflicht: true,
      optionen: [
        { wert: '19', label: '19 %' },
        { wert: '7', label: '7 %' },
        { wert: '0', label: '0 %' },
      ],
    },
    { name: 'aktiv', label: 'Aktiv', art: 'haken', hinweis: 'Inaktive Positionen bleiben im Katalog, tauchen aber in neuen Angeboten nicht mehr auf.', spalten: 2 },
  ]
}

export function KatalogDialog({
  offen,
  onOffen,
  position,
  standardUst,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  position?: KatalogPosition
  /** Vorbelegung für neue Positionen: 0 bei Kleinunternehmern, sonst 19. */
  standardUst: number
}) {
  const speichern = useKatalogSpeichern()
  const start: Werte = {
    nummer: position?.nummer ?? null,
    kurztext: position?.kurztext ?? '',
    langtext: position?.langtext ?? null,
    einheit: position?.einheit ?? 'Stk',
    leistungsart: position?.leistungsart ?? 'lohn',
    preis_cents: position?.preis_cents ?? null,
    ek_cents: position?.ek_cents ?? null,
    ust_satz: String(position?.ust_satz ?? standardUst),
    kategorie: position?.kategorie ?? null,
    aktiv: position?.aktiv ?? true,
  }
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={position ? 'Leistung bearbeiten' : 'Neue Leistung'}>
      <Formular
        key={position?.id ?? 'neu'}
        felder={felder(start.einheit)}
        start={start}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          if (werte.preis_cents !== null && werte.preis_cents < 0) throw new Error('Der Verkaufspreis kann nicht negativ sein.')
          await speichern.mutateAsync({
            id: position?.id,
            werte: {
              nummer: werte.nummer,
              kurztext: werte.kurztext,
              langtext: werte.langtext,
              einheit: werte.einheit,
              leistungsart: werte.leistungsart as Enums['leistungsart'],
              preis_cents: werte.preis_cents ?? 0,
              ek_cents: werte.ek_cents,
              ust_satz: Number(werte.ust_satz),
              kategorie: werte.kategorie,
              aktiv: werte.aktiv,
            },
          })
          toast.success(position ? 'Leistung gespeichert' : 'Leistung angelegt')
          onOffen(false)
        }}
      />
    </Dialog>
  )
}
