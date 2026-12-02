import { describe, expect, it } from 'vitest'
import { freistellungFehlt, gesamtStatus, nachweisStatus, subAmpel } from './nachweise'

const heute = new Date(2026, 11, 2)

describe('nachweisStatus', () => {
  it('ohne Datum ist der Nachweis unbefristet gültig', () => {
    expect(nachweisStatus(null, heute)).toBe('gueltig')
  })
  it('gestern abgelaufen', () => {
    expect(nachweisStatus('2026-12-01', heute)).toBe('abgelaufen')
  })
  it('heute und in 30 Tagen läuft er ab, in 31 Tagen nicht', () => {
    expect(nachweisStatus('2026-12-02', heute)).toBe('laeuft_ab')
    expect(nachweisStatus('2027-01-01', heute)).toBe('laeuft_ab')
    expect(nachweisStatus('2027-01-02', heute)).toBe('gueltig')
  })
})

describe('gesamtStatus', () => {
  it('ohne Nachweise gibt es keinen Status', () => {
    expect(gesamtStatus([], heute)).toBeNull()
  })
  it('nimmt den schlechtesten Einzelstatus', () => {
    const n = [
      { art: 'a1', gueltig_bis: '2028-01-01' },
      { art: 'haftpflicht', gueltig_bis: '2026-12-15' },
    ]
    expect(gesamtStatus(n, heute)).toBe('laeuft_ab')
    expect(gesamtStatus([...n, { art: 'sonstiges', gueltig_bis: '2026-01-01' }], heute)).toBe('abgelaufen')
  })
})

describe('freistellungFehlt', () => {
  it('fehlt ohne Freistellung', () => {
    expect(freistellungFehlt([{ art: 'a1', gueltig_bis: null }], heute)).toBe(true)
    expect(freistellungFehlt([], heute)).toBe(true)
  })
  it('fehlt bei abgelaufener Freistellung', () => {
    expect(freistellungFehlt([{ art: 'freistellung_48b', gueltig_bis: '2026-06-30' }], heute)).toBe(true)
  })
  it('fehlt nicht bei gültiger oder bald ablaufender Freistellung', () => {
    expect(freistellungFehlt([{ art: 'freistellung_48b', gueltig_bis: '2027-12-31' }], heute)).toBe(false)
    expect(freistellungFehlt([{ art: 'freistellung_48b', gueltig_bis: '2026-12-10' }], heute)).toBe(false)
  })
  it('eine zweite, gültige Freistellung genügt', () => {
    const n = [
      { art: 'freistellung_48b', gueltig_bis: '2026-01-01' },
      { art: 'freistellung_48b', gueltig_bis: '2028-01-01' },
    ]
    expect(subAmpel(n, heute)).toEqual({ status: 'abgelaufen', freistellungFehlt: false })
  })
})
