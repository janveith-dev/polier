import { describe, expect, it } from 'vitest'
import { anzahlJeStatus, einreichbar, freigebbar, istStundenEinheit, sperrgrund, summenJeStatus, zeitPositionen, zeitStatus } from './freigabe'

const MO = 'mo'
const LENA = 'lena'
const zeit = (id: string, mitarbeiter_id: string, status: string, minuten: number | null = 480) => ({
  id,
  mitarbeiter_id,
  status,
  minuten,
  ende: minuten === null ? null : '2026-12-01T15:30:00.000Z',
})

describe('Freigabe der Zeiten', () => {
  const woche = [
    zeit('a', MO, 'offen', 465),
    zeit('b', MO, 'offen', 450),
    zeit('c', MO, 'eingereicht', 480),
    zeit('d', MO, 'freigegeben', 300),
    zeit('uhr', MO, 'offen', null),
    zeit('e', LENA, 'offen', 465),
  ]

  it('reicht nur eigene, offene, beendete Einträge ein', () => {
    expect(einreichbar(woche, MO).map((z) => z.id)).toEqual(['a', 'b'])
    expect(einreichbar(woche, LENA).map((z) => z.id)).toEqual(['e'])
    expect(einreichbar(woche, 'niemand')).toEqual([])
  })

  it('lässt die laufende Uhr draußen', () => {
    expect(einreichbar([zeit('uhr', MO, 'offen', null)], MO)).toEqual([])
  })

  it('summiert Minuten je Status, laufende Uhren zählen nicht', () => {
    expect(summenJeStatus(woche)).toEqual({ offen: 465 + 450 + 465, eingereicht: 480, freigegeben: 300 })
    expect(summenJeStatus([])).toEqual({ offen: 0, eingereicht: 0, freigegeben: 0 })
  })

  it('zählt Einträge je Status', () => {
    expect(anzahlJeStatus(woche)).toEqual({ offen: 4, eingereicht: 1, freigegeben: 1 })
  })

  it('behandelt unbekannte Statuswerte wie offen', () => {
    expect(zeitStatus('irgendwas')).toBe('offen')
    expect(zeitStatus('eingereicht')).toBe('eingereicht')
    expect(zeitStatus('freigegeben')).toBe('freigegeben')
  })

  it('gibt beendete Zeiten frei, die es noch nicht sind', () => {
    expect(freigebbar(zeit('a', MO, 'offen'))).toBe(true)
    expect(freigebbar(zeit('c', MO, 'eingereicht'))).toBe(true)
    expect(freigebbar(zeit('d', MO, 'freigegeben'))).toBe(false)
    expect(freigebbar(zeit('uhr', MO, 'offen', null))).toBe(false)
  })

  it('sperrt Eingereichtes für Monteure und Freigegebenes für alle', () => {
    expect(sperrgrund('offen', false)).toBeNull()
    expect(sperrgrund('offen', true)).toBeNull()
    expect(sperrgrund('eingereicht', false)).toMatch(/Hol sie zurück/)
    expect(sperrgrund('eingereicht', true)).toBeNull()
    expect(sperrgrund('freigegeben', false)).toMatch(/Büro/)
    expect(sperrgrund('freigegeben', true)).toMatch(/Nimm die Freigabe zurück/)
  })
})

describe('Zeit auf Position', () => {
  const positionen = [
    { id: 'p1', leistungsart: 'lohn' },
    { id: 'p2', leistungsart: 'material' },
    { id: 'p3', leistungsart: 'fremd' },
  ]

  it('bietet kein reines Material zum Buchen an', () => {
    expect(zeitPositionen(positionen).map((p) => p.id)).toEqual(['p1', 'p3'])
  })

  it('behält die schon gewählte Position in der Liste', () => {
    expect(zeitPositionen(positionen, 'p2').map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
  })

  it('erkennt Stunden als Einheit', () => {
    for (const einheit of ['Std', 'std.', 'h', 'Stunden', ' Stunde ']) expect(istStundenEinheit(einheit)).toBe(true)
    for (const einheit of ['m²', 'Stk', 'psch', 'Tag', '', null]) expect(istStundenEinheit(einheit)).toBe(false)
  })
})
