// DATEV-Buchungsstapel (EXTF, Formatkategorie 21 „Buchungsstapel“, Version 13)
// aus festgeschriebenen Rechnungen. Der Steuerberater liest die Datei über
// „Stapelverarbeitung“ ein.
//
// Buchungslogik:
//   Rechnung            Debitor an Erlöse (Automatikkonto je Steuersatz)
//   Abschlagsrechnung   Debitor an Erhaltene Anzahlungen
//   Schlussrechnung     Debitor an Erlöse über die volle Leistung,
//                       danach Erhaltene Anzahlungen an Debitor
//   Teilrechnung        wie eine Rechnung
//   Gutschrift          Erlöse an Debitor (Beträge im Minus)
//   Stornorechnung      wie das Original mit getauschtem Soll/Haben
//
// Die Kontenzuordnung folgt den Standardkonten von SKR03 und SKR04 und sollte
// einmal mit dem Steuerberater abgestimmt werden.

export type Kontenrahmen = 'SKR03' | 'SKR04'

export interface DatevSteuerzeile {
  satz: number
  netto_cents: number
  ust_cents: number
}

export interface DatevRechnung {
  nummer: string
  typ: 'rechnung' | 'abschlag' | 'schluss' | 'teil' | 'gutschrift' | 'storno'
  /** Typ der stornierten Rechnung, damit der Storno auf dieselben Konten läuft. */
  storno_typ?: 'rechnung' | 'abschlag' | 'schluss' | 'teil' | 'gutschrift' | null
  datum: string
  kunde_nummer: string | null
  kunde_name: string
  reverse_charge: boolean
  /** Netto und Umsatzsteuer je Steuersatz. Bei Stornos und Gutschriften negativ. */
  steuern: DatevSteuerzeile[]
  abschlaege_netto_cents: number
  abschlaege_ust_cents: number
}

export interface DatevOptionen {
  kontenrahmen: Kontenrahmen
  berater_nr?: string | null
  mandant_nr?: string | null
  kleinunternehmer: boolean
  von: string
  bis: string
  bezeichnung?: string
  /** Zeitpunkt der Erzeugung, für Tests einstellbar. */
  erzeugt?: Date
}

const KONTEN = {
  SKR03: { erloes19: 8400, erloes7: 8300, erloes0: 8200, kleinunternehmer: 8195, paragraf13b: 8337, anzahlung19: 1718, anzahlung7: 1711, anzahlung0: 1710 },
  SKR04: { erloes19: 4400, erloes7: 4300, erloes0: 4200, kleinunternehmer: 4185, paragraf13b: 4337, anzahlung19: 3272, anzahlung7: 3260, anzahlung0: 3250 },
} as const

function erloeskonto(satz: number, r: DatevRechnung, o: DatevOptionen): number {
  const k = KONTEN[o.kontenrahmen]
  if (r.reverse_charge) return k.paragraf13b
  if (o.kleinunternehmer) return k.kleinunternehmer
  return satz === 19 ? k.erloes19 : satz === 7 ? k.erloes7 : k.erloes0
}

function anzahlungskonto(satz: number, o: DatevOptionen): number {
  const k = KONTEN[o.kontenrahmen]
  return satz === 19 ? k.anzahlung19 : satz === 7 ? k.anzahlung7 : k.anzahlung0
}

/** Debitorenkonto aus der Kundennummer: K-0042 → 10042. Ohne Nummer das Sammelkonto 10000. */
export function debitorenkonto(kundeNummer: string | null): number {
  const ziffern = (kundeNummer ?? '').replace(/\D/g, '')
  const laufend = ziffern ? Number(ziffern) : 0
  return laufend > 0 && laufend < 60000 ? 10000 + laufend : 10000
}

interface Buchung {
  umsatz_cents: number
  konto: number
  gegenkonto: number
  datum: string
  beleg: string
  text: string
}

