import { describe, expect, it } from 'vitest'
import { altersklasse, jeKunde, tageUeberfaellig } from './offene-posten'

const HEUTE = '2026-12-02'

describe('altersklasse', () => {
  it('zählt Tage über der Fälligkeit', () => {
    expect(tageUeberfaellig('2026-12-02', HEUTE)).toBe(0)
    expect(tageUeberfaellig('2026-12-01', HEUTE)).toBe(1)
    expect(tageUeberfaellig('2026-12-10', HEUTE)).toBe(-8)
    expect(tageUeberfaellig(null, HEUTE)).toBe(0)
  })
  it('sortiert in Klassen', () => {
    expect(altersklasse('2026-12-02', HEUTE)).toBe('nicht_faellig')
    expect(altersklasse('2026-12-01', HEUTE)).toBe('bis30')
    expect(altersklasse('2026-11-02', HEUTE)).toBe('bis30')
    expect(altersklasse('2026-11-01', HEUTE)).toBe('bis60')
    expect(altersklasse('2026-10-03', HEUTE)).toBe('bis60')
    expect(altersklasse('2026-10-02', HEUTE)).toBe('ueber60')
  })
})

describe('jeKunde', () => {
  it('summiert je Kunde und stellt den ältesten Rückstand nach vorn', () => {
    const k = jeKunde(
      [
        { kunde_id: 'a', kunde_name: 'A', offen_cents: 100, faellig_am: '2026-12-20' },
        { kunde_id: 'b', kunde_name: 'B', offen_cents: 300, faellig_am: '2026-11-20' },
        { kunde_id: 'a', kunde_name: 'A', offen_cents: 50, faellig_am: '2026-09-01' },
        { kunde_id: 'c', kunde_name: 'C', offen_cents: 900, faellig_am: null },
      ],
      HEUTE,
    )
    expect(k.map((x) => x.kunde_id)).toEqual(['a', 'b', 'c'])
    expect(k[0]).toMatchObject({ offen_cents: 150, ueberfaellig_cents: 50, aelteste_tage: 92 })
    expect(k[1]).toMatchObject({ offen_cents: 300, ueberfaellig_cents: 300, aelteste_tage: 12 })
    expect(k[2]).toMatchObject({ offen_cents: 900, ueberfaellig_cents: 0, aelteste_tage: 0 })
  })
})
