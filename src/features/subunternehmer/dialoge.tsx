import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import {
  EINSATZ_STATUS,
  subunternehmerAuswahlAbfrage,
  useEinsatzSpeichern,
  useNachweisSpeichern,
  useSubunternehmerSpeichern,
  type EinsatzMitBezug,
  type Nachweis,
  type Subunternehmer,
} from './abfragen'
import { NACHWEIS_ARTEN } from './nachweise'

// --- Stammdaten --------------------------------------------------------------

type SubWerte = {
  name: string
  gewerk: string | null
  ansprechpartner: string | null
  telefon: string | null
  email: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  ust_id: string | null
  steuernummer: string | null
  stundensatz_cents: number | null
  aktiv: boolean
  notiz: string | null
}

const SUB_FELDER: FeldDef<SubWerte>[] = [
  { name: 'name', label: 'Firma', pflicht: true, spalten: 2 },
  { name: 'gewerk', label: 'Gewerk', platzhalter: 'z. B. Elektro, Fliesen, Gerüstbau' },
  { name: 'ansprechpartner', label: 'Ansprechpartner' },
  { name: 'telefon', label: 'Telefon', art: 'tel' },
  { name: 'email', label: 'E-Mail', art: 'email' },
  { name: 'strasse', label: 'Straße und Hausnummer', spalten: 2 },
  { name: 'plz', label: 'PLZ' },
  { name: 'ort', label: 'Ort' },
  { name: 'ust_id', label: 'USt-IdNr.' },
  { name: 'steuernummer', label: 'Steuernummer' },
  { name: 'stundensatz_cents', label: 'Stundensatz netto', art: 'betrag', hinweis: 'Nur zur Orientierung bei Einsätzen.' },
  { name: 'aktiv', label: 'Aktiv', art: 'haken', hinweis: 'Inaktive Subunternehmer bleiben mit ihren Einsätzen erhalten, stehen aber nicht mehr in der Liste.' },
  { name: 'notiz', label: 'Notiz', art: 'mehrzeilig' },
]

export function SubunternehmerDialog({
  offen,
  onOffen,
  sub,
  onGespeichert,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  sub?: Subunternehmer
  onGespeichert?: (s: Subunternehmer) => void
}) {
  const speichern = useSubunternehmerSpeichern()
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={sub ? 'Subunternehmer bearbeiten' : 'Neuer Subunternehmer'}>
      <Formular
        key={sub?.id ?? 'neu'}
        felder={SUB_FELDER}
        start={{
          name: sub?.name ?? '',
          gewerk: sub?.gewerk ?? null,
          ansprechpartner: sub?.ansprechpartner ?? null,
          telefon: sub?.telefon ?? null,
          email: sub?.email ?? null,
          strasse: sub?.strasse ?? null,
          plz: sub?.plz ?? null,
          ort: sub?.ort ?? null,
          ust_id: sub?.ust_id ?? null,
          steuernummer: sub?.steuernummer ?? null,
          stundensatz_cents: sub?.stundensatz_cents ?? null,
          aktiv: sub?.aktiv ?? true,
          notiz: sub?.notiz ?? null,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          const gespeichert = await speichern.mutateAsync({ id: sub?.id, werte })
          toast.success(sub ? 'Gespeichert' : 'Subunternehmer angelegt')
          onOffen(false)
          onGespeichert?.(gespeichert)
        }}
      />
    </Dialog>
  )
}

// --- Nachweise ---------------------------------------------------------------

type NachweisWerte = { art: string; bezeichnung: string | null; ausgestellt_am: string | null; gueltig_bis: string | null; notiz: string | null }

const NACHWEIS_FELDER: FeldDef<NachweisWerte>[] = [
  { name: 'art', label: 'Art', art: 'auswahl', pflicht: true, optionen: Object.entries(NACHWEIS_ARTEN).map(([wert, label]) => ({ wert, label })), spalten: 2 },
  { name: 'bezeichnung', label: 'Bezeichnung', hinweis: 'Zum Beispiel Versicherer oder Bescheinigungsnummer.', spalten: 2 },
  { name: 'ausgestellt_am', label: 'Ausgestellt am', art: 'datum' },
  { name: 'gueltig_bis', label: 'Gültig bis', art: 'datum', hinweis: 'Leer lassen, wenn der Nachweis nicht befristet ist.' },
  { name: 'notiz', label: 'Notiz', art: 'mehrzeilig' },
]

export function NachweisDialog({ offen, onOffen, subId, nachweis }: { offen: boolean; onOffen: (o: boolean) => void; subId: string; nachweis?: Nachweis }) {
  const speichern = useNachweisSpeichern()
  return (
    <Dialog
      offen={offen}
      onOffen={onOffen}
      titel={nachweis ? 'Nachweis bearbeiten' : 'Neuer Nachweis'}
      beschreibung={nachweis ? undefined : 'Das Dokument selbst lädst du danach an der Karte hoch.'}
    >
      <Formular
        key={nachweis?.id ?? 'neu'}
        felder={NACHWEIS_FELDER}
        start={{
          art: nachweis?.art ?? 'freistellung_48b',
          bezeichnung: nachweis?.bezeichnung ?? null,
          ausgestellt_am: nachweis?.ausgestellt_am ?? null,
          gueltig_bis: nachweis?.gueltig_bis ?? null,
          notiz: nachweis?.notiz ?? null,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          if (werte.ausgestellt_am && werte.gueltig_bis && werte.gueltig_bis < werte.ausgestellt_am) {
            throw new Error('„Gültig bis“ liegt vor „Ausgestellt am“.')
          }
          await speichern.mutateAsync({ id: nachweis?.id, werte: { ...werte, subunternehmer_id: subId } })
          toast.success(nachweis ? 'Nachweis gespeichert' : 'Nachweis angelegt')
          onOffen(false)
        }}
      />
    </Dialog>
  )
}

