import { toast } from 'sonner'
import { Karte, KartenKopf, Meldung } from '#/components/ui/bausteine'
import { Formular, type FeldDef } from '#/components/formular'
import { GEWERKE, useKontext, type Gewerk } from '#/lib/kontext'
import { ibanGruppiert, ibanGueltig, useBetriebSpeichern } from './abfragen'

// Stammdaten des Betriebs in fünf Blöcken. Jeder Block speichert für sich,
// damit eine Änderung an der Bankverbindung nicht an einem leeren Feld im
// Textblock hängen bleibt.

type Stamm = {
  name: string
  inhaber: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  telefon: string | null
  email: string | null
  website: string | null
  gewerk: Gewerk
}

type Steuer = {
  steuernummer: string | null
  ust_id: string | null
  handelsregister: string | null
  kleinunternehmer: boolean
  bank_name: string | null
  iban: string | null
  bic: string | null
}

type Vorgaben = {
  zahlungsziel_tage: number | null
  angebot_gueltig_tage: number | null
  stundensatz_cents: number | null
  material_aufschlag_prozent: number | null
  skonto_prozent: number | null
  skonto_tage: number | null
  mahnung1: number | null
  mahnung2: number | null
  mahnung3: number | null
}

type Texte = {
  angebot_vortext: string | null
  angebot_nachtext: string | null
  rechnung_vortext: string | null
  rechnung_nachtext: string | null
}

type Datev = {
  kontenrahmen: string
  datev_berater_nr: string | null
  datev_mandant_nr: string | null
}

const STAMM_FELDER: FeldDef<Stamm>[] = [
  { name: 'name', label: 'Name des Betriebs', pflicht: true, spalten: 2, hinweis: 'So steht er auf Angeboten und Rechnungen.' },
  { name: 'inhaber', label: 'Inhaber / Geschäftsführung' },
  {
    name: 'gewerk',
    label: 'Gewerk',
    art: 'auswahl',
    pflicht: true,
    optionen: (Object.keys(GEWERKE) as Gewerk[]).map((g) => ({ wert: g, label: GEWERKE[g].name })),
  },
  { name: 'strasse', label: 'Straße und Hausnummer', spalten: 2 },
  { name: 'plz', label: 'PLZ' },
  { name: 'ort', label: 'Ort' },
  { name: 'telefon', label: 'Telefon', art: 'tel' },
  { name: 'email', label: 'E-Mail', art: 'email' },
  { name: 'website', label: 'Website', platzhalter: 'www.dein-betrieb.de', spalten: 2 },
]

const STEUER_FELDER: FeldDef<Steuer>[] = [
  { name: 'steuernummer', label: 'Steuernummer', platzhalter: '38/123/45678' },
  { name: 'ust_id', label: 'USt-IdNr.', platzhalter: 'DE123456789' },
  { name: 'handelsregister', label: 'Handelsregister', platzhalter: 'Amtsgericht Mannheim, HRB 12345', spalten: 2 },
  {
    name: 'kleinunternehmer',
    label: 'Kleinunternehmer nach § 19 UStG',
    art: 'haken',
    spalten: 2,
    hinweis: 'Du weist keine Umsatzsteuer aus. Rechnungen lassen sich dann nur mit 0 % Umsatzsteuer festschreiben.',
  },
  { name: 'bank_name', label: 'Bank', spalten: 2 },
  { name: 'iban', label: 'IBAN', platzhalter: 'DE02 1203 0000 0000 2020 51' },
  { name: 'bic', label: 'BIC' },
]

const VORGABEN_FELDER: FeldDef<Vorgaben>[] = [
  { name: 'zahlungsziel_tage', label: 'Zahlungsziel in Tagen', art: 'ganzzahl', pflicht: true, hinweis: 'Gilt für neue Rechnungen, wenn beim Kunden nichts anderes steht.' },
  { name: 'angebot_gueltig_tage', label: 'Angebote gültig für Tage', art: 'ganzzahl', pflicht: true },
  { name: 'stundensatz_cents', label: 'Stundensatz netto', art: 'betrag', pflicht: true, hinweis: 'Dein Verrechnungssatz je Stunde in Euro.' },
  {
    name: 'material_aufschlag_prozent',
    label: 'Aufschlag auf Material in %',
    art: 'zahl',
    platzhalter: '0',
    hinweis: 'Für die Kalkulation im Angebot: Einkauf plus Aufschlag. Gilt, wenn an der Leistung kein eigener Aufschlag steht.',
  },
  { name: 'skonto_prozent', label: 'Skonto in %', art: 'zahl', platzhalter: '0', hinweis: 'Vorgabe für neue Rechnungen. 0 heißt: kein Skonto.' },
  {
    name: 'skonto_tage',
    label: 'Skonto bei Zahlung binnen Tagen',
    art: 'ganzzahl',
    zeigen: (w) => (w.skonto_prozent ?? 0) > 0,
    hinweis: 'Muss kürzer sein als das Zahlungsziel.',
  },
  { name: 'mahnung1', label: 'Gebühr Zahlungserinnerung', art: 'betrag', hinweis: 'Stufe 1. Üblich: keine Gebühr.' },
  { name: 'mahnung2', label: 'Gebühr Mahnung', art: 'betrag', hinweis: 'Stufe 2.' },
  { name: 'mahnung3', label: 'Gebühr letzte Mahnung', art: 'betrag', hinweis: 'Stufe 3.' },
]

