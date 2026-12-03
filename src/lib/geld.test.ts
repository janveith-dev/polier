import { describe, expect, it } from 'vitest'
import { belegSummen, betrag, centsAusEingabe, euro, prozentVon, ustBetrag, zahlAusEingabe, zeilenSumme } from './geld'

describe('zeilenSumme', () => {
  it('rechnet Menge mal Einzelpreis', () => {
    expect(zeilenSumme(86.5, 1250)).toBe(108125)
    expect(zeilenSumme(3, 8990)).toBe(26970)
  })

  it('zieht den Rabatt je Zeile ab', () => {
    expect(zeilenSumme(32, 1400, 10)).toBe(40320)
    expect(zeilenSumme(1, 9999, 33.33)).toBe(6666)
  })

  it('rundet halbe Cent weg von null, auch bei negativen Mengen', () => {
    expect(zeilenSumme(0.5, 1)).toBe(1)
    expect(zeilenSumme(-0.5, 1)).toBe(-1)
    expect(zeilenSumme(0.5, 3)).toBe(2)
    expect(zeilenSumme(-0.5, 3)).toBe(-2)
  })

  it('bleibt bei Gleitkomma-Fallen exakt', () => {
    // 0,1 + 0,2 ist in Gleitkomma nicht 0,3. Menge wird in Tausendsteln gerechnet.
    expect(zeilenSumme(0.1 + 0.2, 1000)).toBe(300)
    expect(zeilenSumme(1.005, 1000)).toBe(1005)
    expect(zeilenSumme(999999.999, 99999999)).toBe(99999998900000)
  })
})

describe('belegSummen', () => {
  it('rechnet die Umsatzsteuer je Steuersatz auf die Summe, nicht je Zeile', () => {
    // Drei Zeilen zu 0,33 €: je Zeile wären es 3 × 6 ct = 18 ct Steuer, auf die Summe 19 ct.
    const p = { art: 'position' as const, menge: 1, einzelpreis_cents: 33, rabatt_prozent: 0, ust_satz: 19 }
    const s = belegSummen([p, p, p])
    expect(s).toMatchObject({ netto: 99, ust: 19, brutto: 118 })
  })

  it('trennt nach Steuersätzen und lässt Titel, Texte und Bedarfspositionen aus', () => {
    const s = belegSummen([
      { art: 'titel', menge: 1, einzelpreis_cents: 99999, rabatt_prozent: 0, ust_satz: 19 },
      { art: 'position', menge: 2, einzelpreis_cents: 10000, rabatt_prozent: 0, ust_satz: 19 },
      { art: 'position', menge: 1, einzelpreis_cents: 5000, rabatt_prozent: 0, ust_satz: 7 },
      { art: 'position', menge: 1, einzelpreis_cents: 3000, rabatt_prozent: 0, ust_satz: 0 },
      { art: 'position', menge: 1, einzelpreis_cents: 70000, rabatt_prozent: 0, ust_satz: 19, optional: true },
    ])
    expect(s.jeSatz).toEqual([
      { satz: 19, netto: 20000, ust: 3800 },
      { satz: 7, netto: 5000, ust: 350 },
      { satz: 0, netto: 3000, ust: 0 },
    ])
    expect(s).toMatchObject({ netto: 28000, ust: 4150, brutto: 32150 })
  })

  it('kommt mit einem leeren Beleg zurecht', () => {
    expect(belegSummen([])).toEqual({ netto: 0, ust: 0, brutto: 0, positionen: 0, rabatt: 0, jeSatz: [] })
  })
})

describe('ustBetrag', () => {
  it('rundet kaufmännisch', () => {
    expect(ustBetrag(175415, 19)).toBe(33329)
    expect(ustBetrag(-175415, 19)).toBe(-33329)
    expect(ustBetrag(50, 7)).toBe(4)
  })
})

describe('Eingabe und Ausgabe', () => {
  it('schreibt Beträge deutsch', () => {
    expect(euro(123450).replace(/ /g, ' ')).toBe('1.234,50 €')
    expect(betrag(-5)).toBe('-0,05')
    expect(euro(null).replace(/ /g, ' ')).toBe('0,00 €')
  })

  it('liest deutsche und englische Schreibweisen', () => {
    expect(zahlAusEingabe('1.234,5')).toBe(1234.5)
    expect(zahlAusEingabe('12,5')).toBe(12.5)
    expect(zahlAusEingabe('12.5')).toBe(12.5)
    expect(zahlAusEingabe('1.234.567')).toBe(1234567)
    // Ein Betrieb tippt 1.800 und meint eintausendachthundert.
    expect(zahlAusEingabe('1.800')).toBe(1800)
    expect(zahlAusEingabe('12.500')).toBe(12500)
    expect(zahlAusEingabe('0.125')).toBe(0.125)
    expect(zahlAusEingabe('1.80')).toBe(1.8)
    expect(zahlAusEingabe('1.8000')).toBe(1.8)
    expect(zahlAusEingabe('1.2.3')).toBeNull()
    expect(zahlAusEingabe('5.')).toBe(5)
    expect(zahlAusEingabe(' 49 € ')).toBe(49)
    expect(zahlAusEingabe('-3,25')).toBe(-3.25)
    expect(zahlAusEingabe('abc')).toBeNull()
    expect(zahlAusEingabe('')).toBeNull()
    expect(zahlAusEingabe('1,2,3')).toBeNull()
  })

  it('wandelt Eingaben in Cent', () => {
    expect(centsAusEingabe('1.234,50')).toBe(123450)
    expect(centsAusEingabe('0,29')).toBe(29)
    expect(centsAusEingabe('19,999')).toBe(2000)
    expect(centsAusEingabe('1.800')).toBe(180000)
  })
})

describe('Rabatt auf den Beleg', () => {
  const zeilen = [
    { art: 'position' as const, menge: 10, einzelpreis_cents: 3333, rabatt_prozent: 0, ust_satz: 19 },
    { art: 'position' as const, menge: 1, einzelpreis_cents: 999, rabatt_prozent: 0, ust_satz: 7 },
    { art: 'position' as const, menge: 5, einzelpreis_cents: 10000, rabatt_prozent: 0, ust_satz: 19, optional: true },
  ]

  it('zieht den Rabatt je Steuersatz ab und rechnet die Steuer auf den Rest', () => {
    const s = belegSummen(zeilen, 3)
    // 19 %: 333,30 − 10,00 = 323,30 · 7 %: 9,99 − 0,30 = 9,69
    expect(s.positionen).toBe(34329)
    expect(s.rabatt).toBe(1030)
    expect(s.netto).toBe(33299)
    expect(s.jeSatz).toEqual([
      { satz: 19, netto: 32330, ust: 6143 },
      { satz: 7, netto: 969, ust: 68 },
    ])
    expect(s.brutto).toBe(33299 + 6143 + 68)
  })

  it('lässt ohne Rabatt alles beim Alten', () => {
    const s = belegSummen(zeilen)
    expect(s.rabatt).toBe(0)
    expect(s.netto).toBe(s.positionen)
  })

  it('rechnet Anteile kaufmännisch gerundet', () => {
    expect(prozentVon(1000, 2.5)).toBe(25)
    expect(prozentVon(333, 50)).toBe(167)
    expect(prozentVon(-333, 50)).toBe(-167)
  })
})
