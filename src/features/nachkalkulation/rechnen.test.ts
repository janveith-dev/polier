import { describe, expect, it } from 'vitest'
import { abweichung, ampel, auftragErgebnis, ergebnis, laeuftNoch, prognoseKosten, prozent, verbraucht, zeilen, zeitraum, type Nachkalkulation } from './rechnen'

const basis: Nachkalkulation = {
  auftrag_id: 'a',
  erloes_cents: 1_000_000,
  fakturiert_cents: 0,
  soll_lohn_cents: 300_000,
  soll_material_cents: 200_000,
  soll_fremd_cents: 0,
  soll_geraet_cents: 0,
  soll_sonstiges_cents: 0,
  ist_lohn_cents: 330_000,
  ist_material_cents: 250_000,
  ist_fremd_cents: 40_000,
  ist_geraet_cents: 0,
  ist_sonstiges_cents: 0,
  stunden_soll: 60,
  stunden_ist: 66,
  ek_fehlt: 0,
  kostensatz_fehlt: false,
}

describe('ampel', () => {
  it('bleibt grün bis 5 % über Soll', () => {
    expect(ampel(1000, 0)).toBe('gruen')
    expect(ampel(1000, 1000)).toBe('gruen')
    expect(ampel(1000, 1050)).toBe('gruen')
  })
  it('wird gelb über 5 % und rot über 15 %', () => {
    expect(ampel(1000, 1051)).toBe('gelb')
    expect(ampel(1000, 1150)).toBe('gelb')
    expect(ampel(1000, 1151)).toBe('rot')
  })
  it('sagt ohne Soll nichts', () => {
    expect(ampel(0, 500)).toBe('ohne')
    expect(abweichung(0, 500)).toBeNull()
  })
  it('rechnet die Abweichung auf eine Nachkommastelle', () => {
    expect(abweichung(300_000, 330_000)).toBe(10)
    expect(abweichung(200_000, 190_000)).toBe(-5)
    expect(abweichung(3000, 3100)).toBe(3.3)
  })
})

describe('laufender Auftrag', () => {
  it('gilt bis zum Abschluss als laufend', () => {
    expect(laeuftNoch('geplant')).toBe(true)
    expect(laeuftNoch('in_arbeit')).toBe(true)
    expect(laeuftNoch('abgeschlossen')).toBe(false)
    expect(laeuftNoch('abgerechnet')).toBe(false)
  })
  it('sagt, wie viel vom Soll verbraucht ist', () => {
    expect(verbraucht(545_038, 65_876)).toBe(12)
    expect(verbraucht(1000, 1300)).toBe(130)
    expect(verbraucht(0, 500)).toBeNull()
  })
  it('rechnet die Prognose je Kostenart mit dem höheren Wert', () => {
    // Lohn 330 über Soll 300, Material 250 über 200, Fremd 40 ohne Soll.
    expect(prognoseKosten(basis)).toBe(330_000 + 250_000 + 40_000)
    // Noch kaum etwas gebucht: Prognose ist das Soll.
    expect(prognoseKosten({ ...basis, ist_lohn_cents: 10_000, ist_material_cents: 0, ist_fremd_cents: 0 })).toBe(500_000)
  })
})

describe('ergebnis', () => {
  it('zieht die Kosten vom Auftragswert ab', () => {
    const e = auftragErgebnis(basis)
    expect(e.erloes).toBe(1_000_000)
    expect(e.soll).toBe(500_000)
    expect(e.ist).toBe(620_000)
    expect(e.dbSoll).toBe(500_000)
    expect(e.dbIst).toBe(380_000)
    expect(e.margeSoll).toBe(50)
    expect(e.margeIst).toBe(38)
    expect(e.ampel).toBe('rot')
  })
  it('nimmt das Abgerechnete, wenn es über dem Auftragswert liegt', () => {
    expect(auftragErgebnis({ ...basis, fakturiert_cents: 1_200_000 }).erloes).toBe(1_200_000)
    expect(auftragErgebnis({ ...basis, erloes_cents: 0, fakturiert_cents: 80_000 }).erloes).toBe(80_000)
  })
  it('hat ohne Erlös keine Marge', () => {
    const e = ergebnis({ erloes_cents: 0, fakturiert_cents: 0, soll: 0, ist: 12_000 })
    expect(e.margeIst).toBeNull()
    expect(e.dbIst).toBe(-12_000)
    expect(prozent(e.margeIst)).toBe('–')
  })
  it('stuft jede Kostenart einzeln ein', () => {
    const z = zeilen(basis)
    expect(z.map((x) => x.ampel)).toEqual(['gelb', 'rot', 'ohne', 'ohne', 'ohne'])
  })
})

describe('zeitraum', () => {
  const tag = new Date(2026, 10, 14) // 14.11.2026
  it('liefert Monat, Quartal und Jahr einschließlich letztem Tag', () => {
    expect(zeitraum('monat', tag)).toEqual({ von: '2026-11-01', bis: '2026-11-30' })
    expect(zeitraum('quartal', tag)).toEqual({ von: '2026-10-01', bis: '2026-12-31' })
    expect(zeitraum('jahr', tag)).toEqual({ von: '2026-01-01', bis: '2026-12-31' })
    expect(zeitraum('vorjahr', tag)).toEqual({ von: '2025-01-01', bis: '2025-12-31' })
    expect(zeitraum('alle', tag)).toEqual({ von: null, bis: null })
  })
  it('kennt den Februar im Schaltjahr', () => {
    expect(zeitraum('monat', new Date(2028, 1, 10))).toEqual({ von: '2028-02-01', bis: '2028-02-29' })
    expect(zeitraum('quartal', new Date(2027, 1, 10))).toEqual({ von: '2027-01-01', bis: '2027-03-31' })
  })
})

describe('prozent', () => {
  it('schreibt mit Komma', () => {
    expect(prozent(12.5)).toBe('12,5 %')
    expect(prozent(-3)).toBe('-3,0 %')
  })
})
