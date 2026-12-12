import { describe, expect, it } from 'vitest'
import {
  csvText,
  kundenAuswertung,
  stundenKennzahl,
  stundenSumme,
  stundenZahl,
  verlaufSumme,
  verlaufZeitraum,
  type KundeZeile,
  type MonatZeile,
  type StundenZeile,
} from './rechnen'

const heute = new Date(2026, 11, 12)

describe('verlaufZeitraum', () => {
  it('nimmt für die letzten 12 Monate volle Monate bis zum laufenden', () => {
    expect(verlaufZeitraum('zwoelf', heute)).toEqual({
      von: '2026-01-01',
      bis: '2026-12-31',
    })
    expect(verlaufZeitraum('zwoelf', new Date(2026, 1, 3))).toEqual({
      von: '2025-03-01',
      bis: '2026-02-28',
    })
  })

  it('kennt Schaltjahre und 24 Monate', () => {
    expect(verlaufZeitraum('zwei', new Date(2028, 1, 10))).toEqual({
      von: '2026-03-01',
      bis: '2028-02-29',
    })
  })

  it('schneidet das laufende Jahr beim laufenden Monat ab', () => {
    expect(verlaufZeitraum('jahr', new Date(2026, 4, 20))).toEqual({
      von: '2026-01-01',
      bis: '2026-05-31',
    })
    expect(verlaufZeitraum('vorjahr', heute)).toEqual({
      von: '2025-01-01',
      bis: '2025-12-31',
    })
  })
})

const monat = (m: string, umsatz: number): MonatZeile => ({
  monat: m,
  umsatz_cents: umsatz,
  auftragseingang_cents: 0,
  zahlungseingang_cents: 0,
  kosten_cents: 0,
  arbeitsminuten: 0,
})

describe('verlaufSumme', () => {
  it('rechnet Summe, Schnitt und den stärksten Monat', () => {
    const s = verlaufSumme([monat('2026-10-01', 1000), monat('2026-11-01', 4000), monat('2026-12-01', 1001)], 'umsatz_cents')
    expect(s).toEqual({
      summe: 6001,
      schnitt: 2000,
      spitze: { monat: '2026-11-01', wert: 4000 },
    })
  })

  it('kennt ohne Werte keinen stärksten Monat', () => {
    expect(verlaufSumme([monat('2026-12-01', 0)], 'umsatz_cents')).toEqual({
      summe: 0,
      schnitt: 0,
      spitze: null,
    })
    expect(verlaufSumme([], 'umsatz_cents')).toEqual({
      summe: 0,
      schnitt: 0,
      spitze: null,
    })
  })
})

const kunde = (name: string, umsatz: number, offen = 0): KundeZeile => ({
  kunde_id: name,
  name,
  nummer: null,
  umsatz_cents: umsatz,
  rechnungen: 1,
  auftraege: 0,
  offen_cents: offen,
  letzte_rechnung: null,
})

describe('kundenAuswertung', () => {
  it('sortiert nach Umsatz und rechnet Anteile', () => {
    const a = kundenAuswertung([kunde('Klein', 1000), kunde('Groß', 6000), kunde('Mittel', 3000)])
    expect(a.zeilen.map((z) => [z.name, z.anteil])).toEqual([
      ['Groß', 60],
      ['Mittel', 30],
      ['Klein', 10],
    ])
    expect(a.umsatz).toBe(10000)
    expect(a.klumpen?.name).toBe('Groß')
    // Groß (60 %) reicht nicht, mit Mittel sind es 90 %.
    expect(a.achtzig).toBe(2)
  })

  it('meldet keinen Klumpen bei breiter Verteilung oder zu wenigen Kunden', () => {
    expect(kundenAuswertung([kunde('A', 2500), kunde('B', 2500), kunde('C', 2500), kunde('D', 2500)]).klumpen).toBeNull()
    expect(kundenAuswertung([kunde('A', 9000), kunde('B', 1000)]).klumpen).toBeNull()
  })

  it('lässt Kunden ohne Umsatz ohne Anteil und zählt Gutschriften nicht negativ in die Basis', () => {
    const a = kundenAuswertung([kunde('Zahlt nicht', 0, 5000), kunde('Gutschrift', -2000), kunde('Normal', 4000)])
    expect(a.umsatz).toBe(4000)
    expect(a.offen).toBe(5000)
    expect(a.zeilen.find((z) => z.name === 'Zahlt nicht')?.anteil).toBeNull()
    expect(a.zeilen.find((z) => z.name === 'Gutschrift')?.anteil).toBeNull()
    expect(a.zeilen[0].anteil).toBe(100)
  })

  it('kommt mit einer leeren Liste zurecht', () => {
    expect(kundenAuswertung([])).toEqual({
      zeilen: [],
      umsatz: 0,
      offen: 0,
      achtzig: 0,
      klumpen: null,
    })
  })
})

const person = (vorname: string, minuten: number, auftrag: number, frei: number, tage: number): StundenZeile => ({
  mitarbeiter_id: vorname,
  vorname,
  nachname: 'Test',
  aktiv: true,
  minuten,
  minuten_auftrag: auftrag,
  minuten_freigegeben: frei,
  arbeitstage: tage,
  urlaubstage: 1,
  krankheitstage: 0,
})

describe('Stunden', () => {
  it('rechnet Anteil auf Aufträgen, offene Freigabe und Schnitt je Tag', () => {
    expect(
      stundenKennzahl({
        minuten: 2400,
        minuten_auftrag: 1800,
        minuten_freigegeben: 480,
        arbeitstage: 5,
      }),
    ).toEqual({ anteilAuftrag: 75, offen: 1920, jeTag: 480 })
  })

  it('teilt nicht durch null', () => {
    expect(
      stundenKennzahl({
        minuten: 0,
        minuten_auftrag: 0,
        minuten_freigegeben: 0,
        arbeitstage: 0,
      }),
    ).toEqual({ anteilAuftrag: null, offen: 0, jeTag: null })
  })

  it('summiert über alle', () => {
    const s = stundenSumme([person('Mo', 2400, 2400, 480, 5), person('Lena', 600, 300, 600, 1)])
    expect(s).toMatchObject({
      minuten: 3000,
      minuten_auftrag: 2700,
      urlaubstage: 2,
      anteilAuftrag: 90,
      offen: 1920,
      jeTag: 500,
    })
  })

  it('schreibt Minuten als Stunden mit einer Nachkommastelle', () => {
    expect(stundenZahl(2355)).toBe('39,3')
    expect(stundenZahl(0)).toBe('0,0')
    expect(stundenZahl(60)).toBe('1,0')
  })
})

describe('csvText', () => {
  it('trennt mit Semikolon und setzt Anführungszeichen, wo nötig', () => {
    expect(
      csvText(
        ['Kunde', 'Umsatz'],
        [
          ['Müller; Söhne', '1.234,00'],
          ['Sagt "Hallo"', null],
        ],
      ),
    ).toBe('﻿Kunde;Umsatz\r\n"Müller; Söhne";1.234,00\r\n"Sagt ""Hallo""";')
  })

  it('entschärft Texte, die Excel als Formel lesen würde, lässt Zahlen aber in Ruhe', () => {
    const text = csvText(
      ['Name', 'Wert'],
      [
        ['=SUMME(A1)', '-12,50'],
        ['@böse', 7],
        ['+49 621 1', '-'],
      ],
    )
    expect(text).toContain("'=SUMME(A1);-12,50")
    expect(text).toContain("'@böse;7")
    expect(text).toContain("'+49 621 1;'-")
  })
})
