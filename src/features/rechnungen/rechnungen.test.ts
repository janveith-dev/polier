import { describe, expect, it } from 'vitest'
import { alsWindows1252, datevBuchungen, datevBuchungsstapel, debitorenkonto, type DatevRechnung } from './datev'
import { einheitCode, erechnungPruefen, xrechnungXml, type ERechnungDaten } from './erechnung'
import { giroCodeMatrix, giroCodeText } from './girocode'
import { mahntext } from './mahntexte'
import { nummerieren, titelSummen, lohnanteil } from '../belege/typen'

const rechnung: ERechnungDaten = {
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
  iban: 'DE02 1203 0000 0000 2020 51',
  bic: 'BYLADEM1001',
  positionen: [
    { art: 'titel', kurztext: 'Malerarbeiten', menge: 1, einheit: 'Stk', einzelpreis_cents: 0, rabatt_prozent: 0, ust_satz: 19 },
    { art: 'position', kurztext: 'Wände streichen <zweifach>', menge: 86.5, einheit: 'm²', einzelpreis_cents: 1250, rabatt_prozent: 0, ust_satz: 19 },
    { art: 'position', kurztext: 'Decke streichen', menge: 32, einheit: 'm²', einzelpreis_cents: 1400, rabatt_prozent: 10, ust_satz: 19 },
    { art: 'position', kurztext: 'Farbe Premiumweiß', menge: 3, einheit: 'Eimer', einzelpreis_cents: 8990, rabatt_prozent: 0, ust_satz: 19 },
  ],
}

const wert = (xml: string, element: string) => [...xml.matchAll(new RegExp(`<ram:${element}[^>]*>([^<]*)</ram:${element}>`, 'g'))].map((m) => m[1])

describe('XRechnung (CII)', () => {
  const xml = xrechnungXml(rechnung)

  it('trägt Kennung, Nummer, Typ und Datum', () => {
    expect(xml).toContain('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0')
    expect(xml).toContain('<ram:ID>RE-2026-0001</ram:ID>')
    expect(wert(xml, 'TypeCode')[0]).toBe('380')
    expect(xml).toContain('<udt:DateTimeString format="102">20261201</udt:DateTimeString>')
  })

  it('führt nur echte Positionen und weist Rabatte als Abschlag der Zeile aus', () => {
    expect(wert(xml, 'LineID')).toEqual(['1', '2', '3'])
    expect(wert(xml, 'LineTotalAmount')).toEqual(['1081.25', '403.20', '269.70', '1754.15'])
    // 32 × 14,00 = 448,00, abzüglich 10 % Rabatt = 44,80
    expect(xml).toContain('<ram:ActualAmount>44.80</ram:ActualAmount>')
    expect(xml).toContain('unitCode="MTK">86.5<')
  })

  it('rechnet die Summen wie der Rechenkern', () => {
    expect(wert(xml, 'TaxBasisTotalAmount')).toEqual(['1754.15'])
    expect(wert(xml, 'TaxTotalAmount')).toEqual(['333.29'])
    expect(wert(xml, 'GrandTotalAmount')).toEqual(['2087.44'])
    expect(wert(xml, 'DuePayableAmount')).toEqual(['2087.44'])
    expect(wert(xml, 'CalculatedAmount')).toEqual(['333.29'])
    expect(wert(xml, 'BasisAmount')).toEqual(['1754.15'])
  })

  it('maskiert Sonderzeichen', () => {
    expect(xml).toContain('Wände streichen &lt;zweifach&gt;')
    expect(xml).toContain('Wohnzimmer &amp; Flur streichen')
    expect(xml).not.toMatch(/<zweifach>/)
  })

  it('schreibt die IBAN ohne Leerzeichen und beide Steuerkennungen', () => {
    expect(xml).toContain('<ram:IBANID>DE02120300000000202051</ram:IBANID>')
    expect(xml).toContain('<ram:ID schemeID="VA">DE123456789</ram:ID>')
    expect(xml).toContain('<ram:ID schemeID="FC">38/123/45678</ram:ID>')
  })

  it('zieht bei der Schlussrechnung die Abschläge als Vorauszahlung ab', () => {
    const schluss = xrechnungXml({ ...rechnung, typ: 'schluss', abschlaege_brutto_cents: 62624 })
    expect(wert(schluss, 'TotalPrepaidAmount')).toEqual(['626.24'])
    expect(wert(schluss, 'DuePayableAmount')).toEqual(['1461.20'])
  })

  it('übermittelt Stornos als Gutschrift mit positiven Beträgen und Bezug zum Original', () => {
    const storno = xrechnungXml({
      ...rechnung,
      nummer: 'RE-2026-0003',
      typ: 'storno',
      positionen: rechnung.positionen.map((p) => ({ ...p, menge: -p.menge })),
      storno_von: { nummer: 'RE-2026-0001', datum: '2026-12-01' },
    })
    expect(wert(storno, 'TypeCode')[0]).toBe('381')
    expect(wert(storno, 'GrandTotalAmount')).toEqual(['2087.44'])
    expect(storno).toContain('<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>RE-2026-0001</ram:IssuerAssignedID>')
    expect(storno).not.toContain('>-')
  })

  it('kennzeichnet Kleinunternehmer und Steuerschuldumkehr', () => {
    const ohneUst = rechnung.positionen.map((p) => ({ ...p, ust_satz: 0 }))
    const klein = xrechnungXml({ ...rechnung, kleinunternehmer: true, positionen: ohneUst })
    expect(klein).toContain('<ram:CategoryCode>E</ram:CategoryCode>')
    expect(klein).toContain('§ 19 UStG')
    const rc = xrechnungXml({ ...rechnung, reverse_charge: true, positionen: ohneUst, kaeufer: { ...rechnung.kaeufer, ust_id: 'DE987654321' } })
    expect(rc).toContain('<ram:CategoryCode>AE</ram:CategoryCode>')
    expect(wert(rc, 'TaxTotalAmount')).toEqual(['0.00'])
  })

  it('meldet fehlende Pflichtangaben der XRechnung', () => {
    expect(erechnungPruefen(rechnung)).toEqual([])
    const luecken = erechnungPruefen({
      ...rechnung,
      iban: null,
      reverse_charge: true,
      verkaeufer: { ...rechnung.verkaeufer, email: null, telefon: null },
      kaeufer: { ...rechnung.kaeufer, email: null },
    })
    expect(luecken).toHaveLength(5)
  })

  it('übersetzt Einheiten in UN/ECE-Codes', () => {
    expect(einheitCode('m²')).toBe('MTK')
    expect(einheitCode('Std')).toBe('HUR')
    expect(einheitCode('psch')).toBe('LS')
    expect(einheitCode('Stk')).toBe('H87')
    expect(einheitCode('Sack')).toBe('C62')
  })
})

