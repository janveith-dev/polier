import { describe, expect, it } from 'vitest'
import { pruefungAmpel } from './pruefung'

const heute = new Date(2026, 11, 2) // 2. Dezember 2026

describe('pruefungAmpel', () => {
  it('ohne Datum gibt es keine Ampel', () => {
    expect(pruefungAmpel(null, heute).stufe).toBe('ohne')
  })
  it('gestern abgelaufen ist überfällig', () => {
    const a = pruefungAmpel('2026-12-01', heute)
    expect(a.stufe).toBe('ueberfaellig')
    expect(a.variante).toBe('fehler')
    expect(a.text).toBe('überfällig seit 01.12.2026')
  })
  it('heute und in 30 Tagen sind fällig', () => {
    expect(pruefungAmpel('2026-12-02', heute).text).toBe('heute fällig')
    expect(pruefungAmpel('2027-01-01', heute).stufe).toBe('bald')
  })
  it('in 31 Tagen ist noch ruhig', () => {
    expect(pruefungAmpel('2027-01-02', heute).stufe).toBe('ok')
  })
})
