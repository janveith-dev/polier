import { describe, expect, it } from 'vitest'
import { ansichtenFuer, einstellungenLesen, einstellungenSchreiben, kachelnFuer, vorgabeAnsicht } from './einstellungen'

describe('Dashboard-Einstellungen lesen', () => {
  it('nimmt ohne Einstellungen die Vorgabe der Rolle', () => {
    expect(einstellungenLesen(null, 'admin')).toEqual({ ansicht: 'inhaber', zeitraum: 'monat', aus: [] })
    expect(einstellungenLesen(undefined, 'buero').ansicht).toBe('buero')
    expect(einstellungenLesen({}, 'monteur').ansicht).toBe('baustelle')
    expect(vorgabeAnsicht('admin')).toBe('inhaber')
  })

  it('übernimmt gültige Werte', () => {
    expect(einstellungenLesen({ ansicht: 'baustelle', zeitraum: 'quartal', aus: ['verlauf', 'heute'] }, 'admin')).toEqual({
      ansicht: 'baustelle',
      zeitraum: 'quartal',
      aus: ['heute', 'verlauf'],
    })
  })

  it('ignoriert Unbekanntes und Unsinn', () => {
    const e = einstellungenLesen({ ansicht: 'chef', zeitraum: 'woche', aus: ['gibt_es_nicht', 'verlauf', 'verlauf', 7, null], irgendwas: 1 }, 'buero')
    expect(e).toEqual({ ansicht: 'buero', zeitraum: 'monat', aus: ['verlauf'] })
    expect(einstellungenLesen([], 'admin').ansicht).toBe('inhaber')
    expect(einstellungenLesen('x', 'admin').ansicht).toBe('inhaber')
    expect(einstellungenLesen({ aus: 'verlauf' }, 'admin').aus).toEqual([])
    expect(einstellungenLesen({ aus: { verlauf: true } }, 'admin').aus).toEqual([])
  })

  it('lässt eine Ansicht nur zu, wenn die Rolle sie sehen darf', () => {
    expect(einstellungenLesen({ ansicht: 'inhaber' }, 'monteur').ansicht).toBe('baustelle')
    expect(einstellungenLesen({ ansicht: 'inhaber' }, 'buero').ansicht).toBe('buero')
    expect(einstellungenLesen({ ansicht: 'buero' }, 'monteur').ansicht).toBe('baustelle')
    expect(ansichtenFuer('monteur')).toEqual(['baustelle'])
    expect(ansichtenFuer('buero')).toEqual(['baustelle', 'buero'])
    expect(ansichtenFuer('admin')).toEqual(['baustelle', 'buero', 'inhaber'])
  })
})

describe('Kacheln je Rolle', () => {
  it('bietet dem Monteur keine Aufgaben an, die er nicht lesen darf', () => {
    expect(kachelnFuer('baustelle', 'monteur')).not.toContain('aufgaben')
    expect(kachelnFuer('baustelle', 'buero')).toContain('aufgaben')
  })

  it('trennt die Ansichten', () => {
    expect(kachelnFuer('inhaber', 'admin')).toContain('liquiditaet')
    expect(kachelnFuer('buero', 'admin')).not.toContain('liquiditaet')
    expect(kachelnFuer('buero', 'buero')).toContain('fokus')
  })
})

describe('Einstellungen schreiben', () => {
  it('behält Unbekanntes bei und überschreibt nur Geändertes', () => {
    expect(einstellungenSchreiben({ ansicht: 'buero', reihenfolge: ['a'] }, { ansicht: 'inhaber' })).toEqual({ ansicht: 'inhaber', reihenfolge: ['a'] })
    expect(einstellungenSchreiben(null, { aus: ['verlauf'] })).toEqual({ aus: ['verlauf'] })
  })
})
