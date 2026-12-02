import { describe, expect, it } from 'vitest'
import {
  abschnitte,
  entwurfAus,
  felderAusEntwurf,
  felderLesen,
  istGefuellt,
  maengelLesen,
  mangelTitel,
  offeneMaengel,
  optionenAusText,
  pflichtfelderOffen,
  schluesselAus,
  schluesselRoh,
  werteBereinigen,
  werteLesen,
  wertText,
  type FeldEntwurf,
  type ProtokollFeld,
} from './typen'
import { STANDARD_VORLAGEN, fehlendeStandardVorlagen, standardVorlagenFuer } from './standard-vorlagen'

const dichtheit: ProtokollFeld[] = [
  { schluessel: 'anlagenteil', label: 'Geprüfter Anlagenteil', typ: 'text', pflicht: true, abschnitt: 'Anlage' },
  { schluessel: 'pruefmedium', label: 'Prüfmedium', typ: 'auswahl', optionen: ['Wasser', 'Druckluft'], pflicht: true, abschnitt: 'Prüfung' },
  { schluessel: 'pruefdruck', label: 'Prüfdruck', typ: 'zahl', einheit: 'bar', pflicht: true, abschnitt: 'Prüfung' },
  { schluessel: 'druckabfall', label: 'Druckabfall', typ: 'zahl', einheit: 'bar', abschnitt: 'Prüfung' },
  { schluessel: 'geprueft_am', label: 'Geprüft am', typ: 'datum', pflicht: true, abschnitt: 'Prüfung' },
  { schluessel: 'dicht', label: 'Anlage dicht', typ: 'ja_nein', pflicht: true, abschnitt: 'Ergebnis' },
  { schluessel: 'bemerkungen', label: 'Bemerkungen', typ: 'notiz', abschnitt: 'Ergebnis' },
]

describe('Pflichtfelder', () => {
  it('nennt alle Pflichtfelder, solange nichts eingetragen ist', () => {
    expect(pflichtfelderOffen(dichtheit, {}).map((f) => f.schluessel)).toEqual(['anlagenteil', 'pruefmedium', 'pruefdruck', 'geprueft_am', 'dicht'])
  })

  it('ist leer, wenn alle Pflichtfelder gefüllt sind, auch wenn freiwillige fehlen', () => {
    const werte = { anlagenteil: 'Bad OG', pruefmedium: 'Wasser', pruefdruck: 11, geprueft_am: '2026-12-02', dicht: true }
    expect(pflichtfelderOffen(dichtheit, werte)).toEqual([])
  })

  it('zählt „Nein“ und die Zahl 0 als Antwort', () => {
    const werte = { anlagenteil: 'Bad OG', pruefmedium: 'Wasser', pruefdruck: 0, geprueft_am: '2026-12-02', dicht: false }
    expect(pflichtfelderOffen(dichtheit, werte)).toEqual([])
  })

  it('lässt Leerzeichen, falsche Typen und kaputte Daten nicht als ausgefüllt gelten', () => {
    const werte = { anlagenteil: '   ', pruefmedium: '', pruefdruck: '11', geprueft_am: '02.12.2026', dicht: 'ja' }
    expect(pflichtfelderOffen(dichtheit, werte).map((f) => f.schluessel)).toEqual(['anlagenteil', 'pruefmedium', 'pruefdruck', 'geprueft_am', 'dicht'])
    expect(istGefuellt({ typ: 'zahl' }, Number.NaN)).toBe(false)
    expect(istGefuellt({ typ: 'ja_nein' }, null)).toBe(false)
    expect(istGefuellt({ typ: 'notiz' }, undefined)).toBe(false)
  })

  it('hält die Reihenfolge der Vorlage und ignoriert Werte ohne Feld', () => {
    const werte = { pruefdruck: 6, gibt_es_nicht: 'x' }
    expect(pflichtfelderOffen(dichtheit, werte).map((f) => f.label)).toEqual(['Geprüfter Anlagenteil', 'Prüfmedium', 'Geprüft am', 'Anlage dicht'])
  })

  it('verlangt nichts, wenn die Vorlage keine Pflichtfelder hat', () => {
    expect(pflichtfelderOffen([{ schluessel: 'a', label: 'A', typ: 'text' }], {})).toEqual([])
    expect(pflichtfelderOffen([], {})).toEqual([])
  })
})

