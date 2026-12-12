import { describe, expect, it } from 'vitest'
import { belegSummen } from '#/lib/geld'
import {
  ausgerueckt,
  blockEnde,
  bloecke,
  durchnummeriert,
  eingerueckt,
  nummerieren,
  ordnungsAenderungen,
  papierZeilen,
  summenzeilen,
  unterSummen,
  verschoben,
  type BelegPosition,
} from './typen'

function z(id: string, werte: Partial<BelegPosition> = {}): BelegPosition {
  return {
    id,
    sortierung: 0,
    art: 'position',
    kurztext: id,
    langtext: null,
    menge: 1,
    einheit: 'Stk',
    einzelpreis_cents: 1000,
    rabatt_prozent: 0,
    ust_satz: 19,
    leistungsart: 'lohn',
    optional: false,
    alternativ: false,
    eltern_id: null,
    katalog_id: null,
    ...werte,
  }
}

// Titel, Position a mit zwei Unterpositionen, Position b, Text, Position c mit einer Unterposition.
const beleg = () =>
  durchnummeriert([
    z('t', { art: 'titel' }),
    z('a', { einzelpreis_cents: 0 }),
    z('a1', { eltern_id: 'a' }),
    z('a2', { eltern_id: 'a' }),
    z('b'),
    z('x', { art: 'text' }),
    z('c', { einzelpreis_cents: 0 }),
    z('c1', { eltern_id: 'c' }),
  ])

const ids = (zeilen: readonly { id: string }[] | null) => zeilen?.map((x) => x.id).join(' ') ?? null

/** Die Regel der Datenbank: Jede Unterposition steht in sortierung direkt hinter ihrer Position oder einer Schwester. */
function unterDirektDahinter(zeilen: readonly BelegPosition[]): boolean {
  const sortiert = [...zeilen].sort((a, b) => a.sortierung - b.sortierung)
  return sortiert.every((x, i) => !x.eltern_id || (i > 0 && (sortiert[i - 1].id === x.eltern_id || sortiert[i - 1].eltern_id === x.eltern_id)))
}

describe('bloecke und blockEnde', () => {
  it('fasst jede Position mit ihren Unterpositionen zusammen', () => {
    expect(bloecke(beleg()).map(ids)).toEqual(['t', 'a a1 a2', 'b', 'x', 'c c1'])
  })

  it('findet die Stelle hinter der letzten Unterposition', () => {
    expect(blockEnde(beleg(), 'a')).toBe(4)
    expect(blockEnde(beleg(), 'b')).toBe(5)
    expect(blockEnde(beleg(), 'c')).toBe(8)
    expect(blockEnde(beleg(), 'gibt-es-nicht')).toBe(8)
  })
})

