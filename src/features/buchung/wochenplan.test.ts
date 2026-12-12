import { describe, expect, it } from 'vitest'
import {
  fensterAendern,
  fensterEntfernen,
  fensterHinzufuegen,
  kurznameGueltig,
  kurznameVorschlag,
  leererPlan,
  planLeer,
  tagKopieren,
  wochenplanLesen,
  wochenplanPruefen,
  wochenplanSpeichern,
} from './wochenplan'

describe('wochenplanLesen', () => {
  it('liest das jsonb der Datenbank', () => {
    const plan = wochenplanLesen({ '1': [['08:00', '12:00'], ['13:00', '16:00']], '5': [['08:00', '14:00']] })
    expect(plan[1]).toEqual([['08:00', '12:00'], ['13:00', '16:00']])
    expect(plan[5]).toEqual([['08:00', '14:00']])
    expect(plan[2]).toEqual([])
  })
  it('wirft Unpassendes weg', () => {
    expect(planLeer(wochenplanLesen(null))).toBe(true)
    expect(planLeer(wochenplanLesen([1, 2]))).toBe(true)
    const plan = wochenplanLesen({ '1': [['08:00'], 'x', [1, 2], ['09:00', '10:00']], '9': [['08:00', '10:00']], '2': 'kaputt' })
    expect(plan[1]).toEqual([['09:00', '10:00']])
    expect(plan[2]).toEqual([])
  })
  it('liest höchstens vier Fenster', () => {
    const f = [['06:00', '07:00'], ['08:00', '09:00'], ['10:00', '11:00'], ['12:00', '13:00'], ['14:00', '15:00']]
    expect(wochenplanLesen({ '3': f })[3]).toHaveLength(4)
  })
})

describe('Bearbeiten', () => {
  it('fügt Fenster hinzu: erst 8 bis 12, dann vier Stunden ab dem letzten Ende, höchstens vier', () => {
    let plan = fensterHinzufuegen(leererPlan(), 2)
    expect(plan[2]).toEqual([['08:00', '12:00']])
    plan = fensterHinzufuegen(plan, 2)
    expect(plan[2][1]).toEqual(['12:00', '16:00'])
    plan = fensterHinzufuegen(fensterHinzufuegen(plan, 2), 2)
    expect(plan[2]).toHaveLength(4)
    expect(fensterHinzufuegen(plan, 2)[2]).toHaveLength(4)
  })
  it('ändert und entfernt, ohne das Original anzufassen', () => {
    const start = fensterHinzufuegen(leererPlan(), 1)
    const geaendert = fensterAendern(start, 1, 0, 1, '11:30')
    expect(geaendert[1]).toEqual([['08:00', '11:30']])
    expect(start[1]).toEqual([['08:00', '12:00']])
    expect(fensterAendern(geaendert, 1, 0, 0, '07:00')[1]).toEqual([['07:00', '11:30']])
    expect(fensterEntfernen(geaendert, 1, 0)[1]).toEqual([])
  })
  it('kopiert einen Tag auf andere', () => {
    const plan = tagKopieren(fensterHinzufuegen(leererPlan(), 1), 1, [2, 3])
    expect(plan[2]).toEqual([['08:00', '12:00']])
    plan[2][0][0] = '09:00'
    expect(plan[1][0][0]).toBe('08:00')
    expect(plan[3][0][0]).toBe('08:00')
  })
})

describe('wochenplanPruefen', () => {
  it('lässt gültige Pläne durch', () => {
    expect(wochenplanPruefen(wochenplanLesen({ '1': [['08:00', '12:00'], ['12:00', '16:00']] }))).toEqual({})
  })
  it('meldet Ende vor Beginn, gleiche Zeiten und fehlende Uhrzeiten', () => {
    expect(wochenplanPruefen(wochenplanLesen({ '1': [['12:00', '08:00']] }))[1]).toMatch(/nach dem Beginn/)
    expect(wochenplanPruefen(wochenplanLesen({ '2': [['08:00', '08:00']] }))[2]).toMatch(/nach dem Beginn/)
    expect(wochenplanPruefen(wochenplanLesen({ '3': [['', '08:00']] }))[3]).toMatch(/Uhrzeit/)
    expect(wochenplanPruefen(wochenplanLesen({ '4': [['8:00', '12:00']] }))[4]).toMatch(/Uhrzeit/)
    expect(wochenplanPruefen(wochenplanLesen({ '4': [['08:00', '24:00']] }))[4]).toMatch(/Uhrzeit/)
  })
  it('meldet Überschneidungen, auch bei falscher Reihenfolge', () => {
    expect(wochenplanPruefen(wochenplanLesen({ '5': [['13:00', '17:00'], ['08:00', '14:00']] }))[5]).toMatch(/überschneiden/)
  })
  it('meldet mehr als vier Fenster', () => {
    const plan = leererPlan()
    plan[1] = [['06:00', '07:00'], ['08:00', '09:00'], ['10:00', '11:00'], ['12:00', '13:00'], ['14:00', '15:00']]
    expect(wochenplanPruefen(plan)[1]).toMatch(/Höchstens 4/)
  })
})

describe('wochenplanSpeichern', () => {
  it('lässt leere Tage weg und sortiert die Fenster', () => {
    const plan = wochenplanLesen({ '1': [['13:00', '16:00'], ['08:00', '12:00']], '2': [] })
    expect(wochenplanSpeichern(plan)).toEqual({ '1': [['08:00', '12:00'], ['13:00', '16:00']] })
    expect(wochenplanSpeichern(leererPlan())).toEqual({})
  })
})

describe('Kurzname', () => {
  it('macht aus dem Betriebsnamen einen Vorschlag', () => {
    expect(kurznameVorschlag('Malermeister Kett GmbH')).toBe('malermeister-kett')
    expect(kurznameVorschlag('Müller & Söhne Heizung GmbH & Co. KG')).toBe('mueller-soehne-heizung')
    expect(kurznameVorschlag('  Elektro Groß-Hanß  ')).toBe('elektro-gross-hanss')
    expect(kurznameVorschlag('Café Ärger e.K.')).toBe('cafe-aerger')
  })
  it('liefert immer einen gültigen Namen', () => {
    expect(kurznameVorschlag('GmbH')).toBe('gmbh')
    expect(kurznameVorschlag('??')).toBe('termine')
    expect(kurznameVorschlag('')).toBe('termine')
    expect(kurznameGueltig(kurznameVorschlag('A'.repeat(80)))).toBe(true)
    expect(kurznameVorschlag('A'.repeat(80)).length).toBeLessThanOrEqual(48)
  })
  it('prüft wie die Datenbank', () => {
    expect(kurznameGueltig('maler-kett')).toBe(true)
    expect(kurznameGueltig('ab')).toBe(false)
    expect(kurznameGueltig('-abc')).toBe(false)
    expect(kurznameGueltig('abc-')).toBe(false)
    expect(kurznameGueltig('Maler')).toBe(false)
    expect(kurznameGueltig('mit leerzeichen')).toBe(false)
    expect(kurznameGueltig('a'.repeat(49))).toBe(false)
    expect(kurznameGueltig('a'.repeat(48))).toBe(true)
  })
})
