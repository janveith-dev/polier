import { describe, expect, it } from 'vitest'
import { adresseTaugt, erinnerungLabel, erinnerungsAdresse, erinnerungsBezug, erinnerungsPlan } from './erinnerung'

describe('Erinnerung an den Kunden', () => {
  it('nimmt die erste Adresse, die es gibt, und schreibt sie klein', () => {
    expect(erinnerungsAdresse({ kunde: ' Petra.Wagner@Example.org ', anfrageKontakt: 'scholz@example.org' })).toBe('petra.wagner@example.org')
    expect(erinnerungsAdresse({ kunde: '  ', anfrageKunde: null, anfrageKontakt: 'scholz@example.org' })).toBe('scholz@example.org')
    expect(erinnerungsAdresse({ kunde: null, anfrageKunde: 'roth@example.org', anfrageKontakt: 'scholz@example.org' })).toBe('roth@example.org')
    expect(erinnerungsAdresse({})).toBeNull()
  })

  it('erkennt Adressen, die kein Mailserver annähme', () => {
    expect(adresseTaugt('petra.wagner@example.org')).toBe(true)
    expect(adresseTaugt('kein at zeichen')).toBe(false)
    expect(adresseTaugt('a@b')).toBe(false)
    expect(adresseTaugt('a b@example.org')).toBe(false)
  })

  it('rechnet bei ganztägigen Terminen von 8 Uhr an', () => {
    const mitternacht = new Date(2026, 11, 21, 0, 0)
    expect(erinnerungsBezug(mitternacht, true)).toEqual(new Date(2026, 11, 21, 8, 0))
    expect(erinnerungsBezug(new Date(2026, 11, 21, 6, 30), false)).toEqual(new Date(2026, 11, 21, 6, 30))
  })

  it('sagt, wann die Erinnerung hinausgeht', () => {
    const jetzt = new Date(2026, 11, 19, 10, 0)
    // Übermorgen um 9, einen Tag vorher: morgen um 9.
    expect(erinnerungsPlan(new Date(2026, 11, 21, 9, 0), false, 24, jetzt)).toEqual({ art: 'am', zeit: new Date(2026, 11, 20, 9, 0) })
    // Mit zwei Tagen Vorlauf ist das Fenster schon offen.
    expect(erinnerungsPlan(new Date(2026, 11, 21, 9, 0), false, 48, jetzt)).toEqual({ art: 'gleich' })
    // Ganztägig am Montag, einen Tag vorher: Sonntag um 8.
    expect(erinnerungsPlan(new Date(2026, 11, 21, 0, 0), true, 24, jetzt)).toEqual({ art: 'am', zeit: new Date(2026, 11, 20, 8, 0) })
    // Weniger als eine Stunde vorher verschickt Polier nichts mehr.
    expect(erinnerungsPlan(new Date(2026, 11, 19, 10, 45), false, 24, jetzt)).toEqual({ art: 'zu_spaet' })
    expect(erinnerungsPlan(new Date(2026, 11, 18, 9, 0), false, 24, jetzt)).toEqual({ art: 'zu_spaet' })
  })

  it('benennt die Auswahl', () => {
    expect(erinnerungLabel(48)).toBe('2 Tage vorher')
    expect(erinnerungLabel(null)).toBeNull()
    expect(erinnerungLabel(5)).toBeNull()
  })
})
