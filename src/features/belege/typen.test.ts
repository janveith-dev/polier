import { describe, expect, it } from 'vitest'
import { geordnet, nummerieren, preisAusKalkulation, unterSummen } from './typen'

const z = (id: string, art: 'position' | 'titel' | 'text', sortierung: number, eltern_id: string | null = null, preis = 0, menge = 1) => ({
  id,
  art,
  sortierung,
  eltern_id,
  menge,
  einzelpreis_cents: preis,
  rabatt_prozent: 0,
})

describe('nummerieren', () => {
  it('zählt Titel, Positionen und Unterpositionen', () => {
    const zeilen = [
      z('t1', 'titel', 1),
      z('a', 'position', 2),
      z('a1', 'position', 3, 'a'),
      z('a2', 'position', 4, 'a'),
      z('x', 'text', 5, 'a'),
      z('b', 'position', 6),
      z('t2', 'titel', 7),
      z('c', 'position', 8),
      z('c1', 'position', 9, 'c'),
    ]
    expect(nummerieren(zeilen).map((n) => n.nummer)).toEqual(['1', '1.1', '1.1.1', '1.1.2', '', '1.2', '2', '2.1', '2.1.1'])
  })

  it('kommt ohne Titel aus', () => {
    const zeilen = [z('a', 'position', 1), z('a1', 'position', 2, 'a'), z('b', 'position', 3)]
    expect(nummerieren(zeilen).map((n) => n.nummer)).toEqual(['1', '1.1', '2'])
  })
})

describe('geordnet', () => {
  it('stellt Unterpositionen unter ihre Position, auch wenn die Sortierung durcheinander ist', () => {
    const zeilen = [z('b', 'position', 20), z('a2', 'position', 30, 'a'), z('a', 'position', 10), z('a1', 'position', 5, 'a'), z('w', 'position', 1, 'weg')]
    expect(geordnet(zeilen).map((x) => x.id)).toEqual(['w', 'a', 'a1', 'a2', 'b'])
  })
})

describe('unterSummen', () => {
  it('summiert, was unter einer Position steht', () => {
    const zeilen = [z('a', 'position', 1), z('a1', 'position', 2, 'a', 6500, 12), z('a2', 'position', 3, 'a', 450, 18), z('b', 'position', 4, null, 1000)]
    expect(unterSummen(zeilen)).toEqual(new Map([['a', 12 * 6500 + 18 * 450]]))
  })
})

describe('preisAusKalkulation', () => {
  it('rechnet Einkauf mit Aufschlag plus Arbeitszeit', () => {
    expect(preisAusKalkulation({ ek_cents: 2000, aufschlag_prozent: 25 }, 5800)).toBe(2500)
    expect(preisAusKalkulation({ minuten: 45 }, 6000)).toBe(4500)
    expect(preisAusKalkulation({ ek_cents: 300, aufschlag_prozent: 30, minuten: 12 }, 5800)).toBe(390 + 1160)
  })

  it('sagt nichts, wenn nichts kalkuliert ist', () => {
    expect(preisAusKalkulation({}, 5800)).toBeNull()
  })
})