describe('DATEV-Buchungsstapel', () => {
  const basis = { datum: '2026-11-05', kunde_nummer: 'K-0042', kunde_name: 'Petra Wagner', reverse_charge: false, abschlaege_netto_cents: 0, abschlaege_ust_cents: 0 }
  const optionen = { kontenrahmen: 'SKR03' as const, kleinunternehmer: false, von: '2026-11-01', bis: '2026-11-30', erzeugt: new Date(2026, 11, 1, 8, 30, 0) }
  const rechnungen: DatevRechnung[] = [
    { ...basis, nummer: 'RE-2026-0001', typ: 'abschlag', steuern: [{ satz: 19, netto_cents: 52625, ust_cents: 9999 }] },
    {
      ...basis,
      nummer: 'RE-2026-0002',
      typ: 'schluss',
      datum: '2026-11-20',
      steuern: [{ satz: 19, netto_cents: 175415, ust_cents: 33329 }],
      abschlaege_netto_cents: 52625,
      abschlaege_ust_cents: 9999,
    },
    { ...basis, nummer: 'RE-2026-0003', typ: 'storno', storno_typ: 'rechnung', datum: '2026-11-25', steuern: [{ satz: 7, netto_cents: -10000, ust_cents: -700 }] },
  ]

  it('leitet das Debitorenkonto aus der Kundennummer ab', () => {
    expect(debitorenkonto('K-0042')).toBe(10042)
    expect(debitorenkonto(null)).toBe(10000)
    expect(debitorenkonto('K-99999')).toBe(10000)
  })

  it('bucht Abschläge auf Anzahlungen und verrechnet sie in der Schlussrechnung', () => {
    const b = datevBuchungen(rechnungen, optionen)
    expect(b.map((x) => [x.beleg, x.umsatz_cents, x.konto, x.gegenkonto])).toEqual([
      ['RE-2026-0001', 62624, 10042, 1718],
      ['RE-2026-0002', 208744, 10042, 8400],
      ['RE-2026-0002', 62624, 1718, 10042],
      ['RE-2026-0003', -10700, 10042, 8300],
    ])
    // Der Debitor steht am Ende mit dem Restbetrag der Schlussrechnung abzüglich Storno im Soll.
    const saldo = b.reduce((s, x) => s + (x.konto === 10042 ? x.umsatz_cents : 0) - (x.gegenkonto === 10042 ? x.umsatz_cents : 0), 0)
    expect(saldo).toBe(62624 + 208744 - 62624 - 10700)
  })

  it('nimmt für SKR04, Kleinunternehmer und § 13b die passenden Erlöskonten', () => {
    const eine: DatevRechnung = { ...basis, nummer: 'RE-1', typ: 'rechnung', steuern: [{ satz: 0, netto_cents: 10000, ust_cents: 0 }] }
    expect(datevBuchungen([{ ...eine, steuern: [{ satz: 19, netto_cents: 10000, ust_cents: 1900 }] }], { ...optionen, kontenrahmen: 'SKR04' })[0].gegenkonto).toBe(4400)
    expect(datevBuchungen([eine], { ...optionen, kleinunternehmer: true })[0].gegenkonto).toBe(8195)
    expect(datevBuchungen([{ ...eine, reverse_charge: true }], optionen)[0].gegenkonto).toBe(8337)
  })

  it('schreibt Kopfzeile, Spalten und Buchungen im EXTF-Format', () => {
    const zeilen = datevBuchungsstapel(rechnungen, { ...optionen, berater_nr: '29098', mandant_nr: '55003' }).split('\r\n')
    expect(zeilen[0]).toMatch(/^"EXTF";700;21;"Buchungsstapel";13;20261201083000000;;"PO";"";"";29098;55003;20260101;4;20261101;20261130;/)
    expect(zeilen[1].split(';')).toHaveLength(14)
    expect(zeilen[2]).toBe('626,24;"S";"EUR";;;;10042;1718;"";0511;"RE-2026-0001";"";;"Petra Wagner"')
    // Storno: positiver Umsatz, Debitor im Haben
    expect(zeilen[5]).toBe('107,00;"H";"EUR";;;;10042;8300;"";2511;"RE-2026-0003";"";;"Storno Petra Wagner"')
    expect(zeilen).toHaveLength(7)
  })

  it('kodiert Umlaute und Eurozeichen für Windows-1252', () => {
    expect([...alsWindows1252('Müller € ß – 日')]).toEqual([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x20, 0x80, 0x20, 0xdf, 0x20, 0x96, 0x20, 0x3f])
  })
})

