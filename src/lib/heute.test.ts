import { afterEach, describe, expect, it, vi } from 'vitest'
import { heuteInDeutschland } from './format'
import { istUeberfaellig } from './status'

describe('heuteInDeutschland', () => {
  it('nimmt nach Mitternacht deutscher Zeit schon den neuen Tag, auch wenn UTC noch beim alten ist', () => {
    expect(heuteInDeutschland(new Date('2026-12-16T22:59:59Z'))).toBe('2026-12-16')
    expect(heuteInDeutschland(new Date('2026-12-16T23:00:00Z'))).toBe('2026-12-17')
  })

  it('kennt die Sommerzeit', () => {
    expect(heuteInDeutschland(new Date('2026-06-30T21:59:59Z'))).toBe('2026-06-30')
    expect(heuteInDeutschland(new Date('2026-06-30T22:00:00Z'))).toBe('2026-07-01')
  })

  it('wechselt das Jahr zur deutschen Neujahrsnacht', () => {
    expect(heuteInDeutschland(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
  })
})

describe('istUeberfaellig', () => {
  afterEach(() => vi.useRealTimers())

  const offen = { status: 'offen' as const, faellig_am: '2026-12-16' }

  it('gilt ab dem Tag nach der Fälligkeit, gerechnet in deutscher Zeit', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-16T22:30:00Z'))
    expect(istUeberfaellig(offen)).toBe(false)
    // 00:30 Uhr in Deutschland, in UTC noch der 16.
    vi.setSystemTime(new Date('2026-12-16T23:30:00Z'))
    expect(istUeberfaellig(offen)).toBe(true)
  })

  it('betrifft nur Rechnungen mit offenem Betrag', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'))
    expect(istUeberfaellig({ status: 'bezahlt', faellig_am: '2026-12-16' })).toBe(false)
    expect(istUeberfaellig({ status: 'teilbezahlt', faellig_am: '2026-12-16' })).toBe(true)
    expect(istUeberfaellig({ status: 'offen', faellig_am: null })).toBe(false)
  })
})