describe('Felder, Werte und Mängel aus der Datenbank lesen', () => {
  it('liest eine saubere Feldliste unverändert', () => {
    expect(felderLesen(JSON.parse(JSON.stringify(dichtheit)))).toEqual(dichtheit)
  })

  it('wirft Einträge ohne Schlüssel oder Label und doppelte Schlüssel weg', () => {
    const roh = [
      { schluessel: 'a', label: 'Erstes', typ: 'text' },
      { schluessel: 'a', label: 'Doppelt', typ: 'zahl' },
      { schluessel: '', label: 'Ohne Schlüssel', typ: 'text' },
      { schluessel: 'b', typ: 'text' },
      'unsinn',
      null,
      ['auch', 'unsinn'],
    ]
    expect(felderLesen(roh)).toEqual([{ schluessel: 'a', label: 'Erstes', typ: 'text' }])
  })

  it('macht einen unbekannten Typ zu Text und räumt Beiwerk auf', () => {
    const roh = [
      { schluessel: 'x', label: ' Neu ', typ: 'unterschrift', einheit: 'bar', pflicht: 'ja', abschnitt: '  ' },
      { schluessel: 'w', label: 'Wahl', typ: 'auswahl', optionen: ['Q1', ' Q2 ', '', 'Q1', 7], einheit: 'bar' },
      { schluessel: 'o', label: 'Ohne Optionen', typ: 'auswahl' },
      { schluessel: 'z', label: 'Zahl', typ: 'zahl', einheit: ' bar ', optionen: ['a'], pflicht: true, abschnitt: 'Prüfung' },
    ]
    expect(felderLesen(roh)).toEqual([
      { schluessel: 'x', label: 'Neu', typ: 'text' },
      { schluessel: 'w', label: 'Wahl', typ: 'auswahl', optionen: ['Q1', 'Q2'] },
      { schluessel: 'o', label: 'Ohne Optionen', typ: 'auswahl', optionen: [] },
      { schluessel: 'z', label: 'Zahl', typ: 'zahl', einheit: 'bar', pflicht: true, abschnitt: 'Prüfung' },
    ])
  })

  it('liefert leere Listen für alles, was keine Liste ist', () => {
    expect(felderLesen(null)).toEqual([])
    expect(felderLesen({ schluessel: 'a' })).toEqual([])
    expect(maengelLesen('[]')).toEqual([])
    expect(werteLesen([1, 2])).toEqual({})
    expect(werteLesen(null)).toEqual({})
  })

  it('behält bei den Werten nur Text, Zahlen und Ja/Nein', () => {
    expect(werteLesen({ a: 'Bad', b: 6.5, c: false, d: null, e: { tief: 1 }, f: [1], g: 0 })).toEqual({ a: 'Bad', b: 6.5, c: false, g: 0 })
  })

  it('liest Mängel und lässt Unvollständiges weg', () => {
    const roh = [
      { id: 'm1', beschreibung: 'Silikonfuge Wanne offen', behoben: false },
      { id: 'm2', beschreibung: 'Farbnase Türzarge', frist: '2026-12-15', behoben: true, mangel_id: 'abc' },
      { id: 'm3', beschreibung: 'Frist kaputt', frist: '15.12.', behoben: 'ja' },
      { id: 'm1', beschreibung: 'doppelte id', behoben: false },
      { beschreibung: 'ohne id', behoben: false },
      { id: 'm4', beschreibung: '  ', behoben: false },
    ]
    expect(maengelLesen(roh)).toEqual([
      { id: 'm1', beschreibung: 'Silikonfuge Wanne offen', behoben: false },
      { id: 'm2', beschreibung: 'Farbnase Türzarge', frist: '2026-12-15', behoben: true, mangel_id: 'abc' },
      { id: 'm3', beschreibung: 'Frist kaputt', behoben: false },
    ])
    expect(offeneMaengel(maengelLesen(roh))).toBe(2)
  })
})