const TEXTE_FELDER: FeldDef<Texte>[] = [
  { name: 'angebot_vortext', label: 'Angebot: Text vor den Positionen', art: 'mehrzeilig', platzhalter: 'vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen an:' },
  { name: 'angebot_nachtext', label: 'Angebot: Text nach den Positionen', art: 'mehrzeilig', platzhalter: 'Wir freuen uns auf Ihren Auftrag.' },
  { name: 'rechnung_vortext', label: 'Rechnung: Text vor den Positionen', art: 'mehrzeilig', platzhalter: 'für die ausgeführten Arbeiten berechnen wir:' },
  { name: 'rechnung_nachtext', label: 'Rechnung: Text nach den Positionen', art: 'mehrzeilig', platzhalter: 'Vielen Dank für Ihren Auftrag.' },
]

const DATEV_FELDER: FeldDef<Datev>[] = [
  {
    name: 'kontenrahmen',
    label: 'Kontenrahmen',
    art: 'auswahl',
    pflicht: true,
    spalten: 2,
    optionen: [
      { wert: 'SKR03', label: 'SKR03' },
      { wert: 'SKR04', label: 'SKR04' },
    ],
    hinweis: 'Frag deinen Steuerberater, wenn du unsicher bist.',
  },
  { name: 'datev_berater_nr', label: 'Beraternummer' },
  { name: 'datev_mandant_nr', label: 'Mandantennummer' },
]

function imBereich(wert: number | null, von: number, bis: number, was: string): number {
  if (wert === null || !Number.isInteger(wert) || wert < von || wert > bis) {
    throw new Error(`${was}: Bitte eine ganze Zahl zwischen ${von} und ${bis} eingeben.`)
  }
  return wert
}

