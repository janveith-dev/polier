import { describe, expect, it } from 'vitest'
import { mailStand, nochmalMoeglich } from './stand'

const jetzt = new Date('2026-12-17T10:00:00Z')
const vor = (sekunden: number) => new Date(jetzt.getTime() - sekunden * 1000).toISOString()

describe('Stand einer Mail', () => {
  it('nennt gesendet und gescheitert beim Namen', () => {
    expect(mailStand({ status: 'gesendet', versuche: 1, abgeholt_am: vor(10) }, jetzt)).toBe('gesendet')
    expect(mailStand({ status: 'fehlgeschlagen', versuche: 1, abgeholt_am: vor(10) }, jetzt)).toBe('fehlgeschlagen')
    expect(mailStand({ status: 'wartet', versuche: 0, abgeholt_am: null }, jetzt)).toBe('wartet')
  })

  it('hält eine abgeholte Mail zwei Minuten lang für unterwegs, danach für ungeklärt', () => {
    expect(mailStand({ status: 'in_arbeit', versuche: 1, abgeholt_am: vor(30) }, jetzt)).toBe('unterwegs')
    expect(mailStand({ status: 'in_arbeit', versuche: 1, abgeholt_am: vor(120) }, jetzt)).toBe('unterwegs')
    expect(mailStand({ status: 'in_arbeit', versuche: 1, abgeholt_am: vor(121) }, jetzt)).toBe('unklar')
    expect(mailStand({ status: 'in_arbeit', versuche: 1, abgeholt_am: null }, jetzt)).toBe('unklar')
  })
})

describe('Noch ein Versuch', () => {
  it('geht für wartende, gescheiterte und ungeklärte Mails', () => {
    expect(nochmalMoeglich({ status: 'wartet', versuche: 0, abgeholt_am: null }, jetzt)).toBe(true)
    expect(nochmalMoeglich({ status: 'fehlgeschlagen', versuche: 2, abgeholt_am: vor(5) }, jetzt)).toBe(true)
    expect(nochmalMoeglich({ status: 'in_arbeit', versuche: 1, abgeholt_am: vor(300) }, jetzt)).toBe(true)
  })

  it('geht nicht für gesendete, laufende und dreimal gescheiterte Mails', () => {
    expect(nochmalMoeglich({ status: 'gesendet', versuche: 1, abgeholt_am: vor(5) }, jetzt)).toBe(false)
    expect(nochmalMoeglich({ status: 'in_arbeit', versuche: 1, abgeholt_am: vor(5) }, jetzt)).toBe(false)
    expect(nochmalMoeglich({ status: 'fehlgeschlagen', versuche: 3, abgeholt_am: vor(5) }, jetzt)).toBe(false)
  })
})