describe('Abschnitte', () => {
  it('gruppiert in der Reihenfolge des ersten Vorkommens', () => {
    expect(abschnitte(dichtheit).map((a) => [a.titel, a.felder.length])).toEqual([
      ['Anlage', 1],
      ['Prüfung', 4],
      ['Ergebnis', 2],
    ])
  })

  it('sammelt verstreute Felder eines Abschnitts und stellt Felder ohne Abschnitt zusammen', () => {
    const felder: ProtokollFeld[] = [
      { schluessel: 'a', label: 'A', typ: 'text' },
      { schluessel: 'b', label: 'B', typ: 'text', abschnitt: 'Messen' },
      { schluessel: 'c', label: 'C', typ: 'text' },
      { schluessel: 'd', label: 'D', typ: 'text', abschnitt: 'Messen' },
    ]
    expect(abschnitte(felder).map((a) => [a.titel, a.felder.map((f) => f.schluessel)])).toEqual([
      [null, ['a', 'c']],
      ['Messen', ['b', 'd']],
    ])
    expect(abschnitte([])).toEqual([])
  })
})

describe('Werte als Text', () => {
  it('schreibt Ja/Nein aus, Zahlen deutsch mit Einheit und das Datum deutsch', () => {
    expect(wertText({ typ: 'ja_nein' }, true)).toBe('Ja')
    expect(wertText({ typ: 'ja_nein' }, false)).toBe('Nein')
    expect(wertText({ typ: 'zahl', einheit: 'bar' }, 6.5)).toBe('6,5 bar')
    expect(wertText({ typ: 'zahl' }, 1250)).toBe('1.250')
    expect(wertText({ typ: 'zahl', einheit: 'MΩ' }, 0)).toBe('0 MΩ')
    expect(wertText({ typ: 'datum' }, '2026-12-02')).toBe('02.12.2026')
    expect(wertText({ typ: 'text' }, '  Bad OG ')).toBe('Bad OG')
  })

  it('bleibt leer, wenn nichts eingetragen ist', () => {
    expect(wertText({ typ: 'ja_nein' }, undefined)).toBe('')
    expect(wertText({ typ: 'zahl', einheit: 'bar' }, null)).toBe('')
    expect(wertText({ typ: 'notiz' }, ' ')).toBe('')
  })

  it('räumt vor dem Speichern Werte ohne Feld und mit falschem Typ weg', () => {
    const werte = { anlagenteil: 'Bad OG', pruefdruck: 11, dicht: false, bemerkungen: '  ', fremd: 'x', druckabfall: 'viel' }
    expect(werteBereinigen(dichtheit, werte)).toEqual({ anlagenteil: 'Bad OG', pruefdruck: 11, dicht: false })
  })
})

describe('Mangel am Auftrag', () => {
  it('nimmt eine kurze Beschreibung als Titel', () => {
    expect(mangelTitel('Silikonfuge Wanne offen')).toBe('Silikonfuge Wanne offen')
  })

  it('nimmt die erste Zeile und kürzt an der Wortgrenze', () => {
    expect(mangelTitel('\n  Farbnase an der Türzarge  \nBitte nachschleifen und streichen')).toBe('Farbnase an der Türzarge')
    const lang = 'Im Treppenhaus zwischen erstem und zweitem Obergeschoss löst sich der Anstrich großflächig vom Untergrund ab'
    const titel = mangelTitel(lang)
    expect(titel.length).toBeLessThanOrEqual(80)
    expect(titel.endsWith('…')).toBe(true)
    expect(lang.startsWith(titel.slice(0, -1))).toBe(true)
    expect(titel).toBe('Im Treppenhaus zwischen erstem und zweitem Obergeschoss löst sich der Anstrich…')
  })

  it('kürzt auch ein einzelnes überlanges Wort', () => {
    expect(mangelTitel('x'.repeat(200))).toBe(`${'x'.repeat(79)}…`)
  })
})

