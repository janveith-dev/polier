import { describe, expect, it } from 'vitest'
import { fristVorschlag, gewaehrleistungAmpel } from './ampel'

const heute = new Date(2026, 11, 2)

describe('gewaehrleistungAmpel', () => {
  it('gestern abgelaufen: neutral', () => {
    const a = gewaehrleistungAmpel('2026-12-01', heute)
    expect(a).toMatchObject({ stufe: 'abgelaufen', variante: 'neutral', text: 'abgelaufen' })
  })
  it('bis 90 Tage: Hinweis mit Resttagen', () => {
    expect(gewaehrleistungAmpel('2026-12-02', heute).text).toBe('endet heute')
    expect(gewaehrleistungAmpel('2026-12-03', heute).text).toBe('noch 1 Tag')
    const a = gewaehrleistungAmpel('2027-03-02', heute)
    expect(a.stufe).toBe('bald')
    expect(a.text).toBe('noch 90 Tage')
  })
  it('ab 91 Tagen ruhig', () => {
    expect(gewaehrleistungAmpel('2027-03-03', heute).stufe).toBe('laeuft')
  })
})

describe('fristVorschlag', () => {
  it('BGB: fünf Jahre', () => {
    expect(fristVorschlag('2026-03-15', 'bgb')).toBe('2031-03-15')
  })
  it('VOB/B: vier Jahre', () => {
    expect(fristVorschlag('2026-03-15', 'vob')).toBe('2030-03-15')
  })
  it('Schaltjahr: 29. Februar wird 28. Februar', () => {
    expect(fristVorschlag('2024-02-29', 'bgb')).toBe('2029-02-28')
  })
})