export function datevBuchungen(rechnungen: readonly DatevRechnung[], o: DatevOptionen): Buchung[] {
  const buchungen: Buchung[] = []
  for (const r of rechnungen) {
    const debitor = debitorenkonto(r.kunde_nummer)
    const basisTyp = r.typ === 'storno' ? (r.storno_typ ?? 'rechnung') : r.typ
    const vorsatz = r.typ === 'storno' ? 'Storno ' : r.typ === 'gutschrift' ? 'Gutschrift ' : ''
    const text = `${vorsatz}${r.kunde_name}`.slice(0, 60)
    for (const s of r.steuern) {
      const brutto = s.netto_cents + s.ust_cents
      if (brutto === 0) continue
      buchungen.push({
        umsatz_cents: brutto,
        konto: debitor,
        gegenkonto: basisTyp === 'abschlag' ? anzahlungskonto(s.satz, o) : erloeskonto(s.satz, r, o),
        datum: r.datum,
        beleg: r.nummer,
        text,
      })
    }
    // Schlussrechnung: verrechnete Abschläge aus den Anzahlungen ausbuchen.
    const abschlaege = r.abschlaege_netto_cents + r.abschlaege_ust_cents
    if (abschlaege !== 0) {
      const satz = r.abschlaege_ust_cents === 0 ? 0 : Math.round((r.abschlaege_ust_cents / r.abschlaege_netto_cents) * 100) === 7 ? 7 : 19
      buchungen.push({
        umsatz_cents: abschlaege,
        konto: anzahlungskonto(satz, o),
        gegenkonto: debitor,
        datum: r.datum,
        beleg: r.nummer,
        text: `Verrechnung Abschläge ${r.kunde_name}`.slice(0, 60),
      })
    }
  }
  return buchungen
}

const feld = (text: string) => `"${text.replace(/"/g, '""')}"`
const betrag = (cents: number) => (Math.abs(cents) / 100).toFixed(2).replace('.', ',')
const kompakt = (iso: string) => iso.slice(0, 10).replace(/-/g, '')

const SPALTEN = [
  'Umsatz (ohne Soll/Haben-Kz)',
  'Soll/Haben-Kennzeichen',
  'WKZ Umsatz',
  'Kurs',
  'Basis-Umsatz',
  'WKZ Basis-Umsatz',
  'Konto',
  'Gegenkonto (ohne BU-Schlüssel)',
  'BU-Schlüssel',
  'Belegdatum',
  'Belegfeld 1',
  'Belegfeld 2',
  'Skonto',
  'Buchungstext',
]

/** Der Buchungsstapel als Text mit CRLF. Für die Datei mit alsWindows1252() kodieren. */
export function datevBuchungsstapel(rechnungen: readonly DatevRechnung[], o: DatevOptionen): string {
  const jetzt = o.erzeugt ?? new Date()
  const stempel =
    `${jetzt.getFullYear()}${String(jetzt.getMonth() + 1).padStart(2, '0')}${String(jetzt.getDate()).padStart(2, '0')}` +
    `${String(jetzt.getHours()).padStart(2, '0')}${String(jetzt.getMinutes()).padStart(2, '0')}${String(jetzt.getSeconds()).padStart(2, '0')}000`
  const kopf = [
    feld('EXTF'),
    '700',
    '21',
    feld('Buchungsstapel'),
    '13',
    stempel,
    '',
    feld('PO'),
    feld(''),
    feld(''),
    (o.berater_nr ?? '').replace(/\D/g, '') || '1001',
    (o.mandant_nr ?? '').replace(/\D/g, '') || '1',
    `${o.von.slice(0, 4)}0101`,
    '4',
    kompakt(o.von),
    kompakt(o.bis),
    feld((o.bezeichnung ?? 'Polier Rechnungen').slice(0, 30)),
    feld(''),
    '1',
    '0',
    '0',
    feld('EUR'),
    '',
    '',
    '',
    '',
    feld(o.kontenrahmen === 'SKR03' ? '03' : '04'),
    '',
    '',
    feld(''),
    feld(''),
  ].join(';')

  const zeilen = datevBuchungen(rechnungen, o).map((b) =>
    [
      betrag(b.umsatz_cents),
      // Positiver Umsatz: Konto im Soll. Negativer Umsatz (Storno, Gutschrift): Konto im Haben.
      feld(b.umsatz_cents >= 0 ? 'S' : 'H'),
      feld('EUR'),
      '',
      '',
      '',
      String(b.konto),
      String(b.gegenkonto),
      feld(''),
      `${b.datum.slice(8, 10)}${b.datum.slice(5, 7)}`,
      feld(b.beleg.replace(/[^A-Za-z0-9$&%*+\-/]/g, '').slice(0, 36)),
      feld(''),
      '',
      feld(b.text),
    ].join(';'),
  )
  return [kopf, SPALTEN.join(';'), ...zeilen].join('\r\n') + '\r\n'
}

/** DATEV liest Windows-1252. Zeichen außerhalb des Zeichensatzes werden zu „?“. */
export function alsWindows1252(text: string): Uint8Array<ArrayBuffer> {
  const sonder: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97 }
  const bytes = new Uint8Array(new ArrayBuffer(text.length))
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    bytes[i] = code < 0x80 || (code >= 0xa0 && code <= 0xff) ? code : (sonder[text[i]] ?? 0x3f)
  }
  return bytes
}
