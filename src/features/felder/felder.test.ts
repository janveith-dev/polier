import { describe, expect, it } from 'vitest'
import { felderDesBereichs, optionenLesen, schluesselAus, wertAnzeigen, wertBereinigen, werteLesen, werteZusammenfuehren } from './felder'

const feld = (typ: string, optionen: unknown = []) => ({ typ, optionen })

describe('Eigene Felder', () => {
  it('bildet aus der Bezeichnung einen Schlüssel, den die Datenbank annimmt', () => {
    const muster = /^[a-z][a-z0-9_]{0,39}$/
    expect(schluesselAus('Heizungsart', [])).toBe('heizungsart')
    expect(schluesselAus('Wohnfläche in m²', [])).toBe('wohnflaeche_in_m')
    expect(schluesselAus('Schlüssel hinterlegt?', [])).toBe('schluessel_hinterlegt')
    expect(schluesselAus('2. Ansprechpartner', [])).toBe('feld_2_ansprechpartner')
    expect(schluesselAus('Café Crème', [])).toBe('cafe_creme')
    expect(schluesselAus('???', [])).toBe('feld')
    expect(schluesselAus('Heizungsart', ['heizungsart'])).toBe('heizungsart_2')
    expect(schluesselAus('Heizungsart', ['heizungsart', 'heizungsart_2'])).toBe('heizungsart_3')
    for (const b of ['Ein sehr langer Name für ein Feld, der die Grenze von vierzig Zeichen deutlich reißt', 'Ü', '_x_', '1']) {
      expect(schluesselAus(b, [])).toMatch(muster)
      expect(schluesselAus(b, [schluesselAus(b, [])])).toMatch(muster)
    }
  })

  it('liest Auswahlwerte zeilenweise, ohne Leeres und Doppeltes', () => {
    expect(optionenLesen('Gas\n\n Öl \ngas\nWärmepumpe')).toEqual(['Gas', 'Öl', 'Wärmepumpe'])
    expect(optionenLesen('  \n')).toEqual([])
  })

  it('bringt Eingaben in den Typ des Felds', () => {
    expect(wertBereinigen(feld('text'), '  Hausverwaltung Müller ')).toBe('Hausverwaltung Müller')
    expect(wertBereinigen(feld('text'), '   ')).toBeNull()
    expect(wertBereinigen(feld('zahl'), '124,5')).toBe(124.5)
    expect(wertBereinigen(feld('zahl'), 12)).toBe(12)
    expect(wertBereinigen(feld('zahl'), 'viel')).toBeNull()
    expect(wertBereinigen(feld('zahl'), '')).toBeNull()
    expect(wertBereinigen(feld('ja_nein'), 'ja')).toBe(true)
    expect(wertBereinigen(feld('ja_nein'), 'nein')).toBe(false)
    expect(wertBereinigen(feld('ja_nein'), false)).toBe(false)
    expect(wertBereinigen(feld('ja_nein'), '')).toBeNull()
    expect(wertBereinigen(feld('datum'), '2026-12-12')).toBe('2026-12-12')
    expect(wertBereinigen(feld('datum'), '12.12.2026')).toBeNull()
    expect(wertBereinigen(feld('auswahl', ['Gas', 'Öl']), 'Öl')).toBe('Öl')
    // Eine Auswahl, die es nicht mehr gibt, wird nicht neu gespeichert.
    expect(wertBereinigen(feld('auswahl', ['Gas', 'Öl']), 'Kohle')).toBeNull()
  })

  it('zeigt Werte in deutscher Schreibweise', () => {
    expect(wertAnzeigen(feld('zahl'), 124.5)).toBe('124,5')
    expect(wertAnzeigen(feld('ja_nein'), true)).toBe('Ja')
    expect(wertAnzeigen(feld('ja_nein'), false)).toBe('Nein')
    expect(wertAnzeigen(feld('datum'), '2026-12-03')).toBe('03.12.2026')
    expect(wertAnzeigen(feld('text'), 'Gas')).toBe('Gas')
    expect(wertAnzeigen(feld('text'), null)).toBeNull()
    expect(wertAnzeigen(feld('text'), '')).toBeNull()
  })

  it('setzt Eingaben in die gespeicherten Werte ein und lässt Fremdes stehen', () => {
    const felder = [
      { schluessel: 'heizung', typ: 'auswahl', optionen: ['Gas', 'Öl'] },
      { schluessel: 'wohnflaeche', typ: 'zahl', optionen: [] },
      { schluessel: 'schluessel_da', typ: 'ja_nein', optionen: [] },
    ]
    const vorher = { heizung: 'Gas', wohnflaeche: 90, alt_ausgeblendet: 'bleibt' }
    expect(werteZusammenfuehren(vorher, felder, { heizung: 'Öl', wohnflaeche: '', schluessel_da: 'nein' })).toEqual({ heizung: 'Öl', schluessel_da: false, alt_ausgeblendet: 'bleibt' })
    // Verschachteltes oder Listen aus alten Ständen kommen gar nicht erst zurück in die Datenbank.
    expect(werteLesen({ a: 1, b: { c: 2 }, d: [1], e: 'x', f: null, g: true })).toEqual({ a: 1, e: 'x', f: null, g: true })
    expect(werteLesen(['liste'])).toEqual({})
    expect(werteLesen(null)).toEqual({})
  })

  it('ordnet die Felder eines Bereichs', () => {
    const alle = [
      { bereich: 'kunde', sortierung: 2, bezeichnung: 'B', aktiv: true },
      { bereich: 'kunde', sortierung: 1, bezeichnung: 'A', aktiv: false },
      { bereich: 'objekt', sortierung: 0, bezeichnung: 'O', aktiv: true },
      { bereich: 'kunde', sortierung: 2, bezeichnung: 'Ä', aktiv: true },
    ]
    expect(felderDesBereichs(alle, 'kunde').map((f) => f.bezeichnung)).toEqual(['Ä', 'B'])
    expect(felderDesBereichs(alle, 'kunde', false).map((f) => f.bezeichnung)).toEqual(['A', 'Ä', 'B'])
  })
})
