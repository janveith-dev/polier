import { describe, expect, it } from 'vitest'
import { angebotsquote, veraenderung, veraenderungText, vorzeitraum, zeitraumBestimmen } from './zeitraum'

// Ortszeit-Daten, damit die Tests in jeder Zeitzone dasselbe prüfen.
const lokal = (jahr: number, monat: number, tag: number, stunde = 12, minute = 0) => new Date(jahr, monat - 1, tag, stunde, minute)

describe('Zeitraum', () => {
  it('bestimmt den laufenden Monat, Quartal und Jahr', () => {
    const heute = lokal(2026, 12, 12)
    expect(zeitraumBestimmen('monat', 0, heute)).toMatchObject({ von: '2026-12-01', bis: '2026-12-31', label: 'Dezember 2026' })
    expect(zeitraumBestimmen('quartal', 0, heute)).toMatchObject({ von: '2026-10-01', bis: '2026-12-31', label: '4. Quartal 2026' })
    expect(zeitraumBestimmen('jahr', 0, heute)).toMatchObject({ von: '2026-01-01', bis: '2026-12-31', label: '2026' })
  })

  it('kennt die Monatslängen und das Schaltjahr', () => {
    expect(zeitraumBestimmen('monat', 0, lokal(2028, 2, 10)).bis).toBe('2028-02-29')
    expect(zeitraumBestimmen('monat', 0, lokal(2027, 2, 10)).bis).toBe('2027-02-28')
    expect(zeitraumBestimmen('monat', 0, lokal(2026, 4, 30)).bis).toBe('2026-04-30')
  })

  it('blättert über den Jahreswechsel zurück', () => {
    const heute = lokal(2027, 1, 15)
    const monat = zeitraumBestimmen('monat', 0, heute)
    expect(vorzeitraum(monat, heute)).toMatchObject({ von: '2026-12-01', bis: '2026-12-31', label: 'Dezember 2026', versatz: -1 })
    const quartal = zeitraumBestimmen('quartal', 0, heute)
    expect(quartal).toMatchObject({ von: '2027-01-01', bis: '2027-03-31', label: '1. Quartal 2027' })
    expect(vorzeitraum(quartal, heute)).toMatchObject({ von: '2026-10-01', bis: '2026-12-31', label: '4. Quartal 2026' })
    const jahr = zeitraumBestimmen('jahr', 0, heute)
    expect(vorzeitraum(jahr, heute)).toMatchObject({ von: '2026-01-01', bis: '2026-12-31' })
    expect(zeitraumBestimmen('monat', -13, heute)).toMatchObject({ von: '2025-12-01', bis: '2025-12-31' })
  })

  it('geht nicht in die Zukunft', () => {
    expect(zeitraumBestimmen('monat', 3, lokal(2026, 12, 12))).toMatchObject({ versatz: 0, von: '2026-12-01' })
  })

  it('rechnet in Ortszeit, nicht in UTC, um Mitternacht', () => {
    expect(zeitraumBestimmen('monat', 0, lokal(2026, 12, 31, 23, 59)).bis).toBe('2026-12-31')
    expect(zeitraumBestimmen('monat', 0, lokal(2027, 1, 1, 0, 0)).von).toBe('2027-01-01')
    expect(zeitraumBestimmen('quartal', 0, lokal(2026, 3, 31, 23, 59))).toMatchObject({ von: '2026-01-01', bis: '2026-03-31' })
    expect(zeitraumBestimmen('quartal', 0, lokal(2026, 4, 1, 0, 1))).toMatchObject({ von: '2026-04-01', bis: '2026-06-30' })
  })
})

describe('Veränderung', () => {
  it('rechnet in ganzen Prozent', () => {
    expect(veraenderung(120, 100)).toBe(20)
    expect(veraenderung(75, 100)).toBe(-25)
    expect(veraenderung(100, 100)).toBe(0)
    expect(veraenderung(1, 3)).toBe(-67)
  })

  it('gibt ohne sinnvollen Vorwert keine Prozentzahl', () => {
    expect(veraenderung(100, 0)).toBeNull()
    expect(veraenderung(0, 0)).toBeNull()
    expect(veraenderung(100, -50)).toBeNull()
  })

  it('schreibt Prozent lesbar', () => {
    expect(veraenderungText(12)).toBe('+12 %')
    expect(veraenderungText(-3)).toBe('−3 %')
    expect(veraenderungText(0)).toBe('±0 %')
    expect(veraenderungText(null)).toBe('–')
  })
})

describe('Angebotsquote', () => {
  it('teilt angenommen durch entschieden', () => {
    expect(angebotsquote(3, 1)).toBe(75)
    expect(angebotsquote(1, 2)).toBe(33)
    expect(angebotsquote(0, 4)).toBe(0)
  })

  it('zeigt ohne Entscheidung keine Quote statt einer geteilten Null', () => {
    expect(angebotsquote(0, 0)).toBeNull()
  })
})
