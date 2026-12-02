import { describe, expect, it } from 'vitest'
import { ausBrutto, ausNetto, faelligkeit } from './rechnen'

describe('Beträge der Eingangsrechnung', () => {
  it('rechnet vom Netto zum Brutto', () => {
    expect(ausNetto(12000, 19)).toEqual({ netto_cents: 12000, ust_cents: 2280, brutto_cents: 14280 })
    expect(ausNetto(999, 7)).toEqual({ netto_cents: 999, ust_cents: 70, brutto_cents: 1069 })
    expect(ausNetto(60000, 0)).toEqual({ netto_cents: 60000, ust_cents: 0, brutto_cents: 60000 })
  })

  it('rechnet vom Brutto zurück, und die Summe stimmt auf den Cent', () => {
    expect(ausBrutto(14280, 19)).toEqual({ netto_cents: 12000, ust_cents: 2280, brutto_cents: 14280 })
    // 100,00 € brutto: 84,03 + 15,97
    expect(ausBrutto(10000, 19)).toEqual({ netto_cents: 8403, ust_cents: 1597, brutto_cents: 10000 })
    for (const brutto of [1, 99, 1069, 53312, 999999]) {
      const b = ausBrutto(brutto, 19)
      expect(b.netto_cents + b.ust_cents).toBe(brutto)
    }
  })

  it('rechnet Gutschriften mit Minus', () => {
    expect(ausNetto(-5000, 19)).toEqual({ netto_cents: -5000, ust_cents: -950, brutto_cents: -5950 })
  })
})

describe('Fälligkeit', () => {
  const heute = '2026-12-02'
  it('ordnet ein', () => {
    expect(faelligkeit({ status: 'bezahlt', faellig_am: '2026-01-01' }, heute)).toBe('bezahlt')
    expect(faelligkeit({ status: 'neu', faellig_am: null }, heute)).toBe('offen')
    expect(faelligkeit({ status: 'neu', faellig_am: '2026-12-01' }, heute)).toBe('ueberfaellig')
    expect(faelligkeit({ status: 'geprueft', faellig_am: '2026-12-02' }, heute)).toBe('bald')
    expect(faelligkeit({ status: 'geprueft', faellig_am: '2026-12-09' }, heute)).toBe('bald')
    expect(faelligkeit({ status: 'geprueft', faellig_am: '2026-12-10' }, heute)).toBe('offen')
  })
})
