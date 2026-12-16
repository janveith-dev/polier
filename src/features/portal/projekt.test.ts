import { describe, expect, it } from 'vitest'
import { projektSchritt, terminText } from './projekt'

describe('projektSchritt', () => {
  it('ordnet den Status des Auftrags den drei Schritten zu', () => {
    expect(projektSchritt('geplant')).toBe(0)
    expect(projektSchritt('in_arbeit')).toBe(1)
    // Abgeschlossen und abgerechnet sehen für den Kunden gleich aus: fertig.
    expect(projektSchritt('abgeschlossen')).toBe(3)
    expect(projektSchritt('abgerechnet')).toBe(3)
  })

  it('zeigt bei einem stornierten Auftrag keine Schritte', () => {
    expect(projektSchritt('storniert')).toBeNull()
  })
})

describe('terminText', () => {
  // Ohne Zeitzone gelesen, damit der Test überall dasselbe ergibt.
  it('nennt Wochentag, Datum und Uhrzeit', () => {
    expect(terminText({ beginn: '2026-03-02T07:00:00', ende: '2026-03-02T15:30:00', ganztaegig: false })).toEqual({ tag: 'Montag, 2. März 2026', zeit: '07:00 bis 15:30 Uhr' })
  })

  it('lässt bei ganztägigen Terminen die Uhrzeit weg', () => {
    expect(terminText({ beginn: '2026-03-02T00:00:00', ende: '2026-03-02T23:59:00', ganztaegig: true })).toEqual({ tag: 'Montag, 2. März 2026', zeit: 'ganztägig' })
  })

  it('nennt bei mehreren Tagen den ersten und den letzten', () => {
    expect(terminText({ beginn: '2026-03-02T07:00:00', ende: '2026-03-04T12:00:00', ganztaegig: false })).toEqual({
      tag: 'Montag, 2. März 2026 bis Mittwoch, 4. März 2026',
      zeit: 'ab 07:00 Uhr, am letzten Tag bis 12:00 Uhr',
    })
    expect(terminText({ beginn: '2026-03-02T00:00:00', ende: '2026-03-04T23:59:00', ganztaegig: true }).zeit).toBe('ganztägig')
  })
})
