import { describe, expect, it } from 'vitest'
import { betragLesen, csvZeilen, datumLesen, kontoauszugLesen, textAusDatei, zuordnungVorschlag, type OffeneRechnung } from './kontoauszug'

describe('betragLesen', () => {
  it('liest deutsche und englische Schreibweise', () => {
    expect(betragLesen('1.234,56')).toBe(123456)
    expect(betragLesen('-1.234,56')).toBe(-123456)
    expect(betragLesen('1,234.56')).toBe(123456)
    expect(betragLesen('12,5')).toBe(1250)
    expect(betragLesen('100')).toBe(10000)
    expect(betragLesen('1.234')).toBe(123400)
    expect(betragLesen('12.50')).toBe(1250)
  })
  it('kennt nachgestelltes Minus, Plus und Währung', () => {
    expect(betragLesen('250,00-')).toBe(-25000)
    expect(betragLesen('+ 250,00 €')).toBe(25000)
    expect(betragLesen('250,00 EUR')).toBe(25000)
  })
  it('lehnt Unsinn ab', () => {
    expect(betragLesen('')).toBeNull()
    expect(betragLesen('abc')).toBeNull()
    expect(betragLesen('12,34,56x')).toBeNull()
  })
})

describe('datumLesen', () => {
  it('liest die üblichen Formate', () => {
    expect(datumLesen('05.11.2026')).toBe('2026-11-05')
    expect(datumLesen('5.11.26')).toBe('2026-11-05')
    expect(datumLesen('2026-11-05')).toBe('2026-11-05')
    expect(datumLesen('05/11/2026')).toBe('2026-11-05')
  })
  it('lehnt unmögliche Tage ab', () => {
    expect(datumLesen('31.02.2026')).toBeNull()
    expect(datumLesen('heute')).toBeNull()
  })
})

describe('csvZeilen', () => {
  it('achtet auf Anführungszeichen', () => {
    expect(csvZeilen('a;"b;c";"d ""e"""\r\nf;g;h', ';')).toEqual([
      ['a', 'b;c', 'd "e"'],
      ['f', 'g', 'h'],
    ])
  })
})

describe('textAusDatei', () => {
  it('erkennt Windows-1252 und UTF-8', () => {
    expect(textAusDatei(new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]).buffer)).toBe('Müller')
    expect(textAusDatei(new TextEncoder().encode('﻿Müller').buffer as ArrayBuffer)).toBe('Müller')
  })
})

const SPARKASSE = [
  '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"',
  '"DE00123";"05.11.26";"05.11.26";"GUTSCHRIFT";"RE-2026-0012 Malerarbeiten";"";"";"";"";"";"";"Petra Sommer";"DE02 1203 0000 0000 2020 51";"BYLADEM1001";"1.428,00";"EUR";"Umsatz gebucht"',
  '"DE00123";"06.11.26";"06.11.26";"LASTSCHRIFT";"Tankstelle";"";"";"";"";"";"";"Aral AG";"DE02120300000000202051";"";"-80,10";"EUR";"Umsatz gebucht"',
  '"DE00123";"07.11.26";"07.11.26";"GUTSCHRIFT";"kommt noch";"";"";"";"";"";"";"Jemand";"";"";"10,00";"EUR";"Umsatz vorgemerkt"',
].join('\r\n')

