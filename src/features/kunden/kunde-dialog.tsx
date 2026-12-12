import { toast } from 'sonner'
import { Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { ANFRAGE_QUELLEN, KUNDEN_ARTEN } from '#/lib/status'
import { OBJEKT_TYPEN, useKundeSpeichern, useObjektSpeichern, type Kunde, type Objekt } from './abfragen'

type KundeWerte = {
  art: string
  firma: string | null
  anrede: string | null
  vorname: string | null
  nachname: string | null
  email: string | null
  telefon: string | null
  mobil: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  ust_id: string | null
  leitweg_id: string | null
  zahlungsziel_tage: number | null
  reverse_charge: boolean
  quelle: string | null
  notiz: string | null
}

const optionen = (o: Record<string, string>) => Object.entries(o).map(([wert, label]) => ({ wert, label }))

const KUNDE_FELDER: FeldDef<KundeWerte>[] = [
  { name: 'art', label: 'Art', art: 'auswahl', pflicht: true, optionen: optionen(KUNDEN_ARTEN) },
  { name: 'firma', label: 'Firma / Einrichtung', zeigen: (w) => w.art !== 'privat' },
  { name: 'anrede', label: 'Anrede', art: 'auswahl', optionen: ['Frau', 'Herr', 'Familie', 'Eheleute'].map((a) => ({ wert: a, label: a })) },
  { name: 'vorname', label: 'Vorname' },
  { name: 'nachname', label: 'Nachname' },
  { name: 'email', label: 'E-Mail', art: 'email' },
  { name: 'telefon', label: 'Telefon', art: 'tel' },
  { name: 'mobil', label: 'Mobil', art: 'tel' },
  { name: 'strasse', label: 'Straße und Hausnummer', spalten: 2 },
  { name: 'plz', label: 'PLZ' },
  { name: 'ort', label: 'Ort' },
  { name: 'ust_id', label: 'USt-IdNr.', zeigen: (w) => w.art !== 'privat' },
  { name: 'leitweg_id', label: 'Leitweg-ID', hinweis: 'Für E-Rechnungen an Behörden.', zeigen: (w) => w.art === 'oeffentlich' },
  { name: 'zahlungsziel_tage', label: 'Zahlungsziel in Tagen', art: 'ganzzahl', platzhalter: 'wie im Betrieb eingestellt' },
  {
    name: 'reverse_charge',
    label: 'Steuerschuldumkehr nach § 13b UStG',
    art: 'haken',
    spalten: 2,
    hinweis: 'Für Bauleistungen an andere Bauunternehmer: Neue Rechnungen an diesen Kunden starten ohne Umsatzsteuer. In der Rechnung lässt es sich noch ändern.',
    zeigen: (w) => w.art !== 'privat',
  },
  { name: 'quelle', label: 'Gekommen über', art: 'auswahl', optionen: optionen(ANFRAGE_QUELLEN) },
  { name: 'notiz', label: 'Notiz', art: 'mehrzeilig' },
]

export function KundeDialog({ offen, onOffen, kunde, onGespeichert }: { offen: boolean; onOffen: (o: boolean) => void; kunde?: Kunde; onGespeichert?: (k: Kunde) => void }) {
  const speichern = useKundeSpeichern()
  const start: KundeWerte = {
    art: kunde?.art ?? 'privat',
    firma: kunde?.firma ?? null,
    anrede: kunde?.anrede ?? null,
    vorname: kunde?.vorname ?? null,
    nachname: kunde?.nachname ?? null,
    email: kunde?.email ?? null,
    telefon: kunde?.telefon ?? null,
    mobil: kunde?.mobil ?? null,
    strasse: kunde?.strasse ?? null,
    plz: kunde?.plz ?? null,
    ort: kunde?.ort ?? null,
    ust_id: kunde?.ust_id ?? null,
    leitweg_id: kunde?.leitweg_id ?? null,
    zahlungsziel_tage: kunde?.zahlungsziel_tage ?? null,
    reverse_charge: kunde?.reverse_charge ?? false,
    quelle: kunde?.quelle ?? null,
    notiz: kunde?.notiz ?? null,
  }
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={kunde ? 'Kunde bearbeiten' : 'Neuer Kunde'}>
      <Formular
        key={kunde?.id ?? 'neu'}
        felder={KUNDE_FELDER}
        start={start}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          if (!werte.firma && !werte.vorname && !werte.nachname) throw new Error('Gib einen Namen oder eine Firma an.')
          const gespeichert = await speichern.mutateAsync({
            id: kunde?.id,
            // Privatkunden schulden die Umsatzsteuer nie selbst.
            werte: { ...werte, firma: werte.art === 'privat' ? null : werte.firma, reverse_charge: werte.art !== 'privat' && werte.reverse_charge, quelle: werte.quelle as Kunde['quelle'] },
          })
          toast.success(kunde ? 'Kunde gespeichert' : 'Kunde angelegt')
          onOffen(false)
          onGespeichert?.(gespeichert)
        }}
      />
    </Dialog>
  )
}

