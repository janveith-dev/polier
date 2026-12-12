import { describe, expect, it } from 'vitest'
import { durchschnittText, kennzahlen } from './rechnen'

const abgegeben = (sterne: number, google = false) => ({
  sterne,
  abgegeben_am: '2026-12-01T10:00:00Z',
  google_geklickt_am: google ? '2026-12-01T10:05:00Z' : null,
})
const offen = { sterne: null, abgegeben_am: null, google_geklickt_am: null }

describe('kennzahlen', () => {
  it('rechnet Durchschnitt, Verteilung, offene Anfragen und Google-Klicks', () => {
    const k = kennzahlen([abgegeben(5, true), abgegeben(5), abgegeben(4, true), abgegeben(2), offen, offen])
    expect(k.anzahl).toBe(4)
    expect(k.durchschnitt).toBeCloseTo(4, 5)
    expect(k.offen).toBe(2)
    expect(k.google).toBe(2)
    expect(k.verteilung).toEqual([
      { sterne: 5, anzahl: 2 },
      { sterne: 4, anzahl: 1 },
      { sterne: 3, anzahl: 0 },
      { sterne: 2, anzahl: 1 },
      { sterne: 1, anzahl: 0 },
    ])
  })
  it('kommt ohne Bewertungen zurecht', () => {
    const k = kennzahlen([])
    expect(k.anzahl).toBe(0)
    expect(k.durchschnitt).toBeNull()
    expect(k.verteilung.every((v) => v.anzahl === 0)).toBe(true)
    expect(kennzahlen([offen]).offen).toBe(1)
  })
  it('zählt einen Google-Klick ohne Bewertung nicht mit', () => {
    expect(kennzahlen([{ sterne: null, abgegeben_am: null, google_geklickt_am: '2026-12-01T10:00:00Z' }]).google).toBe(0)
  })
})

describe('durchschnittText', () => {
  it('schreibt mit Komma und einer Stelle', () => {
    expect(durchschnittText(4.6667)).toBe('4,7')
    expect(durchschnittText(5)).toBe('5,0')
    expect(durchschnittText(null)).toBe('–')
  })
})
