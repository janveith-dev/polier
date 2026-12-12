import { describe, expect, it } from 'vitest'
import { STUFEN_CHANCE, chance, chanceLesen, eigeneChance, gewichteterWert, pipelineSumme } from './chance'

describe('chance', () => {
  it('nimmt ohne eigene Einschätzung den Richtwert der Stufe', () => {
    expect(chance({ status: 'anfrage', wahrscheinlichkeit: null })).toBe(STUFEN_CHANCE.anfrage)
    expect(chance({ status: 'besichtigung', wahrscheinlichkeit: null })).toBe(30)
    expect(chance({ status: 'angebot', wahrscheinlichkeit: null })).toBe(60)
  })

  it('lässt die eigene Einschätzung gewinnen, auch bei 0', () => {
    expect(chance({ status: 'anfrage', wahrscheinlichkeit: 80 })).toBe(80)
    expect(chance({ status: 'angebot', wahrscheinlichkeit: 0 })).toBe(0)
  })

  it('stellt entschiedene Anfragen fest, egal was eingetragen ist', () => {
    expect(chance({ status: 'gewonnen', wahrscheinlichkeit: 20 })).toBe(100)
    expect(chance({ status: 'verloren', wahrscheinlichkeit: 90 })).toBe(0)
  })

  it('hält Ausreißer im Rahmen', () => {
    expect(chance({ status: 'anfrage', wahrscheinlichkeit: 140 })).toBe(100)
    expect(chance({ status: 'anfrage', wahrscheinlichkeit: -5 })).toBe(0)
    expect(chance({ status: 'anfrage', wahrscheinlichkeit: Number.NaN })).toBe(10)
  })

  it('weiß, ob eine eigene Einschätzung zählt', () => {
    expect(eigeneChance({ status: 'angebot', wahrscheinlichkeit: 75 })).toBe(true)
    expect(eigeneChance({ status: 'angebot', wahrscheinlichkeit: null })).toBe(false)
    expect(eigeneChance({ status: 'gewonnen', wahrscheinlichkeit: 75 })).toBe(false)
  })
})

describe('gewichteterWert', () => {
  it('rechnet Wert mal Wahrscheinlichkeit und rundet auf den Cent', () => {
    expect(gewichteterWert({ status: 'angebot', wahrscheinlichkeit: null, wert_cents: 210000 })).toBe(126000)
    expect(gewichteterWert({ status: 'anfrage', wahrscheinlichkeit: 33, wert_cents: 1005 })).toBe(332)
  })

  it('zählt ohne Wert nichts', () => {
    expect(gewichteterWert({ status: 'angebot', wahrscheinlichkeit: 90, wert_cents: null })).toBe(0)
  })
})

describe('pipelineSumme', () => {
  it('summiert Wert und gewichteten Wert und zählt Anfragen ohne Wert', () => {
    const s = pipelineSumme([
      { status: 'anfrage', wahrscheinlichkeit: null, wert_cents: 100000 },
      { status: 'besichtigung', wahrscheinlichkeit: 50, wert_cents: 780000 },
      { status: 'angebot', wahrscheinlichkeit: null, wert_cents: null },
    ])
    expect(s).toEqual({ anzahl: 3, wert: 880000, gewichtet: 10000 + 390000, ohneWert: 1 })
  })

  it('ist für eine leere Liste null', () => {
    expect(pipelineSumme([])).toEqual({ anzahl: 0, wert: 0, gewichtet: 0, ohneWert: 0 })
  })
})

describe('chanceLesen', () => {
  it('liest ganze Zahlen von 0 bis 100, mit oder ohne Prozentzeichen', () => {
    expect(chanceLesen('0')).toBe(0)
    expect(chanceLesen(' 75 ')).toBe(75)
    expect(chanceLesen('100 %')).toBe(100)
  })

  it('nimmt leer als „Richtwert“', () => {
    expect(chanceLesen('')).toBeNull()
    expect(chanceLesen('   ')).toBeNull()
  })

  it('lehnt alles andere ab', () => {
    expect(chanceLesen('101')).toBeUndefined()
    expect(chanceLesen('-5')).toBeUndefined()
    expect(chanceLesen('7,5')).toBeUndefined()
    expect(chanceLesen('viel')).toBeUndefined()
  })
})