describe('Schlüssel für Vorlagenfelder', () => {
  it('schreibt klein, Umlaute aus und Unterstriche statt Sonderzeichen', () => {
    expect(schluesselRoh('Prüfdruck (bar)')).toBe('pruefdruck_bar')
    expect(schluesselRoh('Öffnungen / Revisionsklappen')).toBe('oeffnungen_revisionsklappen')
    expect(schluesselRoh('  Maße & Größe  ')).toBe('masse_groesse')
    expect(schluesselRoh('Café-Bereich übergeben?')).toBe('cafe_bereich_uebergeben')
    expect(schluesselRoh('RCD-Auslösezeit')).toBe('rcd_ausloesezeit')
  })

  it('bleibt eindeutig und fällt bei leerem Ergebnis auf „feld“ zurück', () => {
    expect(schluesselAus('Bemerkungen', [])).toBe('bemerkungen')
    expect(schluesselAus('Bemerkungen', ['bemerkungen'])).toBe('bemerkungen_2')
    expect(schluesselAus('Bemerkungen', ['bemerkungen', 'bemerkungen_2'])).toBe('bemerkungen_3')
    expect(schluesselAus('???', [])).toBe('feld')
    expect(schluesselAus('!!!', ['feld'])).toBe('feld_2')
  })

  it('begrenzt die Länge ohne Unterstrich am Ende', () => {
    const s = schluesselRoh('Ein sehr langes Label mit vielen Wörtern, das niemand als Schlüssel lesen will und soll')
    expect(s.length).toBeLessThanOrEqual(48)
    expect(s).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/)
  })

  it('liest Optionen aus einer Kommaliste', () => {
    expect(optionenAusText('Wasser, Druckluft , ,Inertgas, Wasser')).toEqual(['Wasser', 'Druckluft', 'Inertgas'])
    expect(optionenAusText('  ')).toEqual([])
  })
})

describe('Vorlagen-Editor', () => {
  const neu = (teile: Partial<FeldEntwurf>): FeldEntwurf => ({ schluessel: null, label: '', typ: 'text', einheit: '', optionen: '', pflicht: false, abschnitt: '', ...teile })

  it('behält den Schlüssel bestehender Felder, auch wenn das Label umbenannt wird', () => {
    const entwuerfe = dichtheit.map(entwurfAus)
    entwuerfe[2] = { ...entwuerfe[2], label: 'Druck bei der Prüfung' }
    const ergebnis = felderAusEntwurf(entwuerfe)
    expect(ergebnis.ok).toBe(true)
    if (!ergebnis.ok) return
    expect(ergebnis.felder[2]).toEqual({ schluessel: 'pruefdruck', label: 'Druck bei der Prüfung', typ: 'zahl', einheit: 'bar', pflicht: true, abschnitt: 'Prüfung' })
    expect(ergebnis.felder.map((f) => f.schluessel)).toEqual(dichtheit.map((f) => f.schluessel))
  })

  it('übersteht Hin- und Rückweg ohne Änderung', () => {
    const ergebnis = felderAusEntwurf(dichtheit.map(entwurfAus))
    expect(ergebnis).toEqual({ ok: true, felder: dichtheit })
  })

  it('vergibt neuen Feldern eindeutige Schlüssel, auch gegen spätere bestehende', () => {
    const ergebnis = felderAusEntwurf([neu({ label: 'Bemerkungen', typ: 'notiz' }), neu({ label: 'Bemerkungen' }), ...dichtheit.map(entwurfAus)])
    expect(ergebnis.ok).toBe(true)
    if (!ergebnis.ok) return
    expect(ergebnis.felder.slice(0, 2).map((f) => f.schluessel)).toEqual(['bemerkungen_2', 'bemerkungen_3'])
    expect(new Set(ergebnis.felder.map((f) => f.schluessel)).size).toBe(ergebnis.felder.length)
  })

  it('schreibt Einheit nur bei Zahl und Optionen nur bei Auswahl', () => {
    const ergebnis = felderAusEntwurf([
      neu({ label: 'Raum', typ: 'text', einheit: 'm²', optionen: 'a, b' }),
      neu({ label: 'Fläche', typ: 'zahl', einheit: ' m² ', optionen: 'a, b' }),
      neu({ label: 'Stufe', typ: 'auswahl', einheit: 'm²', optionen: 'Q1, Q2,Q3', pflicht: true, abschnitt: ' Ausführung ' }),
    ])
    expect(ergebnis).toEqual({
      ok: true,
      felder: [
        { schluessel: 'raum', label: 'Raum', typ: 'text' },
        { schluessel: 'flaeche', label: 'Fläche', typ: 'zahl', einheit: 'm²' },
        { schluessel: 'stufe', label: 'Stufe', typ: 'auswahl', optionen: ['Q1', 'Q2', 'Q3'], pflicht: true, abschnitt: 'Ausführung' },
      ],
    })
  })

  it('meldet Felder ohne Bezeichnung und Auswahlfelder ohne Optionen', () => {
    expect(felderAusEntwurf([neu({ label: 'Gut' }), neu({ label: '  ' })])).toEqual({ ok: false, index: 1, fehler: 'Feld 2 hat noch keine Bezeichnung.' })
    const ohne = felderAusEntwurf([neu({ label: 'Stufe', typ: 'auswahl', optionen: 'Q1' })])
    expect(ohne.ok).toBe(false)
    if (!ohne.ok) expect(ohne.index).toBe(0)
  })
})

