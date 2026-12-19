import { describe, expect, it } from 'vitest'
import { automatikHinweis, MAIL_STAND, mailStand, nochmalMoeglich } from './stand'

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

describe('Automatische Mails', () => {
  const auto = (status: string, versuche: number, abgeholt: string | null) => ({ status, versuche, abgeholt_am: abgeholt, automatisch: true })

  it('lassen sich nicht von Hand noch einmal schicken', () => {
    expect(nochmalMoeglich(auto('wartet', 0, null), jetzt)).toBe(false)
    expect(nochmalMoeglich(auto('fehlgeschlagen', 1, vor(5)), jetzt)).toBe(false)
    expect(nochmalMoeglich(auto('in_arbeit', 1, vor(300)), jetzt)).toBe(false)
  })

  it('kennen den Stand „entfallen“', () => {
    expect(mailStand(auto('verfallen', 0, null), jetzt)).toBe('verfallen')
    expect(MAIL_STAND.verfallen.label).toBe('Entfallen')
    expect(automatikHinweis(auto('verfallen', 0, null), jetzt)).toMatch(/nicht verschickt/)
  })

  it('sagen, ob Polier es noch einmal versucht', () => {
    expect(automatikHinweis(auto('wartet', 0, null), jetzt)).toMatch(/von selbst/)
    expect(automatikHinweis(auto('fehlgeschlagen', 1, vor(5)), jetzt)).toMatch(/noch einmal\.$/)
    expect(automatikHinweis(auto('fehlgeschlagen', 3, vor(5)), jetzt)).toMatch(/nicht noch einmal/)
    expect(automatikHinweis(auto('in_arbeit', 1, vor(300)), jetzt)).toMatch(/in ein paar Minuten/)
    expect(automatikHinweis(auto('in_arbeit', 3, vor(300)), jetzt)).toMatch(/nicht noch einmal/)
  })

  it('sprechen bei Meldungen ans Büro nicht vom Kunden', () => {
    const meldung = (status: string, versuche: number) => ({ ...auto(status, versuche, vor(5)), anlass: 'buero_buchung' })
    expect(automatikHinweis(meldung('verfallen', 0), jetzt)).toMatch(/Meldung nicht verschickt.*Adresse deines Betriebs/)
    expect(automatikHinweis(meldung('fehlgeschlagen', 3), jetzt)).toMatch(/Prüf die E-Mail-Adresse deines Betriebs/)
    expect(automatikHinweis(meldung('fehlgeschlagen', 1), jetzt)).toMatch(/noch einmal\.$/)
    expect(automatikHinweis({ ...auto('fehlgeschlagen', 3, vor(5)), anlass: 'termin_bestaetigung' }, jetzt)).toMatch(/Ruf den Kunden/)
  })

  it('nennen bei Erinnerungen aus der Plantafel die Gründe, die es dort gibt', () => {
    const erinnerung = (status: string, versuche: number) => ({ ...auto(status, versuche, vor(5)), anlass: 'termin_plan_erinnerung' })
    expect(automatikHinweis(erinnerung('verfallen', 0), jetzt)).toMatch(/Erinnerung nicht verschickt.*gelöscht.*ausgeschaltet.*Adresse des Kunden/)
    expect(automatikHinweis(erinnerung('verfallen', 0), jetzt)).not.toMatch(/abgesagt/)
    expect(automatikHinweis(erinnerung('fehlgeschlagen', 3), jetzt)).toMatch(/Ruf den Kunden/)
    // Bei der Wartung gibt es einen Versuch je Fälligkeit; was nicht hinausgeht, liegt wieder beim Büro.
    const wartung = (status: string, versuche: number) => ({ ...auto(status, versuche, vor(5)), anlass: 'wartung_erinnerung' })
    expect(automatikHinweis(wartung('verfallen', 0), jetzt)).toMatch(/Erinnerung nicht verschickt.*Regel umgestellt.*unter Freigaben/)
    expect(automatikHinweis(wartung('fehlgeschlagen', 3), jetzt)).toMatch(/nicht noch einmal.*unter Freigaben/)
    expect(automatikHinweis(wartung('fehlgeschlagen', 1), jetzt)).toMatch(/noch einmal\.$/)
    expect(automatikHinweis(wartung('wartet', 0), jetzt)).toMatch(/von selbst/)
  })

  it('haben zu gesendeten und laufenden Mails nichts hinzuzufügen', () => {
    expect(automatikHinweis(auto('gesendet', 1, vor(5)), jetzt)).toBeNull()
    expect(automatikHinweis(auto('in_arbeit', 1, vor(5)), jetzt)).toBeNull()
    expect(automatikHinweis({ status: 'fehlgeschlagen', versuche: 1, abgeholt_am: vor(5) }, jetzt)).toBeNull()
  })
})
