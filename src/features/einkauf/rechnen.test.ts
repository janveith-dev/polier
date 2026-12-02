import { describe, expect, it } from 'vitest'
import { bestellCsv, bestellText, bestellvorschlag, bestellwert, lagerLage, offeneMenge, type KatalogAngabe } from './rechnen'

describe('Bestellwert', () => {
  it('rundet je Zeile', () => {
    // 2,5 × 3,33 € = 8,325 → 8,33 € · 3 × 0,10 € = 0,30 €
    expect(bestellwert([{ menge: 2.5, ek_cents: 333 }, { menge: 3, ek_cents: 10 }])).toBe(833 + 30)
    expect(bestellwert([])).toBe(0)
  })

  it('zeigt als offen, was noch nicht da ist', () => {
    expect(offeneMenge({ menge: 10, geliefert: 4 })).toBe(6)
    expect(offeneMenge({ menge: 10, geliefert: 12 })).toBe(0)
    expect(offeneMenge({ menge: 0.3, geliefert: 0.1 })).toBe(0.2)
  })
})

describe('Lager', () => {
  it('meldet leer und knapp', () => {
    expect(lagerLage({ menge: 0, mindestmenge: 0 })).toBe('leer')
    expect(lagerLage({ menge: -2, mindestmenge: 5 })).toBe('leer')
    expect(lagerLage({ menge: 3, mindestmenge: 5 })).toBe('knapp')
    expect(lagerLage({ menge: 5, mindestmenge: 5 })).toBe('genug')
  })
})

describe('Bestellvorschlag', () => {
  const katalog = new Map<string, KatalogAngabe>([
    ['farbe', { kurztext: 'Fassadenfarbe 12,5 l', einheit: 'Eimer', ek_cents: 4500, lieferant_id: 'gh', lieferant_artikelnummer: 'FF-125' }],
    ['vlies', { kurztext: 'Malervlies 50 m', einheit: 'Rolle', ek_cents: 2000, lieferant_id: null, lieferant_artikelnummer: null }],
  ])

  it('zieht Bestelltes und Lager vom Bedarf ab', () => {
    const zeilen = bestellvorschlag(
      [
        { katalog_id: 'farbe', bezeichnung: 'Farbe laut Angebot', einheit: 'Eimer', menge: 6, ek_cents: 4000 },
        { katalog_id: 'farbe', bezeichnung: 'Farbe Nachtrag', einheit: 'Eimer', menge: 4, ek_cents: 4000 },
        { katalog_id: 'vlies', bezeichnung: 'Vlies', einheit: 'Rolle', menge: 2, ek_cents: null },
      ],
      [{ katalog_id: 'farbe', bezeichnung: 'Fassadenfarbe 12,5 l', einheit: 'Eimer', menge: 3 }],
      new Map([['farbe', 2], ['vlies', 5]]),
      katalog,
    )
    expect(zeilen).toHaveLength(2)
    const farbe = zeilen.find((z) => z.katalog_id === 'farbe')!
    // 10 Bedarf − 3 bestellt − 2 im Lager
    expect(farbe).toMatchObject({ bedarf: 10, bestellt: 3, lager: 2, vorschlag: 5, ek_cents: 4500, lieferant_id: 'gh', artikelnummer: 'FF-125', bezeichnung: 'Fassadenfarbe 12,5 l' })
    expect(zeilen.find((z) => z.katalog_id === 'vlies')!.vorschlag).toBe(0)
  })

  it('führt freie Positionen nach Bezeichnung und Einheit zusammen und rechnet kein Minus-Lager an', () => {
    const zeilen = bestellvorschlag(
      [
        { katalog_id: null, bezeichnung: 'Acryl weiß', einheit: 'Stk', menge: 5, ek_cents: 300 },
        { katalog_id: null, bezeichnung: ' acryl weiß ', einheit: 'stk', menge: 3, ek_cents: 300 },
        { katalog_id: 'farbe', bezeichnung: 'Farbe', einheit: 'Eimer', menge: 1, ek_cents: null },
      ],
      [{ katalog_id: null, bezeichnung: 'Acryl weiß', einheit: 'Stk', menge: 2 }],
      new Map([['farbe', -4]]),
      katalog,
    )
    const acryl = zeilen.find((z) => z.katalog_id === null)!
    expect(acryl).toMatchObject({ bedarf: 8, bestellt: 2, lager: 0, vorschlag: 6, ek_cents: 300, lieferant_id: null })
    expect(zeilen.find((z) => z.katalog_id === 'farbe')).toMatchObject({ lager: 0, vorschlag: 1 })
  })
})

describe('Ausgabe', () => {
  const positionen = [
    { artikelnummer: 'FF-125', bezeichnung: 'Fassadenfarbe "Premium" 12,5 l', menge: 6, einheit: 'Eimer', ek_cents: 4500 },
    { artikelnummer: null, bezeichnung: 'Abdeckfolie', menge: 2.5, einheit: 'Rolle', ek_cents: 1299 },
  ]

  it('schreibt CSV mit Semikolon, Komma-Zahlen und maskierten Anführungszeichen', () => {
    const csv = bestellCsv(positionen)
    expect(csv.startsWith('﻿"Artikelnummer";"Bezeichnung";"Menge";"Einheit";"EK je Einheit"\r\n')).toBe(true)
    expect(csv).toContain('"FF-125";"Fassadenfarbe ""Premium"" 12,5 l";6;"Eimer";45,00\r\n')
    expect(csv).toContain('"";"Abdeckfolie";2,5;"Rolle";12,99\r\n')
  })

  it('schreibt den Bestelltext in Sie-Form', () => {
    const text = bestellText({
      nummer: 'B-2026-0007',
      betrieb: 'Malermeister Kett',
      kundennummer: '40112',
      liefertermin: '12.01.2027',
      lieferort: null,
      positionen,
      absender: 'Bea Brandt',
    })
    expect(text).toContain('wir bestellen (Bestellung B-2026-0007, Kundennummer 40112):')
    expect(text).toContain('- 6 Eimer Fassadenfarbe "Premium" 12,5 l (Art.-Nr. FF-125)')
    expect(text).toContain('- 2,5 Rolle Abdeckfolie')
    expect(text).toContain('Gewünschter Liefertermin: 12.01.2027')
    expect(text).not.toContain('Lieferung an')
    expect(text.endsWith('Bea Brandt\nMalermeister Kett')).toBe(true)
  })
})