describe('kontoauszugLesen', () => {
  it('liest das Sparkassen-Format', () => {
    const e = kontoauszugLesen(SPARKASSE)
    expect(e.fehler).toBeUndefined()
    expect(e.vorgemerkt).toBe(1)
    expect(e.umsaetze).toHaveLength(2)
    expect(e.umsaetze[0]).toMatchObject({
      datum: '2026-11-05',
      betrag_cents: 142800,
      name: 'Petra Sommer',
      iban: 'DE02120300000000202051',
      verwendungszweck: 'RE-2026-0012 Malerarbeiten',
    })
    expect(e.umsaetze[1].betrag_cents).toBe(-8010)
    expect(e.umsaetze[0].referenz).toMatch(/^ka-[0-9a-f]{16}-1$/)
  })

  it('überspringt Vorspann und nimmt bei Eingängen den Zahlungspflichtigen', () => {
    const dkb = [
      '"Girokonto";"DE00 0000"',
      '"Kontostand vom 30.11.2026:";"1.000,00 €"',
      '""',
      '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"',
      '"12.11.26";"12.11.26";"Gebucht";"Hausverwaltung Nord GmbH";"Malermeister Kett";"Rechnung 2026-0013";"Eingang";"DE02120300000000202051";"2.380,00";"";"";""',
      '"13.11.26";"13.11.26";"Gebucht";"Malermeister Kett";"Farbenhandel Brillux";"Material";"Ausgang";"DE02120300000000202051";"-412,30";"";"";""',
      '"14.11.26";"";"Vorgemerkt";"Wer";"Malermeister Kett";"offen";"Eingang";"";"5,00";"";"";""',
    ].join('\n')
    const e = kontoauszugLesen(dkb)
    expect(e.umsaetze.map((u) => [u.name, u.betrag_cents])).toEqual([
      ['Hausverwaltung Nord GmbH', 238000],
      ['Farbenhandel Brillux', -41230],
    ])
    expect(e.vorgemerkt).toBe(1)
  })

  it('liest Volksbank mit eigener IBAN in der ersten Spalte', () => {
    const vr = [
      'Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung',
      'Geschäftskonto;DE11111111111111111111;GENODE00;VR Bank;03.11.2026;03.11.2026;Dr. Lang;DE02120300000000202051;BYLADEM1001;Gutschrift;RE 2026 0014;595,00;EUR;10.000,00',
    ].join('\n')
    const e = kontoauszugLesen(vr)
    expect(e.umsaetze[0]).toMatchObject({ name: 'Dr. Lang', iban: 'DE02120300000000202051', betrag_cents: 59500 })
  })

  it('liest Komma als Trennzeichen mit Punkt als Dezimalzeichen', () => {
    const n26 = ['"Datum","Empfänger","Kontonummer","Transaktionstyp","Verwendungszweck","Betrag (EUR)"', '"2026-11-20","Petra Sommer","DE02120300000000202051","Gutschrift","RE-2026-0015","714.00"'].join('\n')
    const e = kontoauszugLesen(n26)
    expect(e.umsaetze[0]).toMatchObject({ datum: '2026-11-20', betrag_cents: 71400, name: 'Petra Sommer', verwendungszweck: 'RE-2026-0015' })
  })

  it('wertet Soll und Haben als Kennzeichen aus', () => {
    const alt = ['Buchungstag;Valuta;Auftraggeber/Zahlungsempfänger;Vorgang/Verwendungszweck;Umsatz;', '01.11.2026;01.11.2026;Kunde A;Abschlag;500,00;H', '02.11.2026;02.11.2026;Lieferant B;Farbe;120,00;S'].join('\n')
    const e = kontoauszugLesen(alt)
    expect(e.umsaetze.map((u) => u.betrag_cents)).toEqual([50000, -12000])
    expect(e.umsaetze[0].name).toBe('Kunde A')
  })

  it('unterscheidet zwei gleiche Zahlungen am selben Tag und bleibt beim zweiten Einlesen gleich', () => {
    const kopf = 'Buchungstag;Name;Verwendungszweck;Betrag'
    const zeile = '01.11.2026;Kunde A;Abschlag;500,00'
    const a = kontoauszugLesen([kopf, zeile].join('\n'))
    const b = kontoauszugLesen([kopf, zeile, zeile].join('\n'))
    expect(b.umsaetze[0].referenz).toBe(a.umsaetze[0].referenz)
    expect(b.umsaetze[1].referenz).not.toBe(b.umsaetze[0].referenz)
  })

  it('meldet eine Datei ohne Kopfzeile', () => {
    expect(kontoauszugLesen('irgendwas\nnoch was').fehler).toMatch(/Kopfzeile/)
  })

  it('zählt Zeilen, die sich nicht lesen lassen', () => {
    const e = kontoauszugLesen(['Buchungstag;Name;Verwendungszweck;Betrag', '01.11.2026;A;x;10,00', 'Summe;;;abc', ''].join('\n'))
    expect(e.umsaetze).toHaveLength(1)
    expect(e.uebersprungen).toBe(1)
  })
})

describe('zuordnungVorschlag', () => {
  const offene: OffeneRechnung[] = [
    { id: 'r12', nummer: 'RE-2026-0012', offen_cents: 142800, kunde_name: 'Petra Sommer' },
    { id: 'r13', nummer: 'RE-2026-0013', offen_cents: 238000, kunde_name: 'Hausverwaltung Nord GmbH' },
    { id: 'r14', nummer: 'RE-2026-0014', offen_cents: 59500, kunde_name: 'Dr. Lang' },
    { id: 'r15', nummer: 'RE-2026-0015', offen_cents: 59500, kunde_name: 'Familie Yilmaz' },
  ]
  const umsatz = (betrag_cents: number, verwendungszweck: string, name = 'Irgendwer') => ({ betrag_cents, verwendungszweck, name })

  it('ist sicher, wenn Nummer und Betrag passen', () => {
    expect(zuordnungVorschlag(umsatz(142800, 'RE-2026-0012 Danke'), offene)).toMatchObject({ sicherheit: 'hoch', rechnung_ids: ['r12'] })
    expect(zuordnungVorschlag(umsatz(142800, 're 2026 0012'), offene).sicherheit).toBe('hoch')
    expect(zuordnungVorschlag(umsatz(238000, 'Rechnung 2026-0013'), offene)).toMatchObject({ sicherheit: 'hoch', rechnung_ids: ['r13'] })
  })
  it('schlägt bei abweichendem Betrag nur vor', () => {
    expect(zuordnungVorschlag(umsatz(100000, 'Abschlag RE-2026-0012'), offene)).toMatchObject({ sicherheit: 'mittel', rechnung_ids: ['r12'] })
  })
  it('nimmt Betrag und Name, wenn die Nummer fehlt', () => {
    expect(zuordnungVorschlag(umsatz(59500, 'Malerarbeiten', 'Yilmaz, Emre'), offene)).toMatchObject({ sicherheit: 'mittel', rechnung_ids: ['r15'] })
    expect(zuordnungVorschlag(umsatz(238000, 'Danke', 'HV Nord'), offene)).toMatchObject({ sicherheit: 'mittel', rechnung_ids: ['r13'] })
  })
  it('sagt, wenn mehrere in Frage kommen', () => {
    expect(zuordnungVorschlag(umsatz(59500, 'Rechnung'), offene)).toMatchObject({ sicherheit: 'mehrere', rechnung_ids: ['r14', 'r15'] })
  })
  it('nennt einen einzelnen Betragstreffer schwach', () => {
    expect(zuordnungVorschlag(umsatz(142800, 'Überweisung'), offene)).toMatchObject({ sicherheit: 'schwach', rechnung_ids: ['r12'] })
  })
  it('findet nichts ohne Anhaltspunkt und bei Ausgängen', () => {
    expect(zuordnungVorschlag(umsatz(1234, 'Sonstiges'), offene).sicherheit).toBe('keine')
    expect(zuordnungVorschlag(umsatz(-142800, 'RE-2026-0012'), offene).sicherheit).toBe('keine')
  })
})