describe('GiroCode', () => {
  const daten = { empfaenger: 'Malermeister Kett', iban: 'DE02 1203 0000 0000 2020 51', bic: 'BYLADEM1001', betragCents: 146120, verwendungszweck: 'RE-2026-0002' }

  it('baut die Nutzdaten nach EPC069-12', () => {
    expect(giroCodeText(daten)).toBe('BCD\n002\n1\nSCT\nBYLADEM1001\nMalermeister Kett\nDE02120300000000202051\nEUR1461.20\n\n\nRE-2026-0002')
  })

  it('liefert keinen Code ohne gültige IBAN oder ohne Betrag', () => {
    expect(giroCodeText({ ...daten, iban: 'DE02' })).toBeNull()
    expect(giroCodeText({ ...daten, betragCents: 0 })).toBeNull()
    expect(giroCodeMatrix({ ...daten, empfaenger: ' ' })).toBeNull()
  })

  it('erzeugt eine quadratische Matrix mit den drei Suchmustern', () => {
    const m = giroCodeMatrix({ ...daten, empfaenger: 'Müller & Söhne GmbH' })!
    expect(m.length).toBeGreaterThanOrEqual(33)
    expect(m.every((zeile) => zeile.length === m.length)).toBe(true)
    const n = m.length
    for (const [y, x] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      expect(m[y].slice(x, x + 7).every(Boolean)).toBe(true)
      expect(m[y + 3][x + 3]).toBe(true)
      expect(m[y + 1][x + 1]).toBe(false)
    }
  })
})

describe('Mahntexte', () => {
  it('nennt je Stufe Rechnung, Betrag und Frist und zieht den Ton an', () => {
    const basis = { nummer: 'RE-2026-0002', rechnungsdatum: '2026-11-20', faellig_am: '2026-12-04', offen_cents: 146120, frist: '2026-12-22' }
    const eins = mahntext({ ...basis, stufe: 1, gebuehr_cents: 0 })
    const drei = mahntext({ ...basis, stufe: 3, gebuehr_cents: 1000 })
    expect(eins).toContain('RE-2026-0002')
    expect(eins).toContain('22.12.2026')
    expect(eins).not.toContain('Mahngebühr')
    expect(drei).toContain('letztmalig')
    expect(drei.replace(/ /g, ' ')).toContain('1.471,20 €')
  })
})

describe('Belege', () => {
  const zeilen = [
    { id: 'a', art: 'titel' as const, menge: 1, einzelpreis_cents: 0, rabatt_prozent: 0, leistungsart: 'lohn' as const },
    { id: 'b', art: 'position' as const, menge: 2, einzelpreis_cents: 1000, rabatt_prozent: 0, leistungsart: 'lohn' as const },
    { id: 'c', art: 'text' as const, menge: 1, einzelpreis_cents: 0, rabatt_prozent: 0, leistungsart: 'lohn' as const },
    { id: 'd', art: 'position' as const, menge: 1, einzelpreis_cents: 500, rabatt_prozent: 0, leistungsart: 'material' as const },
    { id: 'e', art: 'titel' as const, menge: 1, einzelpreis_cents: 0, rabatt_prozent: 0, leistungsart: 'lohn' as const },
    { id: 'f', art: 'position' as const, menge: 1, einzelpreis_cents: 700, rabatt_prozent: 0, leistungsart: 'lohn' as const, optional: true },
  ]

  it('nummeriert Titel und Positionen wie auf dem Papier', () => {
    expect(nummerieren(zeilen).map((z) => z.nummer)).toEqual(['1', '1.1', '', '1.2', '2', '2.1'])
    expect(nummerieren(zeilen.filter((z) => z.art === 'position')).map((z) => z.nummer)).toEqual(['1', '2', '3'])
  })

  it('bildet Zwischensummen je Titel und den Lohnanteil ohne Bedarfspositionen', () => {
    expect([...titelSummen(zeilen)]).toEqual([['a', 2500], ['e', 0]])
    expect(lohnanteil(zeilen)).toBe(2000)
  })
})
