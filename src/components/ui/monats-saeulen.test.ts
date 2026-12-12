import { describe, expect, it } from 'vitest'
import { achsenMaximum, beschriftungsSchritt } from './monats-saeulen'

describe('achsenMaximum', () => {
  it('nimmt die nächste glatte Zahl, die sich in vier Schritte teilen lässt', () => {
    expect(achsenMaximum(11869)).toBe(20000)
    expect(achsenMaximum(7800)).toBe(8000)
    expect(achsenMaximum(39.3)).toBe(40)
    expect(achsenMaximum(160)).toBe(200)
  })

  it('hat ohne Werte eine feste Obergrenze', () => {
    expect(achsenMaximum(0)).toBe(4000)
    expect(achsenMaximum(0, 40)).toBe(40)
  })
})

describe('beschriftungsSchritt', () => {
  it('dünnt die Monatsnamen aus, wenn es eng wird', () => {
    expect(beschriftungsSchritt(6)).toBe(1)
    expect(beschriftungsSchritt(12)).toBe(1)
    expect(beschriftungsSchritt(24)).toBe(2)
    expect(beschriftungsSchritt(36)).toBe(3)
  })
})
