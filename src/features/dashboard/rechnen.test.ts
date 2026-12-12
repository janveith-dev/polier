import { describe, expect, it } from 'vitest'
import { altersklasse, forderungenNachAlter, liquiditaet, tageUeberfaellig } from './forderungen'
import { auslastung, auslastungStart, type AuslastungTermin } from './auslastung'

const lokal = (jahr: number, monat: number, tag: number, stunde = 12, minute = 0) => new Date(jahr, monat - 1, tag, stunde, minute)
const heute = lokal(2026, 12, 14) // Montag

describe('Altersklassen der Forderungen', () => {
  it('ordnet nach Tagen über Fälligkeit', () => {
    expect(tageUeberfaellig('2026-12-14', heute)).toBe(0)
    expect(tageUeberfaellig('2026-12-13', heute)).toBe(1)
    expect(tageUeberfaellig('2026-12-20', heute)).toBe(-6)
    expect(tageUeberfaellig(null, heute)).toBe(0)
    expect([-5, 0, 1, 30, 31, 60, 61].map(altersklasse)).toEqual(['nicht_faellig', 'nicht_faellig', 'tage_1_30', 'tage_1_30', 'tage_31_60', 'tage_31_60', 'ueber_60'])
  })

  it('summiert den offenen Betrag je Klasse und liefert immer vier Klassen', () => {
    const summen = forderungenNachAlter(
      [
        { faellig_am: '2026-12-14', forderung_cents: 10000, bezahlt_cents: 0 },
        { faellig_am: '2026-12-30', forderung_cents: 5000, bezahlt_cents: 2000 },
        { faellig_am: '2026-12-01', forderung_cents: 20000, bezahlt_cents: 0 },
        { faellig_am: '2026-10-20', forderung_cents: 7000, bezahlt_cents: 0 },
        { faellig_am: '2026-01-02', forderung_cents: 1000, bezahlt_cents: 0 },
      ],
      heute,
    )
    expect(summen.map((s) => [s.klasse, s.anzahl, s.cents])).toEqual([
      ['nicht_faellig', 2, 13000],
      ['tage_1_30', 1, 20000],
      ['tage_31_60', 1, 7000],
      ['ueber_60', 1, 1000],
    ])
    expect(forderungenNachAlter([], heute).map((s) => s.cents)).toEqual([0, 0, 0, 0])
  })

  it('rechnet über den Jahreswechsel', () => {
    expect(tageUeberfaellig('2026-12-31', lokal(2027, 1, 2, 0, 5))).toBe(2)
  })
})

describe('Liquiditätsabschnitte', () => {
  it('ordnet Eingänge und Ausgänge nach Fälligkeit; Überfälliges zählt in den ersten Abschnitt', () => {
    const l = liquiditaet(
      [
        { faellig_am: '2026-12-01', cents: 10000 }, // überfällig
        { faellig_am: '2026-12-14', cents: 1000 }, // heute
        { faellig_am: '2027-01-13', cents: 2000 }, // +30
        { faellig_am: '2027-01-14', cents: 3000 }, // +31
        { faellig_am: '2027-02-12', cents: 4000 }, // +60
        { faellig_am: '2027-03-14', cents: 5000 }, // +90
        { faellig_am: '2027-03-15', cents: 6000 }, // +91
      ],
      [
        { faellig_am: '2026-12-10', cents: 500 }, // überfällig
        { faellig_am: '2027-01-20', cents: 8000 },
        { faellig_am: '2027-03-01', cents: 100 },
      ],
      heute,
    )
    expect(l.abschnitte.map((a) => [a.bis, a.eingang_cents, a.ausgang_cents, a.saldo_cents, a.kumuliert_cents])).toEqual([
      [30, 13000, 500, 12500, 12500],
      [60, 7000, 8000, -1000, 11500],
      [90, 5000, 100, 4900, 16400],
    ])
    expect(l.abschnitte[0].eingang_ueberfaellig_cents).toBe(10000)
    expect(l.abschnitte[0].ausgang_ueberfaellig_cents).toBe(500)
    expect(l.abschnitte[1].eingang_ueberfaellig_cents).toBe(0)
    expect(l.spaeter_eingang_cents).toBe(6000)
    expect(l.spaeter_ausgang_cents).toBe(0)
  })

  it('bleibt ohne Posten bei null', () => {
    const l = liquiditaet([], [], heute)
    expect(l.abschnitte.every((a) => a.saldo_cents === 0 && a.kumuliert_cents === 0)).toBe(true)
  })
})

describe('Auslastung', () => {
  const termin = (beginn: Date, ende: Date, mitarbeiter: string[], art: AuslastungTermin['art'] = 'einsatz', ganztaegig = false): AuslastungTermin => ({
    beginn: beginn.toISOString(),
    ende: ende.toISOString(),
    ganztaegig,
    art,
    mitarbeiter_ids: mitarbeiter,
  })

  it('misst geplante gegen verfügbare Stunden je Woche (Mo–Fr, 8 Std)', () => {
    const w = auslastung(
      [
        termin(lokal(2026, 12, 14, 7), lokal(2026, 12, 14, 16), ['a']), // 9 Std
        termin(lokal(2026, 12, 15, 7), lokal(2026, 12, 15, 11), ['a', 'b']), // 4 Std je Kopf
      ],
      ['a', 'b'],
      heute,
    )
    expect(w).toHaveLength(4)
    expect(w[0].verfuegbar_minuten).toBe(2 * 5 * 480)
    expect(w[0].geplant_minuten).toBe(9 * 60 + 2 * 4 * 60)
    expect(w[0].anteil).toBeCloseTo(1020 / 4800)
    expect(w[1].geplant_minuten).toBe(0)
    expect(w[1].anteil).toBe(0)
    expect(w[1].start.getDate()).toBe(21)
  })

  it('zieht Urlaub von der Verfügbarkeit ab und zählt ihn nicht als Arbeit', () => {
    const w = auslastung([termin(lokal(2026, 12, 21), lokal(2026, 12, 23), ['a'], 'urlaub', true)], ['a'], heute)
    expect(w[1].verfuegbar_minuten).toBe(2 * 480) // Mo, Di frei; Mi endet um 00:00 und zählt nicht mehr
    expect(w[1].geplant_minuten).toBe(0)
    expect(w[0].verfuegbar_minuten).toBe(5 * 480)
  })

  it('zählt in der laufenden Woche nur die Tage ab heute', () => {
    const mittwoch = lokal(2026, 12, 16)
    const w = auslastung([termin(lokal(2026, 12, 14, 7), lokal(2026, 12, 14, 15), ['a'])], ['a'], mittwoch)
    expect(w[0].verfuegbar_minuten).toBe(3 * 480)
    expect(w[0].geplant_minuten).toBe(0)
  })

  it('beginnt am Wochenende mit der kommenden Woche', () => {
    expect(auslastungStart(lokal(2026, 12, 12)).getDate()).toBe(14) // Samstag
    expect(auslastungStart(lokal(2026, 12, 13)).getDate()).toBe(14) // Sonntag
    expect(auslastungStart(lokal(2026, 12, 11)).getDate()).toBe(7) // Freitag
    const w = auslastung([], ['a'], lokal(2026, 12, 12))
    expect(w[0].verfuegbar_minuten).toBe(5 * 480)
  })

  it('gibt ohne Mitarbeiter keinen Anteil', () => {
    const w = auslastung([], [], heute)
    expect(w[0].anteil).toBeNull()
  })
})