describe('Standardvorlagen', () => {
  it('sind in sich stimmig: eindeutige Schlüssel, Optionen bei Auswahl, Einheit nur bei Zahl', () => {
    for (const vorlage of STANDARD_VORLAGEN) {
      // Was die Lesefunktion durchlässt, ist genau das, was drinsteht.
      expect(felderLesen(vorlage.felder), vorlage.bezeichnung).toEqual(vorlage.felder)
      expect(vorlage.felder.length, vorlage.bezeichnung).toBeGreaterThan(3)
      for (const feld of vorlage.felder) {
        expect(feld.schluessel, `${vorlage.bezeichnung}: ${feld.label}`).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/)
        if (feld.typ === 'auswahl') expect(feld.optionen?.length ?? 0, `${vorlage.bezeichnung}: ${feld.label}`).toBeGreaterThanOrEqual(2)
        expect(feld.abschnitt, `${vorlage.bezeichnung}: ${feld.label}`).toBeTruthy()
      }
      expect(vorlage.felder.some((f) => f.pflicht), vorlage.bezeichnung).toBe(true)
    }
    expect(new Set(STANDARD_VORLAGEN.map((v) => v.bezeichnung)).size).toBe(STANDARD_VORLAGEN.length)
  })

  it('decken jedes Gewerk und die gewerkübergreifenden Fälle ab', () => {
    for (const gewerk of ['maler', 'shk', 'elektro', 'trockenbau'] as const) {
      expect(STANDARD_VORLAGEN.some((v) => v.gewerk === gewerk), gewerk).toBe(true)
    }
    expect(STANDARD_VORLAGEN.filter((v) => v.gewerk === null).map((v) => v.bezeichnung)).toEqual(['Abnahmeprotokoll', 'Baustellenübergabe / Zustand vor Beginn'])
  })

  it('wählt für einen Malerbetrieb die übergreifenden und die Malervorlage', () => {
    expect(standardVorlagenFuer(['maler']).map((v) => v.bezeichnung)).toEqual(['Abnahmeprotokoll', 'Baustellenübergabe / Zustand vor Beginn', 'Übergabe Malerarbeiten'])
    expect(standardVorlagenFuer([]).every((v) => v.gewerk === null)).toBe(true)
    expect(standardVorlagenFuer(['shk', 'elektro']).filter((v) => v.gewerk !== null).map((v) => v.gewerk)).toEqual(['shk', 'shk', 'elektro'])
  })

  it('übernimmt keine Vorlage doppelt, Abgleich über die Bezeichnung', () => {
    const vorhandene = [{ bezeichnung: ' abnahmeprotokoll ' }, { bezeichnung: 'Eigene Checkliste' }]
    expect(fehlendeStandardVorlagen(['maler'], vorhandene).map((v) => v.bezeichnung)).toEqual(['Baustellenübergabe / Zustand vor Beginn', 'Übergabe Malerarbeiten'])
    expect(fehlendeStandardVorlagen(['maler'], standardVorlagenFuer(['maler']))).toEqual([])
  })

  it('schreiben keine Sollwerte in Bezeichnungen', () => {
    // Felder ja, Grenzwerte nein: keine Ziffern mit Einheit oder Vergleichszeichen in den Labels.
    for (const vorlage of STANDARD_VORLAGEN) {
      for (const feld of vorlage.felder) {
        expect(feld.label, `${vorlage.bezeichnung}: ${feld.label}`).not.toMatch(/[<>≤≥]|\d+\s*(bar|ms|mA|MΩ|Ω|min|°C)/)
      }
    }
  })
})
