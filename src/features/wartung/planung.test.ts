import { describe, expect, it } from 'vitest'
import { erinnerungStand, geplanterTermin, terminZurWartung, zeitraumAus } from './planung'

const t = (id: string, tag: string, von = '08:00', bis = '10:00') => ({ id, beginn: new Date(`${tag}T${von}:00`).toISOString(), ende: new Date(`${tag}T${bis}:00`).toISOString() })

describe('geplanterTermin', () => {
  const jetzt = new Date('2026-12-12T15:00:00')

  it('nimmt den nächsten, der noch aussteht', () => {
    const termine = [t('spaet', '2027-01-20'), t('bald', '2026-12-14'), t('vorbei', '2026-12-01')]
    expect(geplanterTermin(termine, [], jetzt)?.id).toBe('bald')
  })

  it('zählt einen Termin von heute bis zum Abend', () => {
    expect(geplanterTermin([t('heute', '2026-12-12', '08:00', '10:00')], [], jetzt)?.id).toBe('heute')
  })

  it('überspringt Termine, zu denen die Wartung schon eingetragen ist', () => {
    const termine = [t('a', '2026-12-14'), t('b', '2026-12-21')]
    expect(geplanterTermin(termine, ['a', null], jetzt)?.id).toBe('b')
    expect(geplanterTermin(termine, ['a', 'b'], jetzt)).toBeNull()
  })

  it('kennt keinen Termin, wenn alle vorbei sind', () => {
    expect(geplanterTermin([t('alt', '2026-12-11')], [], jetzt)).toBeNull()
    expect(geplanterTermin([], [], jetzt)).toBeNull()
  })
})

describe('terminZurWartung', () => {
  const termine = [t('frueh', '2026-12-02'), t('nah', '2026-12-10'), t('danach', '2026-12-15'), t('uralt', '2026-11-01')]

  it('nimmt den spätesten freien Termin bis zu diesem Tag', () => {
    expect(terminZurWartung(termine, [], '2026-12-12')?.id).toBe('nah')
    expect(terminZurWartung(termine, [], '2026-12-10')?.id).toBe('nah')
    expect(terminZurWartung(termine, [], '2026-12-09')?.id).toBe('frueh')
  })

  it('nimmt keinen verbrauchten und keinen späteren Termin', () => {
    expect(terminZurWartung(termine, ['nah'], '2026-12-12')?.id).toBe('frueh')
    expect(terminZurWartung(termine, ['nah', 'frueh'], '2026-12-12')).toBeNull()
  })

  it('schaut höchstens zwei Wochen zurück', () => {
    expect(terminZurWartung(termine, [], '2026-12-16')?.id).toBe('danach')
    expect(terminZurWartung([t('uralt', '2026-11-01')], [], '2026-12-12')).toBeNull()
    expect(terminZurWartung([t('grenze', '2026-11-28')], [], '2026-12-12')?.id).toBe('grenze')
    expect(terminZurWartung([t('knapp', '2026-11-27')], [], '2026-12-12')).toBeNull()
  })
})

describe('zeitraumAus', () => {
  it('baut Beginn und Ende in Ortszeit', () => {
    const z = zeitraumAus('2026-12-14', '08:00', '10:30')
    expect(z).not.toBeNull()
    expect(new Date(z!.beginn).getHours()).toBe(8)
    expect(new Date(z!.ende).getMinutes()).toBe(30)
    expect(new Date(z!.ende).getTime() - new Date(z!.beginn).getTime()).toBe(150 * 60_000)
  })

  it('lehnt Unvollständiges und verdrehte Zeiten ab', () => {
    expect(zeitraumAus('', '08:00', '10:00')).toBeNull()
    expect(zeitraumAus('2026-12-14', '', '10:00')).toBeNull()
    expect(zeitraumAus('2026-12-14', '10:00', '10:00')).toBeNull()
    expect(zeitraumAus('2026-12-14', '11:00', '10:00')).toBeNull()
    expect(zeitraumAus('14.12.2026', '08:00', '10:00')).toBeNull()
  })
})

describe('erinnerungStand', () => {
  const m = (status: string, stichtag: string, gesendet_am: string | null = null) => ({ status, stichtag, gesendet_am })

  it('zeigt, was zu dieser Fälligkeit hinausging oder noch unterwegs ist', () => {
    expect(erinnerungStand([m('gesendet', '2027-01-15', '2027-01-02T09:05:00Z')], '2027-01-15')).toEqual({ art: 'gesendet', am: '2027-01-02T09:05:00Z' })
    expect(erinnerungStand([m('wartet', '2027-01-15')], '2027-01-15')).toEqual({ art: 'unterwegs' })
    expect(erinnerungStand([m('in_arbeit', '2027-01-15')], '2027-01-15')).toEqual({ art: 'unterwegs' })
  })

  it('schweigt zu Mails einer früheren Fälligkeit und zu allem, was nicht hinausging', () => {
    expect(erinnerungStand([m('gesendet', '2026-01-15', '2026-01-02T09:05:00Z')], '2027-01-15')).toBeNull()
    expect(erinnerungStand([m('verfallen', '2027-01-15'), m('fehlgeschlagen', '2027-01-15')], '2027-01-15')).toBeNull()
    expect(erinnerungStand([], '2027-01-15')).toBeNull()
  })
})
