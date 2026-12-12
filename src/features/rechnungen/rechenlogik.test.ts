import { describe, expect, it } from 'vitest'
import {
  einbehaltOffen,
  einbehaltStand,
  einbehaltVorschau,
  feldNamen,
  forderungOffen,
  guthaben,
  gutschriftStatus,
  skontoAbgelaufen,
  skontoRest,
  skontoSatz,
  skontoVorschlag,
  summenZeilen,
  verlaufSatz,
} from './rechenlogik'

const nbsp = (s: string) => s.replace(/ /g, ' ')

describe('Skonto', () => {
  it('schlägt den vereinbarten Anteil vor, höchstens den offenen Betrag', () => {
    expect(skontoVorschlag({ forderung_cents: 119000, offen_cents: 119000, skonto_prozent: 2, skonto_gebucht_cents: 0 })).toBe(2380)
    // Der Kunde hat schon 98 % überwiesen: genau der Rest steht ihm als Abzug zu.
    expect(skontoVorschlag({ forderung_cents: 119000, offen_cents: 2380, skonto_prozent: 2, skonto_gebucht_cents: 0 })).toBe(2380)
    expect(skontoVorschlag({ forderung_cents: 119000, offen_cents: 1000, skonto_prozent: 2, skonto_gebucht_cents: 0 })).toBe(1000)
  })
  it('zieht schon gebuchtes Skonto ab und liefert ohne Skonto nichts', () => {
    expect(skontoRest(119000, 2, 2380)).toBe(0)
    expect(skontoRest(119000, 2.5, 1000)).toBe(1975)
    expect(skontoRest(119000, 0, 0)).toBe(0)
    expect(skontoRest(-5000, 2, 0)).toBe(0)
  })
  it('erkennt die abgelaufene Frist', () => {
    expect(skontoAbgelaufen('2026-12-11', '2026-12-11')).toBe(false)
    expect(skontoAbgelaufen('2026-12-11', '2026-12-12')).toBe(true)
    expect(skontoAbgelaufen(null, '2026-12-12')).toBe(false)
  })
  it('schreibt den Skonto-Satz nur solange er gilt', () => {
    const p = { skonto_prozent: 2, skonto_bis: '2026-12-11', forderung: 119000, offen: 119000, heute: '2026-12-03' }
    expect(nbsp(skontoSatz(p)!)).toBe('Bei Zahlung bis zum 11.12.2026 2 % Skonto: 1.166,20 €')
    expect(skontoSatz({ ...p, heute: '2026-12-12' })).toBeNull()
    expect(skontoSatz({ ...p, skonto_prozent: 0 })).toBeNull()
    expect(skontoSatz({ ...p, offen: 0 })).toBeNull()
    expect(nbsp(skontoSatz({ ...p, skonto_prozent: 2.5 })!)).toContain('2,5 % Skonto')
  })
})

describe('Einbehalt', () => {
  const r = { einbehalt_cents: 5950, einbehalt_bezahlt_cents: 2000, einbehalt_faellig_am: '2026-12-01' }
  it('rechnet den offenen Einbehalt und seinen Stand', () => {
    expect(einbehaltOffen(r)).toBe(3950)
    expect(einbehaltStand(r, '2026-12-03')).toBe('ueberfaellig')
    expect(einbehaltStand(r, '2026-12-01')).toBe('offen')
    expect(einbehaltStand({ ...r, einbehalt_bezahlt_cents: 5950 }, '2026-12-03')).toBe('bezahlt')
    expect(einbehaltStand({ ...r, einbehalt_cents: 0 }, '2026-12-03')).toBe('keiner')
    expect(einbehaltStand({ ...r, einbehalt_faellig_am: null }, '2026-12-03')).toBe('offen')
  })
  it('zeigt im Entwurf, was der Einbehalt sein wird', () => {
    expect(einbehaltVorschau(119000, 0, 5)).toBe(5950)
    expect(einbehaltVorschau(119000, 59500, 5)).toBe(2975)
    expect(einbehaltVorschau(119000, 0, 0)).toBe(0)
  })
})

describe('Gutschrift', () => {
  it('trennt Guthaben und Forderung', () => {
    const g = { typ: 'gutschrift' as const, forderung_cents: -11900, bezahlt_cents: 0 }
    expect(guthaben(g)).toBe(11900)
    expect(guthaben({ ...g, bezahlt_cents: -11900 })).toBe(0)
    expect(forderungOffen(g)).toBe(0)
    expect(forderungOffen({ typ: 'rechnung', forderung_cents: 1000, bezahlt_cents: 400 })).toBe(600)
    expect(guthaben({ typ: 'rechnung', forderung_cents: 1000, bezahlt_cents: 0 })).toBe(0)
  })
  it('nennt den Status einer Gutschrift anders', () => {
    expect(gutschriftStatus({ typ: 'gutschrift', status: 'bezahlt' })?.label).toBe('Ausgeglichen')
    expect(gutschriftStatus({ typ: 'rechnung', status: 'bezahlt' })).toBeNull()
  })
})