describe('verschoben', () => {
  it('nimmt die Unterpositionen mit, wenn die Position wandert', () => {
    expect(ids(verschoben(beleg(), 'a', 1))).toBe('t b a a1 a2 x c c1')
    expect(ids(verschoben(beleg(), 'b', -1))).toBe('t b a a1 a2 x c c1')
    expect(ids(verschoben(beleg(), 'c', -1))).toBe('t a a1 a2 b c c1 x')
    expect(ids(verschoben(beleg(), 'a', -1))).toBe('a a1 a2 t b x c c1')
  })

  it('lässt Unterpositionen nur unter ihrer Position tauschen', () => {
    expect(ids(verschoben(beleg(), 'a1', 1))).toBe('t a a2 a1 b x c c1')
    expect(ids(verschoben(beleg(), 'a2', -1))).toBe('t a a2 a1 b x c c1')
    expect(verschoben(beleg(), 'a1', -1)).toBeNull()
    expect(verschoben(beleg(), 'a2', 1)).toBeNull()
    expect(verschoben(beleg(), 'c1', 1)).toBeNull()
  })

  it('hört an den Rändern auf', () => {
    expect(verschoben(beleg(), 't', -1)).toBeNull()
    expect(verschoben(beleg(), 'c', 1)).toBeNull()
    expect(verschoben(beleg(), 'fehlt', 1)).toBeNull()
  })

  it('hält die Regel der Datenbank nach jedem Zug ein', () => {
    let zeilen = beleg()
    const zuege: [string, -1 | 1][] = [['c', -1], ['c', -1], ['a', 1], ['a1', 1], ['t', 1], ['b', -1], ['c1', -1], ['x', -1], ['a', 1], ['a', 1]]
    for (const [id, richtung] of zuege) {
      const neu = verschoben(zeilen, id, richtung)
      if (!neu) continue
      zeilen = durchnummeriert(neu)
      expect(unterDirektDahinter(zeilen), `${id} ${richtung}: ${ids(zeilen)}`).toBe(true)
      expect(zeilen.map((x) => x.sortierung)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    }
    expect([...zeilen].map((x) => x.id).sort()).toEqual(['a', 'a1', 'a2', 'b', 'c', 'c1', 't', 'x'])
  })
})

describe('eingerueckt und ausgerueckt', () => {
  it('hängt eine Position unter die Position darüber, die ihren Preis verliert', () => {
    const start = durchnummeriert([z('a', { einzelpreis_cents: 5000 }), z('b', { einzelpreis_cents: 700 }), z('c')])
    const neu = eingerueckt(start, 'b')!
    expect(ids(neu)).toBe('a b c')
    expect(neu[1].eltern_id).toBe('a')
    expect(neu[0].einzelpreis_cents).toBe(0)
    expect(belegSummen(neu).netto).toBe(700 + 1000)
    expect(nummerieren(neu).map((n) => n.nummer)).toEqual(['1', '1.1', '2'])
    // Reihenfolge bleibt, also schreibt die Datenbank nur die Zugehörigkeit.
    expect(ordnungsAenderungen(start, durchnummeriert(neu))).toEqual([{ id: 'b', werte: { eltern_id: 'a' } }])
  })

  it('reiht eine weitere Unterposition hinten ein', () => {
    const neu = eingerueckt(beleg(), 'b')!
    expect(bloecke(neu).map(ids)).toEqual(['t', 'a a1 a2 b', 'x', 'c c1'])
  })

  it('vererbt Bedarf und Alternativ der Position darüber', () => {
    const neu = eingerueckt([z('a', { optional: true, alternativ: true }), z('b')], 'b')!
    expect(neu[1]).toMatchObject({ eltern_id: 'a', optional: true, alternativ: true })
    // Rechnungszeilen kennen die Felder nicht und bekommen sie auch nicht.
    const rechnung = eingerueckt([z('a', { optional: undefined, alternativ: undefined }), z('b', { optional: undefined, alternativ: undefined })], 'b')!
    expect('optional' in rechnung[1] && rechnung[1].optional !== undefined).toBe(false)
  })

  it('rückt nur ein, wo eine Ebene reicht', () => {
    expect(eingerueckt(beleg(), 't')).toBeNull() // Titel
    expect(eingerueckt(beleg(), 'a')).toBeNull() // darüber steht ein Titel
    expect(eingerueckt(beleg(), 'a1')).toBeNull() // ist schon Unterposition
    expect(eingerueckt(beleg(), 'c')).toBeNull() // darüber steht eine Textzeile
    expect(eingerueckt([z('a'), z('b', { einzelpreis_cents: 0 }), z('b1', { eltern_id: 'b' })], 'b')).toBeNull() // hat selbst Unterpositionen
    expect(eingerueckt([z('a')], 'a')).toBeNull() // nichts darüber
  })

  it('nimmt auch eine Textzeile unter eine Position', () => {
    const neu = eingerueckt([z('a'), z('x', { art: 'text' })], 'x')!
    expect(neu[1].eltern_id).toBe('a')
  })

  it('holt eine Unterposition hinter ihren Block', () => {
    const start = beleg()
    const neu = durchnummeriert(ausgerueckt(start, 'a1')!)
    expect(ids(neu)).toBe('t a a2 a1 b x c c1')
    expect(neu.find((x) => x.id === 'a1')!.eltern_id).toBeNull()
    expect(unterDirektDahinter(neu)).toBe(true)
    expect(ordnungsAenderungen(start, neu)).toEqual([
      { id: 'a2', werte: { sortierung: 3 } },
      { id: 'a1', werte: { sortierung: 4, eltern_id: null } },
    ])
    expect(ausgerueckt(start, 'b')).toBeNull()
    expect(ausgerueckt(start, 'a')).toBeNull()
  })

  it('rückt die letzte Unterposition aus, ohne dass sich die Reihenfolge ändert', () => {
    const start = beleg()
    expect(ordnungsAenderungen(start, durchnummeriert(ausgerueckt(start, 'c1')!))).toEqual([{ id: 'c1', werte: { eltern_id: null } }])
  })
})

describe('durchnummeriert und ordnungsAenderungen', () => {
  it('schreibt beim Tausch zweier Blöcke nur die betroffenen Zeilen', () => {
    const start = beleg()
    const neu = durchnummeriert(verschoben(start, 'a', 1)!)
    expect(ordnungsAenderungen(start, neu)).toEqual([
      { id: 'b', werte: { sortierung: 2 } },
      { id: 'a', werte: { sortierung: 3 } },
      { id: 'a1', werte: { sortierung: 4 } },
      { id: 'a2', werte: { sortierung: 5 } },
    ])
  })

  it('lässt eine Nummer frei, wo eine neue Zeile hinkommt', () => {
    const start = beleg()
    const stelle = blockEnde(start, 'a')
    const neu = durchnummeriert(start, stelle)
    expect(neu.map((x) => x.sortierung)).toEqual([1, 2, 3, 4, 6, 7, 8, 9])
    expect(ordnungsAenderungen(start, neu).map((a) => a.id)).toEqual(['b', 'x', 'c', 'c1'])
    // Am Ende ist nichts zu rücken.
    expect(ordnungsAenderungen(start, durchnummeriert(start, start.length))).toEqual([])
  })

  it('bringt alte Belege mit Lücken und Doppelten in Ordnung', () => {
    const alt = [z('a', { sortierung: 0 }), z('b', { sortierung: 0 }), z('c', { sortierung: 7 })]
    expect(durchnummeriert(alt).map((x) => x.sortierung)).toEqual([1, 2, 3])
  })
})

describe('papierZeilen', () => {
  it('nimmt Zeilen aus der Datenbank und stellt Unterpositionen unter ihre Position', () => {
    const zeilen = [z('a', { einzelpreis_cents: 0 }), z('b'), z('a1', { eltern_id: 'a' })]
    const papier = papierZeilen(zeilen)
    expect(ids(papier)).toBe('a a1 b')
    expect(nummerieren(papier).map((n) => n.nummer)).toEqual(['1', '1.1', '2'])
  })

  it('nimmt Zeilen aus dem Kundenportal: ohne id, mit unter', () => {
    const portal = [
      { art: 'titel' as const, kurztext: 'Bad' },
      { art: 'position' as const, kurztext: 'Bad komplett', menge: 1, einzelpreis_cents: 0, rabatt_prozent: 0, unter: false },
      { art: 'position' as const, kurztext: 'Fliesen', menge: 10, einzelpreis_cents: 5000, rabatt_prozent: 0, unter: true },
      { art: 'position' as const, kurztext: 'Fugen', menge: 4, einzelpreis_cents: 450, rabatt_prozent: 0, unter: true },
      { art: 'position' as const, kurztext: 'Anfahrt', menge: 1, einzelpreis_cents: 4500, rabatt_prozent: 0, unter: false },
    ]
    const papier = papierZeilen(portal)
    expect(nummerieren(papier).map((n) => n.nummer)).toEqual(['1', '1.1', '1.1.1', '1.1.2', '1.2'])
    expect(papier[2].eltern_id).toBe(papier[1].id)
    expect(papier[3].eltern_id).toBe(papier[1].id)
    expect(papier[4].eltern_id).toBeNull()
    expect(unterSummen(papier as never).get(papier[1].id)).toBe(10 * 5000 + 4 * 450)
  })

  it('behandelt eine Unterposition ohne Position davor als gewöhnliche Position', () => {
    const papier = papierZeilen([
      { art: 'titel' as const, unter: false },
      { art: 'position' as const, unter: true },
      { art: 'position' as const, eltern_id: 'gibt-es-nicht' },
    ])
    expect(papier.map((p) => p.eltern_id)).toEqual([null, null, null])
  })
})

describe('summenzeilen', () => {
  const positionen = [
    z('a', { einzelpreis_cents: 0 }),
    z('a1', { eltern_id: 'a', menge: 12.5, einzelpreis_cents: 4590 }),
    z('a2', { eltern_id: 'a', menge: 3, einzelpreis_cents: 12999, rabatt_prozent: 10 }),
    z('b', { menge: 7.333, einzelpreis_cents: 777, ust_satz: 7 }),
    z('bedarf', { menge: 1, einzelpreis_cents: 50000, optional: true }),
    z('alt', { menge: 2, einzelpreis_cents: 9900, optional: true, alternativ: true }),
  ]

  it('zeigt ohne Nachlass Netto, Umsatzsteuer je Satz und Brutto', () => {
    const s = belegSummen(positionen)
    expect(summenzeilen(s)).toEqual([
      { art: 'netto', cents: 57375 + 35097 + 5698 },
      { art: 'ust', cents: 17570, prozent: 19 },
      { art: 'ust', cents: 399, prozent: 7 },
      { art: 'brutto', cents: 57375 + 35097 + 5698 + 17570 + 399 },
    ])
  })

  it('stellt mit Nachlass die Summe der Positionen und den Abzug voran', () => {
    const s = belegSummen(positionen, 12.75)
    const zeilen = summenzeilen(s, 12.75)
    expect(zeilen.map((x) => x.art)).toEqual(['positionen', 'nachlass', 'netto', 'ust', 'ust', 'brutto'])
    // Der Nachlass geht je Steuersatz ab: 92472 × 12,75 % = 11790,18 → 11790; 5698 × 12,75 % = 726,495 → 726.
    expect(zeilen[0]).toEqual({ art: 'positionen', cents: 98170 })
    expect(zeilen[1]).toEqual({ art: 'nachlass', cents: -(11790 + 726), prozent: 12.75 })
    expect(zeilen[2]).toEqual({ art: 'netto', cents: 98170 - 12516 })
    expect(zeilen[3]).toEqual({ art: 'ust', cents: 15330, prozent: 19 }) // 80682 × 19 % = 15329,58
    expect(zeilen[4]).toEqual({ art: 'ust', cents: 348, prozent: 7 }) // 4972 × 7 % = 348,04
    expect(zeilen[5].cents).toBe(85654 + 15330 + 348)
    // Die Zeilen gehen auf: Positionen − Nachlass = Netto, Netto + USt = Brutto.
    expect(zeilen[0].cents + zeilen[1].cents).toBe(zeilen[2].cents)
    expect(zeilen[2].cents + zeilen[3].cents + zeilen[4].cents).toBe(zeilen[5].cents)
  })

  it('rechnet Bedarf, Alternativen und die Position über Unterpositionen nicht mit', () => {
    const ohne = positionen.filter((p) => !p.optional && p.id !== 'a')
    expect(belegSummen(positionen, 5)).toEqual(belegSummen(ohne, 5))
  })
})