type ObjektWerte = {
  bezeichnung: string
  objekttyp: string | null
  baujahr: number | null
  strasse: string | null
  plz: string | null
  ort: string | null
  notiz: string | null
}

const OBJEKT_FELDER: FeldDef<ObjektWerte>[] = [
  { name: 'bezeichnung', label: 'Bezeichnung', pflicht: true, platzhalter: 'z. B. Wohnhaus, Praxis, Halle 2', spalten: 2 },
  { name: 'objekttyp', label: 'Art des Objekts', art: 'auswahl', optionen: Object.entries(OBJEKT_TYPEN).map(([wert, label]) => ({ wert, label })) },
  { name: 'baujahr', label: 'Baujahr', art: 'ganzzahl', platzhalter: 'z. B. 1978' },
  { name: 'strasse', label: 'Straße und Hausnummer', spalten: 2 },
  { name: 'plz', label: 'PLZ' },
  { name: 'ort', label: 'Ort' },
  { name: 'notiz', label: 'Notiz', art: 'mehrzeilig', platzhalter: 'Zugang, Schlüssel, Parken …' },
]

/** Die Maske eines Objekts. Die Anschrift ist mit der des Kunden vorbelegt. */
export function ObjektFormular({ kunde, objekt, onFertig, onAbbrechen }: { kunde: Kunde; objekt?: Objekt; onFertig: (o: Objekt) => void; onAbbrechen: () => void }) {
  const speichern = useObjektSpeichern()
  return (
      <Formular
        key={objekt?.id ?? `neu-${kunde.id}`}
        felder={OBJEKT_FELDER}
        start={{
          bezeichnung: objekt?.bezeichnung ?? '',
          objekttyp: objekt?.objekttyp ?? null,
          baujahr: objekt?.baujahr ?? null,
          strasse: objekt?.strasse ?? kunde.strasse,
          plz: objekt?.plz ?? kunde.plz,
          ort: objekt?.ort ?? kunde.ort,
          notiz: objekt?.notiz ?? null,
        }}
        absenden="Speichern"
        onAbbrechen={onAbbrechen}
        onAbsenden={async (werte) => {
          if (werte.baujahr !== null && (werte.baujahr < 1500 || werte.baujahr > 2100)) throw new Error('Das Baujahr liegt zwischen 1500 und 2100.')
          const gespeichert = await speichern.mutateAsync({ id: objekt?.id, werte: { ...werte, kunde_id: kunde.id } })
          toast.success('Objekt gespeichert')
          onFertig(gespeichert)
        }}
      />
  )
}

export function ObjektDialog({ offen, onOffen, kunde, objekt }: { offen: boolean; onOffen: (o: boolean) => void; kunde: Kunde; objekt?: Objekt }) {
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={objekt ? 'Objekt bearbeiten' : 'Neues Objekt'} beschreibung={`Einsatzort von ${kunde.anzeigename}`}>
      <ObjektFormular kunde={kunde} objekt={objekt} onFertig={() => onOffen(false)} onAbbrechen={() => onOffen(false)} />
    </Dialog>
  )
}