describe('Summenzeilen', () => {
  const basis = { typ: 'rechnung' as const, netto: 100000, brutto: 119000, jeSatz: [{ satz: 19, ust: 19000 }], abschlaege_netto_cents: 0, abschlaege_ust_cents: 0, einbehalt_cents: 0, forderung: 119000, bezahlt_cents: 0 }
  it('hält die einfache Rechnung schlicht', () => {
    const z = summenZeilen(basis)
    expect(z.map((x) => x.label)).toEqual(['Summe netto', 'zzgl. 19 % Umsatzsteuer', 'Rechnungsbetrag'])
    expect(z[2].stark).toBe(true)
  })
  it('zieht den Sicherheitseinbehalt mit Fälligkeit ab', () => {
    const z = summenZeilen({ ...basis, einbehalt_cents: 5950, einbehalt_prozent: 5, einbehalt_faellig_am: '2031-11-20', forderung: 113050 })
    expect(z.map((x) => x.label)).toEqual(['Summe netto', 'zzgl. 19 % Umsatzsteuer', 'Rechnungsbetrag', 'abzüglich Sicherheitseinbehalt 5 %, fällig am 20.11.2031', 'Noch zu zahlen'])
    expect(z[3].cents).toBe(-5950)
    expect(z[4]).toMatchObject({ cents: 113050, stark: true })
    expect(z[2].stark).toBe(false)
  })
  it('kombiniert Abschläge und Einbehalt', () => {
    const z = summenZeilen({ ...basis, abschlaege_netto_cents: 50000, abschlaege_ust_cents: 9500, einbehalt_cents: 2975, forderung: 56525 })
    expect(z.map((x) => x.label)).toContain('Gesamtleistung brutto')
    expect(z.at(-1)).toMatchObject({ label: 'Noch zu zahlen', cents: 56525 })
  })
  it('benennt die Teilrechnung', () => {
    expect(summenZeilen({ ...basis, typ: 'teil' })[2].label).toBe('Betrag dieser Teilrechnung')
  })
  it('zeigt bei der Gutschrift Betrag im Minus und verrechneten Teil', () => {
    const g = { ...basis, typ: 'gutschrift' as const, netto: -10000, brutto: -11900, jeSatz: [{ satz: 19, ust: -1900 }], forderung: -11900 }
    expect(summenZeilen(g).map((x) => x.label)).toEqual(['Summe netto', 'zzgl. 19 % Umsatzsteuer', 'Gutschriftsbetrag'])
    const z = summenZeilen({ ...g, bezahlt_cents: -4000 })
    expect(z.at(-2)).toMatchObject({ label: 'bereits verrechnet oder erstattet', cents: -4000 })
    expect(z.at(-1)).toMatchObject({ label: 'Offenes Guthaben', cents: -7900 })
    expect(summenZeilen({ ...g, bezahlt_cents: -11900 }).at(-1)?.cents).toBe(0)
  })
  it('zeigt bezahlte Teile einer Rechnung', () => {
    const z = summenZeilen({ ...basis, bezahlt_cents: 19000 })
    expect(z.at(-1)).toMatchObject({ label: 'Offener Betrag', cents: 100000 })
  })
})

describe('Verlauf', () => {
  it('schreibt lesbare Sätze', () => {
    expect(verlaufSatz({ ereignis: 'angelegt', details: { typ: 'teil', nummer: null } })).toBe('Teilrechnung als Entwurf angelegt')
    expect(verlaufSatz({ ereignis: 'festgeschrieben', details: { nummer: 'RE-2026-0004' } })).toBe('Festgeschrieben als RE-2026-0004')
    expect(verlaufSatz({ ereignis: 'mahnung', details: { mahnstufe: 2 } })).toBe('Mahnung erstellt')
    expect(verlaufSatz({ ereignis: 'storniert', details: {} })).toBe('Storniert')
    expect(verlaufSatz({ ereignis: 'geloescht', details: null })).toBe('Entwurf gelöscht')
  })
  it('übersetzt geänderte Felder und lässt Technisches weg', () => {
    expect(verlaufSatz({ ereignis: 'geaendert', details: { felder: ['skonto_prozent', 'skonto_tage', 'einbehalt_prozent', 'lohnanteil_zeigen'] } })).toBe(
      'Geändert: Skonto, Skontofrist, Sicherheitseinbehalt, Lohnanteil nach § 35a',
    )
    expect(feldNamen(['abschlaege_netto_cents', 'abschlaege_ust_cents', 'unbekannt_xyz'])).toEqual(['Abschlagsabzug'])
    expect(verlaufSatz({ ereignis: 'geaendert', details: { felder: ['unbekannt_xyz'] } })).toBe('Angaben geändert')
  })
  it('beschreibt Zahlungen nach Art und Vorzeichen', () => {
    const s = (ereignis: string, details: object) => nbsp(verlaufSatz({ ereignis, details }))
    expect(s('zahlung', { betrag_cents: 116620, art: 'ueberweisung', datum: '2026-12-03' })).toBe('Zahlung gebucht: 1.166,20 € (Überweisung) am 03.12.2026')
    expect(s('zahlung', { betrag_cents: 2380, art: 'skonto', datum: '2026-12-03' })).toBe('Skontoabzug gebucht: 23,80 € am 03.12.2026')
    expect(s('zahlung', { betrag_cents: 5950, art: 'einbehalt' })).toBe('Einbehalt gebucht: 59,50 €')
    expect(s('zahlung', { betrag_cents: 11900, art: 'verrechnung' })).toBe('Verrechnung mit Gutschrift gebucht: 119,00 €')
    expect(s('zahlung', { betrag_cents: -11900, art: 'verrechnung' })).toBe('Verrechnung mit Rechnung gebucht: 119,00 €')
    expect(s('zahlung', { betrag_cents: -11900, art: 'ueberweisung' })).toBe('Auszahlung gebucht: 119,00 € (Überweisung)')
    expect(s('zahlung_geloescht', { betrag_cents: 100, art: 'bar' })).toBe('Zahlung entfernt: 1,00 € (Bar)')
  })
})