// --- Einsätze ----------------------------------------------------------------

type EinsatzWerte = {
  subunternehmer_id: string | null
  auftrag_id: string | null
  bezeichnung: string
  status: string
  soll_cents: number | null
  ist_cents: number | null
  stunden_soll: number | null
  stunden_ist: number | null
  notiz: string | null
}

/**
 * Einsatz anlegen oder bearbeiten. Je nach Aufrufer steht der Subunternehmer
 * (Detailseite) oder der Auftrag (Auftragsseite) schon fest, das andere wird gewählt.
 */
export function EinsatzDialog({
  offen,
  onOffen,
  subId,
  auftragId,
  einsatz,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  subId?: string
  auftragId?: string
  einsatz?: EinsatzMitBezug
}) {
  const speichern = useEinsatzSpeichern()
  const { data: auftraege = [] } = useQuery({ ...auftraegeAuswahlAbfrage, enabled: offen && !auftragId })
  const { data: subs = [] } = useQuery({ ...subunternehmerAuswahlAbfrage, enabled: offen && !subId })

  const auftragOptionen = auftraege.map((a) => ({ wert: a.id, label: `${a.nummer ?? 'Ohne Nr.'} ${a.titel}` }))
  if (einsatz?.auftraege && !auftragOptionen.some((o) => o.wert === einsatz.auftrag_id)) {
    auftragOptionen.unshift({ wert: einsatz.auftrag_id, label: `${einsatz.auftraege.nummer ?? 'Ohne Nr.'} ${einsatz.auftraege.titel}` })
  }
  const subOptionen = subs.filter((s) => s.aktiv || s.id === einsatz?.subunternehmer_id).map((s) => ({ wert: s.id, label: s.gewerk ? `${s.name} · ${s.gewerk}` : s.name }))

  const felder: FeldDef<EinsatzWerte>[] = [
    { name: 'subunternehmer_id', label: 'Subunternehmer', art: 'auswahl', pflicht: true, optionen: subOptionen, spalten: 2, zeigen: () => !subId },
    { name: 'auftrag_id', label: 'Auftrag', art: 'auswahl', pflicht: true, optionen: auftragOptionen, spalten: 2, zeigen: () => !auftragId },
    { name: 'bezeichnung', label: 'Bezeichnung', pflicht: true, platzhalter: 'z. B. Fliesenarbeiten Bad OG', spalten: 2 },
    { name: 'status', label: 'Status', art: 'auswahl', pflicht: true, optionen: Object.entries(EINSATZ_STATUS).map(([wert, v]) => ({ wert, label: v.label })), spalten: 2 },
    { name: 'soll_cents', label: 'Soll (Euro netto)', art: 'betrag', hinweis: 'Vereinbarter Preis.' },
    { name: 'ist_cents', label: 'Ist (Euro netto)', art: 'betrag', hinweis: 'Bisher aufgelaufen oder abgerechnet.' },
    { name: 'stunden_soll', label: 'Stunden Soll', art: 'zahl' },
    { name: 'stunden_ist', label: 'Stunden Ist', art: 'zahl' },
    { name: 'notiz', label: 'Notiz', art: 'mehrzeilig' },
  ]

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={einsatz ? 'Einsatz bearbeiten' : 'Neuer Einsatz'}>
      <Formular
        key={einsatz?.id ?? 'neu'}
        felder={felder}
        start={{
          subunternehmer_id: einsatz?.subunternehmer_id ?? subId ?? null,
          auftrag_id: einsatz?.auftrag_id ?? auftragId ?? null,
          bezeichnung: einsatz?.bezeichnung ?? '',
          status: einsatz?.status ?? 'geplant',
          soll_cents: einsatz?.soll_cents ?? null,
          ist_cents: einsatz?.ist_cents ?? null,
          stunden_soll: einsatz?.stunden_soll ?? null,
          stunden_ist: einsatz?.stunden_ist ?? null,
          notiz: einsatz?.notiz ?? null,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (w) => {
          if (!w.subunternehmer_id || !w.auftrag_id) throw new Error('Wähl Subunternehmer und Auftrag.')
          if ((w.soll_cents ?? 0) < 0 || (w.ist_cents ?? 0) < 0 || (w.stunden_soll ?? 0) < 0 || (w.stunden_ist ?? 0) < 0) {
            throw new Error('Beträge und Stunden dürfen nicht negativ sein.')
          }
          await speichern.mutateAsync({
            id: einsatz?.id,
            werte: { ...w, subunternehmer_id: w.subunternehmer_id, auftrag_id: w.auftrag_id, soll_cents: w.soll_cents ?? 0, ist_cents: w.ist_cents ?? 0 },
          })
          toast.success(einsatz ? 'Einsatz gespeichert' : 'Einsatz angelegt')
          onOffen(false)
        }}
      />
    </Dialog>
  )
}
