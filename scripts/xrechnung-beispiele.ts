// Erzeugt Beispiel-XRechnungen für die Prüfung mit dem KoSIT-Validator.
// Aufruf: pnpm tsx scripts/xrechnung-beispiele.ts <zielordner>
// Die Prüfung selbst beschreibt docs/e-rechnung.md.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { xrechnungXml, type ERechnungDaten } from '../src/features/rechnungen/erechnung'

const ziel = process.argv[2] ?? 'xrechnung-beispiele'
mkdirSync(ziel, { recursive: true })

const basis: ERechnungDaten = {
  nummer: 'RE-2026-0001',
  typ: 'rechnung',
  datum: '2026-12-01',
  faellig_am: '2026-12-15',
  leistung_von: '2026-11-17',
  leistung_bis: '2026-11-21',
  bemerkung: 'Wohnzimmer & Flur streichen',
  kaeuferreferenz: 'K-0001',
  reverse_charge: false,
  kleinunternehmer: false,
  verkaeufer: {
    name: 'Malermeister Kett',
    strasse: 'Werkstr. 1',
    plz: '68219',
    ort: 'Mannheim',
    email: 'buero@kett.example',
    telefon: '0621 123456',
    ansprechpartner: 'Kai Kett',
    steuernummer: '38/123/45678',
    ust_id: 'DE123456789',
  },
  kaeufer: { name: 'Petra Wagner', strasse: 'Lindenstr. 4', plz: '68163', ort: 'Mannheim', email: 'petra@wagner.example' },
  iban: 'DE02120300000000202051',
  bic: 'BYLADEM1001',
  positionen: [
    { art: 'titel', kurztext: 'Malerarbeiten', menge: 1, einheit: 'Stk', einzelpreis_cents: 0, rabatt_prozent: 0, ust_satz: 19 },
    {
      art: 'position',
      kurztext: 'Wände streichen, zweifach',
      langtext: 'Dispersionsfarbe weiß, inkl. Abkleben',
      menge: 86.5,
      einheit: 'm²',
      einzelpreis_cents: 1250,
      rabatt_prozent: 0,
      ust_satz: 19,
    },
    { art: 'position', kurztext: 'Decke streichen', menge: 32, einheit: 'm²', einzelpreis_cents: 1400, rabatt_prozent: 10, ust_satz: 19 },
    { art: 'position', kurztext: 'Farbe Premiumweiß', menge: 3, einheit: 'Eimer', einzelpreis_cents: 8990, rabatt_prozent: 0, ust_satz: 19 },
    { art: 'position', kurztext: 'Fachbuch Farbenlehre', menge: 1, einheit: 'Stk', einzelpreis_cents: 2990, rabatt_prozent: 0, ust_satz: 7 },
  ],
}

const ohneUst = basis.positionen.map((p) => ({ ...p, ust_satz: 0 }))

const beispiele: Record<string, ERechnungDaten> = {
  '01-rechnung': basis,
  '02-abschlag': {
    ...basis,
    nummer: 'RE-2026-0002',
    typ: 'abschlag',
    positionen: [
      { art: 'position', kurztext: '1. Abschlag zu Auftrag AU-2026-0001', menge: 1, einheit: 'psch', einzelpreis_cents: 52625, rabatt_prozent: 0, ust_satz: 19 },
    ],
  },
  '03-schlussrechnung': { ...basis, nummer: 'RE-2026-0003', typ: 'schluss', abschlaege_brutto_cents: 62624 },
  '04-storno': {
    ...basis,
    nummer: 'RE-2026-0004',
    typ: 'storno',
    positionen: basis.positionen.map((p) => ({ ...p, menge: -p.menge })),
    storno_von: { nummer: 'RE-2026-0001', datum: '2026-12-01' },
  },
  '05-kleinunternehmer': {
    ...basis,
    nummer: 'RE-2026-0005',
    kleinunternehmer: true,
    positionen: ohneUst,
    verkaeufer: { ...basis.verkaeufer, ust_id: null },
  },
  '06-paragraf-13b': {
    ...basis,
    nummer: 'RE-2026-0006',
    reverse_charge: true,
    positionen: ohneUst,
    kaeufer: { name: 'Bau GmbH', strasse: 'Hafenstr. 9', plz: '68159', ort: 'Mannheim', email: 'rechnung@bau.example', ust_id: 'DE987654321' },
  },
  '07-behoerde-leitweg': {
    ...basis,
    nummer: 'RE-2026-0007',
    kaeuferreferenz: '08222000-12345-06',
    bestellreferenz: 'B-2026-778',
    kaeufer: { name: 'Stadt Mannheim, Fachbereich Bau', strasse: 'Rathaus E 5', plz: '68159', ort: 'Mannheim', email: 'xrechnung@mannheim.example' },
  },
}

for (const [name, daten] of Object.entries(beispiele)) {
  writeFileSync(join(ziel, `${name}.xml`), xrechnungXml(daten))
}
console.log(`${Object.keys(beispiele).length} Beispiele in ${ziel}`)
