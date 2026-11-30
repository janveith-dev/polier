import { describe, expect, it } from 'vitest'
import { addDays } from 'date-fns'
import { beruehrtTag, geplanteMinuten, stunden, wocheAusParameter, zeitAmTag } from './woche'

// Ortszeit-Daten, damit die Tests in jeder Zeitzone dasselbe prüfen.
const lokal = (jahr: number, monat: number, tag: number, stunde = 0, minute = 0) => new Date(jahr, monat - 1, tag, stunde, minute)
const termin = (beginn: Date, ende: Date, ganztaegig = false) => ({ beginn: beginn.toISOString(), ende: ende.toISOString(), ganztaegig })

const montag = lokal(2026, 11, 30)
const woche = Array.from({ length: 6 }, (_, i) => addDays(montag, i))

describe('Plantafel-Rechenregeln', () => {
  it('ordnet einen Termin seinem Tag zu', () => {
    const t = termin(lokal(2026, 12, 1, 7), lokal(2026, 12, 1, 16))
    expect(woche.map((tag) => beruehrtTag(t, tag))).toEqual([false, true, false, false, false, false])
    expect(zeitAmTag(t, woche[1])).toBe('07:00–16:00')
  })

  it('zeigt mehrtägige Termine an jedem betroffenen Tag', () => {
    const t = termin(lokal(2026, 12, 1, 7), lokal(2026, 12, 3, 12))
    expect(woche.map((tag) => beruehrtTag(t, tag))).toEqual([false, true, true, true, false, false])
    expect(zeitAmTag(t, woche[1])).toBe('ab 07:00')
    expect(zeitAmTag(t, woche[2])).toBe('ganztägig')
    expect(zeitAmTag(t, woche[3])).toBe('bis 12:00')
  })

  it('zählt einen Termin, der um Mitternacht endet, nicht zum Folgetag', () => {
    const t = termin(lokal(2026, 12, 1, 18), lokal(2026, 12, 2, 0))
    expect(beruehrtTag(t, woche[1])).toBe(true)
    expect(beruehrtTag(t, woche[2])).toBe(false)
  })

  it('zeigt auch Termine ohne Dauer', () => {
    const t = termin(lokal(2026, 12, 2, 0), lokal(2026, 12, 2, 0))
    expect(beruehrtTag(t, woche[2])).toBe(true)
  })

  it('rechnet die Auslastung: Dauer am Tag, sonst acht Stunden je Tag', () => {
    expect(geplanteMinuten(termin(lokal(2026, 12, 1, 7), lokal(2026, 12, 1, 15, 30)), woche)).toBe(510)
    expect(geplanteMinuten(termin(lokal(2026, 12, 1, 0), lokal(2026, 12, 2, 23, 59), true), woche)).toBe(960)
    expect(geplanteMinuten(termin(lokal(2026, 12, 4, 7), lokal(2026, 12, 8, 16)), woche)).toBe(960)
    expect(geplanteMinuten(termin(lokal(2026, 12, 14, 7), lokal(2026, 12, 14, 16)), woche)).toBe(0)
  })

  it('schreibt Stunden deutsch', () => {
    expect(stunden(1950)).toBe('32,5 h')
    expect(stunden(480)).toBe('8 h')
  })

  it('liest die Woche aus der Adresse und fällt sonst auf die laufende Woche zurück', () => {
    expect(wocheAusParameter('2026-12-03').getDate()).toBe(30)
    expect(wocheAusParameter('unsinn').getDay()).toBe(1)
    expect(wocheAusParameter(undefined).getDay()).toBe(1)
  })
})
