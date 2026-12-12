import { describe, expect, it } from 'vitest'
import { xrechnungXml, zahlungsbedingungen, type ERechnungDaten } from './erechnung'

const basis: ERechnungDaten = {
  nummer: 'RE-2026-0007',
  typ: 'rechnung',
  datum: '2026-12-01',
  faellig_am: '2026-12-15',
  reverse_charge: false,
  kleinunternehmer: false,
  verkaeufer: { name: 'Malermeister Kett', strasse: 'Werkstr. 1', plz: '68219', ort: 'Mannheim', email: 'buero@kett.example', telefon: '0621 123456', steuernummer: '38/123/45678' },
  kaeufer: { name: 'Petra Wagner', strasse: 'Lindenstr. 4', plz: '68163', ort: 'Mannheim', email: 'petra@wagner.example' },
  iban: 'DE02120300000000202051',
  positionen: [],
}

const pos = (kurztext: string, menge: number, preis: number, mehr: Partial<ERechnungDaten['positionen'][number]> = {}) => ({
  art: 'position' as const,
  kurztext,
  menge,
  einheit: 'm²',
  einzelpreis_cents: preis,
  rabatt_prozent: 0,
  ust_satz: 19,
  ...mehr,
})

const wert = (xml: string, element: string) => [...xml.matchAll(new RegExp(`<ram:${element}[^>]*>([^<]*)</ram:${element}>`, 'g'))].map((m) => m[1])

describe('Zahlungsbedingungen der XRechnung', () => {
  it('nennt ohne Skonto nur das Zahlungsziel', () => {
    expect(zahlungsbedingungen(basis)).toBe('Zahlbar bis 15.12.2026 ohne Abzug')
    expect(zahlungsbedingungen({ ...basis, faellig_am: null })).toBe('Zahlbar sofort ohne Abzug')
  })

  it('schreibt Skonto in der maschinenlesbaren Zeile mit abschließendem Zeilenumbruch', () => {
    const text = zahlungsbedingungen({ ...basis, skonto: { prozent: 2, tage: 10 } })
    expect(text).toBe('Zahlbar bis 15.12.2026\n#SKONTO#TAGE=10#PROZENT=2.00#\n')
    // Jede Zeile, die mit # beginnt, muss dem Muster der XRechnung genügen.
    for (const zeile of text.split('\n').filter((z) => z.startsWith('#'))) {
      expect(zeile).toMatch(/^#(SKONTO|VERZUG)#TAGE=[0-9]+#PROZENT=[0-9]+\.[0-9]{2}(#BASISBETRAG=-?[0-9]+\.[0-9]{2})?#$/)
    }
    expect(zahlungsbedingungen({ ...basis, skonto: { prozent: 2.5, tage: 14 } })).toContain('#SKONTO#TAGE=14#PROZENT=2.50#')
  })

  it('nennt den Sicherheitseinbehalt mit Fälligkeit', () => {
    expect(zahlungsbedingungen({ ...basis, einbehalt: { cents: 59500, faellig_am: '2031-12-01' } })).toBe(
      'Zahlbar bis 15.12.2026 ohne Abzug\nSicherheitseinbehalt 595,00 EUR, fällig am 01.12.2031',
    )
  })

  it('fordert bei Gutschrift und Storno nichts an', () => {
    expect(zahlungsbedingungen({ ...basis, typ: 'gutschrift', skonto: { prozent: 2, tage: 10 } })).toBe('Der Betrag wird verrechnet oder erstattet.')
  })
})

describe('XRechnung: Teilrechnung, Gutschrift, Unterpositionen', () => {
  it('lässt die Position über Unterpositionen weg und führt sie im Namen der Unterpositionen', () => {
    const xml = xrechnungXml({
      ...basis,
      positionen: [
        pos('Wohnzimmer', 1, 0, { id: 'a' }),
        pos('Wände streichen', 40, 1200, { id: 'a1', eltern_id: 'a' }),
        pos('Decke streichen', 20, 1400, { id: 'a2', eltern_id: 'a' }),
        pos('Anfahrt', 1, 3500, { id: 'b' }),
      ],
    })
    expect(wert(xml, 'LineID')).toEqual(['1', '2', '3'])
    expect(wert(xml, 'Name').slice(0, 3)).toEqual(['Wohnzimmer: Wände streichen', 'Wohnzimmer: Decke streichen', 'Anfahrt'])
    expect(wert(xml, 'LineTotalAmount')).toEqual(['480.00', '280.00', '35.00', '795.00'])
  })

  it('führt den Nachlass der Teil- und Schlussrechnung als Zeile im Minus', () => {
    const xml = xrechnungXml({ ...basis, typ: 'teil', positionen: [pos('Wände streichen', 40, 1200), pos('Nachlass 5 %', -1, 2400, { einheit: 'psch' })] })
    expect(wert(xml, 'TypeCode')[0]).toBe('326')
    expect(wert(xml, 'ChargeAmount')).toEqual(['12.00', '24.00'])
    expect(xml).toContain('unitCode="LS">-1<')
    expect(wert(xml, 'LineTotalAmount')).toEqual(['480.00', '-24.00', '456.00'])
    expect(wert(xml, 'DuePayableAmount')).toEqual(['542.64'])
  })

  it('übermittelt Gutschriften als 381 mit positiven Beträgen, Bezug und ohne Fälligkeit', () => {
    const xml = xrechnungXml({
      ...basis,
      typ: 'gutschrift',
      nummer: 'RE-2026-0008',
      faellig_am: null,
      storno_von: { nummer: 'RE-2026-0007', datum: '2026-12-01' },
      positionen: [pos('Wände streichen', -5, 1200)],
    })
    expect(wert(xml, 'TypeCode')[0]).toBe('381')
    expect(xml).toContain('>5</ram:BilledQuantity>')
    expect(wert(xml, 'GrandTotalAmount')).toEqual(['71.40'])
    expect(xml).toContain('<ram:IssuerAssignedID>RE-2026-0007</ram:IssuerAssignedID>')
    expect(xml).not.toContain('DueDateDateTime')
    expect(wert(xml, 'Description')).toEqual(['Der Betrag wird verrechnet oder erstattet.'])
  })

  it('lässt den Zahlbetrag trotz Einbehalt beim Rechnungsbetrag (BR-CO-16) und nennt den Einbehalt im Text', () => {
    const xml = xrechnungXml({ ...basis, positionen: [pos('Wände streichen', 100, 1000)], einbehalt: { cents: 5950, faellig_am: '2031-12-01' }, skonto: { prozent: 2, tage: 10 } })
    expect(wert(xml, 'GrandTotalAmount')).toEqual(['1190.00'])
    expect(wert(xml, 'DuePayableAmount')).toEqual(['1190.00'])
    expect(xml).toContain('Sicherheitseinbehalt 59,50 EUR, fällig am 01.12.2031\n#SKONTO#TAGE=10#PROZENT=2.00#\n</ram:Description>')
  })
})
