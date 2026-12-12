import { describe, expect, it } from 'vitest'
import { berlinTag, berlinTagLang, berlinUhr, nachTagGruppieren, tagKurz, tagPlus, terminText, wochenstart, wochentagNr } from './zeiten'

describe('Berlin-Zeit', () => {
  it('rechnet im Winter mit +1 und im Sommer mit +2 Stunden', () => {
    expect(berlinUhr('2026-12-04T08:00:00Z')).toBe('09:00')
    expect(berlinUhr('2026-07-01T08:00:00Z')).toBe('10:00')
  })
  it('legt Zeiten kurz nach Mitternacht auf den Berliner Tag', () => {
    expect(berlinTag('2026-12-03T23:30:00Z')).toBe('2026-12-04')
    expect(berlinTag('2026-07-01T22:30:00Z')).toBe('2026-07-02')
    expect(berlinTag('2026-12-04T22:30:00Z')).toBe('2026-12-04')
  })
  it('schreibt den Tag ausgeschrieben', () => {
    expect(berlinTagLang('2026-12-04T10:00:00Z')).toBe('Freitag, 4. Dezember 2026')
    expect(terminText('2026-12-04T08:00:00Z', '2026-12-04T09:30:00Z')).toBe('Freitag, 4. Dezember 2026, 09:00 bis 10:30 Uhr')
  })
})

describe('Kalender', () => {
  it('verschiebt Tage über Monats- und Jahresgrenzen', () => {
    expect(tagPlus('2026-12-30', 3)).toBe('2027-01-02')
    expect(tagPlus('2026-03-01', -1)).toBe('2026-02-28')
    // Die Zeitumstellung am 29.03.2026 verschiebt keinen Tag.
    expect(tagPlus('2026-03-28', 2)).toBe('2026-03-30')
  })
  it('zählt Wochentage ab Montag', () => {
    expect(wochentagNr('2026-12-07')).toBe(1)
    expect(wochentagNr('2026-12-13')).toBe(7)
    expect(wochentagNr('2026-12-04')).toBe(5)
  })
  it('findet den Montag der Woche', () => {
    expect(wochenstart('2026-12-04')).toBe('2026-11-30')
    expect(wochenstart('2026-11-30')).toBe('2026-11-30')
    expect(wochenstart('2026-12-06')).toBe('2026-11-30')
  })
  it('kürzt den Tag', () => {
    expect(tagKurz('2026-12-04')).toBe('04.12.')
  })
})

describe('nachTagGruppieren', () => {
  it('gruppiert nach Berliner Tag, sortiert und ohne Doppelte', () => {
    const gruppen = nachTagGruppieren([
      '2026-12-05T09:00:00Z',
      '2026-12-04T09:00:00Z',
      '2026-12-04T08:00:00Z',
      '2026-12-04T08:00:00+00:00',
      // 23:30 UTC ist schon der nächste Tag in Berlin
      '2026-12-04T23:30:00Z',
    ])
    expect(gruppen.map((g) => g.tag)).toEqual(['2026-12-04', '2026-12-05'])
    expect(gruppen[0].zeiten.map((z) => z.uhr)).toEqual(['09:00', '10:00'])
    expect(gruppen[1].zeiten.map((z) => z.uhr)).toEqual(['00:30', '10:00'])
  })
  it('gibt ohne Zeiten nichts zurück', () => {
    expect(nachTagGruppieren([])).toEqual([])
  })
})