export function BetriebReiter() {
  const { betrieb } = useKontext()
  const speichern = useBetriebSpeichern(betrieb.id)
  const fertig = () => toast.success('Gespeichert')

  const fehlend = [
    !betrieb.strasse?.trim() || !betrieb.plz?.trim() || !betrieb.ort?.trim() ? 'die Anschrift' : null,
    !betrieb.steuernummer?.trim() && !betrieb.ust_id?.trim() ? 'Steuernummer oder USt-IdNr.' : null,
  ].filter(Boolean)

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      {fehlend.length > 0 && (
        <Meldung variante="hinweis">
          <strong>Für Rechnungen fehlt noch etwas:</strong> {fehlend.join(' und ')}. Ohne diese Angaben lässt sich keine Rechnung festschreiben.
        </Meldung>
      )}

      <Karte>
        <KartenKopf titel="Betrieb" />
        <div className="p-5">
          <Formular
            felder={STAMM_FELDER}
            start={{
              name: betrieb.name,
              inhaber: betrieb.inhaber,
              strasse: betrieb.strasse,
              plz: betrieb.plz,
              ort: betrieb.ort,
              telefon: betrieb.telefon,
              email: betrieb.email,
              website: betrieb.website,
              gewerk: betrieb.gewerke[0] ?? 'maler',
            }}
            absenden="Speichern"
            onAbsenden={async ({ gewerk, ...werte }) => {
              // Das gewählte Gewerk steht vorn, weitere bleiben erhalten.
              const gewerke = [gewerk, ...betrieb.gewerke.filter((g) => g !== gewerk)]
              await speichern.mutateAsync({ ...werte, gewerke })
              fertig()
            }}
          />
        </div>
      </Karte>

      <Karte>
        <KartenKopf titel="Steuer und Bank" />
        <div className="p-5">
          <Formular
            felder={STEUER_FELDER}
            start={{
              steuernummer: betrieb.steuernummer,
              ust_id: betrieb.ust_id,
              handelsregister: betrieb.handelsregister,
              kleinunternehmer: betrieb.kleinunternehmer,
              bank_name: betrieb.bank_name,
              iban: betrieb.iban ? ibanGruppiert(betrieb.iban) : null,
              bic: betrieb.bic,
            }}
            absenden="Speichern"
            onAbsenden={async (werte) => {
              if (werte.iban && !ibanGueltig(werte.iban)) throw new Error('Die IBAN stimmt nicht. Prüf die Eingabe noch einmal.')
              await speichern.mutateAsync({
                ...werte,
                iban: werte.iban ? werte.iban.replace(/\s/g, '').toUpperCase() : null,
                bic: werte.bic ? werte.bic.replace(/\s/g, '').toUpperCase() : null,
                ust_id: werte.ust_id ? werte.ust_id.replace(/\s/g, '').toUpperCase() : null,
              })
              fertig()
            }}
          />
        </div>
      </Karte>

      <Karte>
        <KartenKopf titel="Vorgaben, Kalkulation und Mahngebühren" />
        <div className="p-5">
          <Formular
            felder={VORGABEN_FELDER}
            start={{
              zahlungsziel_tage: betrieb.zahlungsziel_tage,
              angebot_gueltig_tage: betrieb.angebot_gueltig_tage,
              stundensatz_cents: betrieb.stundensatz_cents,
              material_aufschlag_prozent: betrieb.material_aufschlag_prozent || null,
              skonto_prozent: betrieb.skonto_prozent || null,
              skonto_tage: betrieb.skonto_tage || null,
              mahnung1: betrieb.mahngebuehren_cents[0] ?? 0,
              mahnung2: betrieb.mahngebuehren_cents[1] ?? 0,
              mahnung3: betrieb.mahngebuehren_cents[2] ?? 0,
            }}
            absenden="Speichern"
            onAbsenden={async (werte) => {
              const gebuehren = [werte.mahnung1 ?? 0, werte.mahnung2 ?? 0, werte.mahnung3 ?? 0]
              if (gebuehren.some((g) => g < 0) || (werte.stundensatz_cents ?? 0) < 0) throw new Error('Beträge dürfen nicht negativ sein.')
              const aufschlag = werte.material_aufschlag_prozent ?? 0
              if (aufschlag < 0 || aufschlag > 500) throw new Error('Aufschlag auf Material: Bitte einen Wert zwischen 0 und 500 % eingeben.')
              const skonto = werte.skonto_prozent ?? 0
              if (skonto < 0 || skonto > 20) throw new Error('Skonto: Bitte einen Wert zwischen 0 und 20 % eingeben.')
              const zahlungsziel = imBereich(werte.zahlungsziel_tage, 0, 365, 'Zahlungsziel')
              const skontoTage = skonto > 0 ? imBereich(werte.skonto_tage, 1, 60, 'Skontofrist') : 0
              if (skonto > 0 && skontoTage > zahlungsziel) throw new Error('Die Skontofrist ist länger als das Zahlungsziel.')
              await speichern.mutateAsync({
                material_aufschlag_prozent: aufschlag,
                skonto_prozent: skonto,
                skonto_tage: skontoTage,
                zahlungsziel_tage: zahlungsziel,
                angebot_gueltig_tage: imBereich(werte.angebot_gueltig_tage, 1, 365, 'Angebotsgültigkeit'),
                stundensatz_cents: werte.stundensatz_cents ?? 0,
                mahngebuehren_cents: gebuehren,
              })
              fertig()
            }}
          />
        </div>
      </Karte>

      <Karte>
        <KartenKopf titel="Standardtexte" />
        <div className="p-5">
          <p className="mb-4 text-grau">Diese Texte stehen in jedem neuen Angebot und jeder neuen Rechnung. Im einzelnen Beleg kannst du sie ändern.</p>
          <Formular
            felder={TEXTE_FELDER}
            start={{
              angebot_vortext: betrieb.angebot_vortext,
              angebot_nachtext: betrieb.angebot_nachtext,
              rechnung_vortext: betrieb.rechnung_vortext,
              rechnung_nachtext: betrieb.rechnung_nachtext,
            }}
            absenden="Speichern"
            onAbsenden={async (werte) => {
              await speichern.mutateAsync(werte)
              fertig()
            }}
          />
        </div>
      </Karte>

      <Karte>
        <KartenKopf titel="DATEV" />
        <div className="p-5">
          <p className="mb-4 text-grau">Berater- und Mandantennummer stehen im Kopf des DATEV-Exports. Du findest sie in den Unterlagen deines Steuerberaters.</p>
          <Formular
            felder={DATEV_FELDER}
            start={{
              kontenrahmen: betrieb.kontenrahmen,
              datev_berater_nr: betrieb.datev_berater_nr,
              datev_mandant_nr: betrieb.datev_mandant_nr,
            }}
            absenden="Speichern"
            onAbsenden={async (werte) => {
              for (const nr of [werte.datev_berater_nr, werte.datev_mandant_nr]) {
                if (nr && !/^\d{1,7}$/.test(nr)) throw new Error('Berater- und Mandantennummer bestehen nur aus Ziffern.')
              }
              await speichern.mutateAsync(werte)
              fertig()
            }}
          />
        </div>
      </Karte>
    </div>
  )
}
