import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { EINHEITEN, LEISTUNGSARTEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { lieferantenAbfrage } from '#/features/einkauf/abfragen'
import { preisAusKalkulation } from '#/features/belege/typen'
import { euro, menge } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import { useKatalogSpeichern, type KatalogPosition } from './abfragen'

type Werte = {
  nummer: string | null
  kurztext: string
  langtext: string | null
  einheit: string
  leistungsart: string
  preis_cents: number | null
  ek_cents: number | null
  aufschlag_prozent: number | null
  minuten: number | null
  // Auswahlfelder liefern Text, gespeichert wird die Zahl.
  ust_satz: string
  kategorie: string | null
  lieferant_id: string | null
  lieferant_artikelnummer: string | null
  aktiv: boolean
}

interface Vorgaben {
  /** Was der Kunde für eine Arbeitsstunde zahlt, in Cent. */
  verrechnungssatzCents: number
  /** Aufschlag auf den Einkauf, wenn am Eintrag keiner steht. */
  aufschlagProzent: number
}

/** Preisvorschlag aus Einkauf, Aufschlag und Arbeitszeit, als Hinweis unter dem Verkaufspreis. */
export function preisHinweis(w: Pick<Werte, 'ek_cents' | 'aufschlag_prozent' | 'minuten' | 'preis_cents'>, v: Vorgaben): string | undefined {
  const vorschlag = preisAusKalkulation({ ...w, aufschlag_prozent: w.aufschlag_prozent ?? v.aufschlagProzent }, v.verrechnungssatzCents)
  if (vorschlag === null || vorschlag <= 0) return undefined
  return vorschlag === w.preis_cents ? 'Entspricht deiner Kalkulation.' : `Aus deiner Kalkulation ergeben sich ${euro(vorschlag)} je Einheit.`
}

function felder(einheit: string, lieferanten: { id: string; name: string }[], vorgaben: Vorgaben): FeldDef<Werte>[] {
  const einheiten = (EINHEITEN as readonly string[]).includes(einheit) ? [...EINHEITEN] : [einheit, ...EINHEITEN]
  return [
    { name: 'kurztext', label: 'Kurztext', pflicht: true, spalten: 2, platzhalter: 'z. B. Wände streichen, zweifach' },
    { name: 'langtext', label: 'Langtext', art: 'mehrzeilig', hinweis: 'Steht im Angebot unter dem Kurztext. Beschreib, was genau gemacht wird.' },
    { name: 'nummer', label: 'Nummer', platzhalter: 'z. B. M-200' },
    { name: 'kategorie', label: 'Kategorie', platzhalter: 'z. B. Anstrich' },
    { name: 'einheit', label: 'Einheit', art: 'auswahl', pflicht: true, optionen: einheiten.map((e) => ({ wert: e, label: e })) },
    { name: 'leistungsart', label: 'Art', art: 'auswahl', pflicht: true, optionen: Object.entries(LEISTUNGSARTEN).map(([wert, label]) => ({ wert, label })) },
    { name: 'preis_cents', label: 'Verkaufspreis netto', art: 'betrag', pflicht: true, hinweis: (w) => preisHinweis(w, vorgaben) },
    { name: 'ek_cents', label: 'Einkaufspreis netto', art: 'betrag', hinweis: 'Je Einheit. Für Marge und Kalkulation. Der Kunde sieht ihn nie.' },
    {
      name: 'aufschlag_prozent',
      label: 'Aufschlag auf den Einkauf in %',
      art: 'zahl',
      platzhalter: menge(vorgaben.aufschlagProzent),
      hinweis: 'Leer heißt: die Vorgabe deines Betriebs.',
    },
    { name: 'minuten', label: 'Arbeitszeit je Einheit in Minuten', art: 'zahl', hinweis: `Rechnet mit deinem Verrechnungssatz von ${euro(vorgaben.verrechnungssatzCents)} je Stunde.` },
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
    {
      name: 'lieferant_id',
      label: 'Lieferant',
      art: 'auswahl',
      optionen: lieferanten.map((l) => ({ wert: l.id, label: l.name })),
      hinweis: lieferanten.length === 0 ? 'Lieferanten legst du unter Bestellungen an.' : 'Bei wem du den Artikel bestellst.',
      zeigen: (w) => w.leistungsart === 'material' || w.leistungsart === 'geraet',
    },
    {
      name: 'lieferant_artikelnummer',
      label: 'Artikelnummer beim Lieferanten',
      zeigen: (w) => (w.leistungsart === 'material' || w.leistungsart === 'geraet') && w.lieferant_id !== null,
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
  const { betrieb } = useKontext()
  const { data: lieferanten = [] } = useQuery({ ...lieferantenAbfrage, enabled: offen })
  const waehlbar = lieferanten.filter((l) => l.aktiv || l.id === position?.lieferant_id)
  const start: Werte = {
    nummer: position?.nummer ?? null,
    kurztext: position?.kurztext ?? '',
    langtext: position?.langtext ?? null,
    einheit: position?.einheit ?? 'Stk',
    leistungsart: position?.leistungsart ?? 'lohn',
    preis_cents: position?.preis_cents ?? null,
    ek_cents: position?.ek_cents ?? null,
    aufschlag_prozent: position?.aufschlag_prozent ?? null,
    minuten: position?.minuten ?? null,
    ust_satz: String(position?.ust_satz ?? standardUst),
    kategorie: position?.kategorie ?? null,
    lieferant_id: position?.lieferant_id ?? null,
    lieferant_artikelnummer: position?.lieferant_artikelnummer ?? null,
    aktiv: position?.aktiv ?? true,
  }
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={position ? 'Leistung bearbeiten' : 'Neue Leistung'}>
      <Formular
        key={position?.id ?? 'neu'}
        felder={felder(start.einheit, waehlbar, { verrechnungssatzCents: betrieb.stundensatz_cents, aufschlagProzent: betrieb.material_aufschlag_prozent })}
        start={start}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          if (werte.preis_cents !== null && werte.preis_cents < 0) throw new Error('Der Verkaufspreis kann nicht negativ sein.')
          if ((werte.aufschlag_prozent ?? 0) < 0 || (werte.minuten ?? 0) < 0) throw new Error('Aufschlag und Arbeitszeit können nicht negativ sein.')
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
              aufschlag_prozent: werte.aufschlag_prozent,
              minuten: werte.minuten,
              ust_satz: Number(werte.ust_satz),
              kategorie: werte.kategorie,
              lieferant_id: werte.lieferant_id,
              lieferant_artikelnummer: werte.lieferant_id ? werte.lieferant_artikelnummer : null,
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
