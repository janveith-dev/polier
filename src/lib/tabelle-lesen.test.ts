import { describe, expect, it } from 'vitest'
import { MAX_DATENZEILEN, TabellenFehler, dateiText, kopfNormal, spaltenZuordnen, tabelleLesen, zahlLesen, zelle } from './tabelle-lesen'

describe('tabelleLesen', () => {
  it('erkennt das Semikolon', () => {
    expect(tabelleLesen('Name;Ort\nMüller;Köln\nSchmidt;Bonn')).toEqual({ kopf: ['Name', 'Ort'], zeilen: [['Müller', 'Köln'], ['Schmidt', 'Bonn']] })
  })

  it('erkennt das Komma', () => {
    expect(tabelleLesen('Name,Ort\nMüller,Köln')).toEqual({ kopf: ['Name', 'Ort'], zeilen: [['Müller', 'Köln']] })
  })

  it('erkennt den Tabulator (aus Excel kopiert)', () => {
    expect(tabelleLesen('Name\tPreis\nFarbe\t12,50\nPinsel\t3,99')).toEqual({ kopf: ['Name', 'Preis'], zeilen: [['Farbe', '12,50'], ['Pinsel', '3,99']] })
  })

  it('hält Semikolon-Dateien mit Dezimalkomma zusammen', () => {
    const t = tabelleLesen('Bezeichnung;Preis\nFarbe;12,50\nPinsel;3,99')
    expect(t.kopf).toEqual(['Bezeichnung', 'Preis'])
    expect(t.zeilen[0]).toEqual(['Farbe', '12,50'])
  })

  it('liest Anführungszeichen mit Trennzeichen darin', () => {
    const t = tabelleLesen('Name;Notiz\n"Müller; Hans";"sagt ""hallo"""')
    expect(t.zeilen).toEqual([['Müller; Hans', 'sagt "hallo"']])
  })

  it('liest Zeilenumbrüche in Anführungszeichen', () => {
    const t = tabelleLesen('Name,Notiz\r\nMüller,"Zeile 1\nZeile 2"\r\nSchmidt,ok')
    expect(t.zeilen).toEqual([['Müller', 'Zeile 1\nZeile 2'], ['Schmidt', 'ok']])
  })

  it('entfernt die BOM', () => {
    expect(tabelleLesen('﻿Name;Ort\nA;B').kopf).toEqual(['Name', 'Ort'])
  })

  it('überspringt leere Zeilen und trimmt Zellen', () => {
    const t = tabelleLesen('Name ; Ort\n\n  Müller  ;  Köln \n;;\n\nSchmidt;Bonn\n')
    expect(t.kopf).toEqual(['Name', 'Ort'])
    expect(t.zeilen).toEqual([['Müller', 'Köln'], ['Schmidt', 'Bonn']])
  })

  it('füllt zu kurze Zeilen auf', () => {
    expect(tabelleLesen('A;B;C\n1;2').zeilen).toEqual([['1', '2', '']])
  })

  it('lehnt eine leere Datei verständlich ab', () => {
    expect(() => tabelleLesen('')).toThrow(TabellenFehler)
    expect(() => tabelleLesen('  \n \n')).toThrow(/nichts drin/)
    expect(() => tabelleLesen('﻿')).toThrow(TabellenFehler)
  })

  it('erlaubt eine Datei nur mit Kopfzeile', () => {
    expect(tabelleLesen('Name;Ort')).toEqual({ kopf: ['Name', 'Ort'], zeilen: [] })
  })

  it('lehnt zu viele Zeilen ab', () => {
    const viele = ['Name;Ort', ...Array.from({ length: MAX_DATENZEILEN + 1 }, (_, i) => `K${i};Köln`)].join('\n')
    expect(() => tabelleLesen(viele)).toThrow(/höchstens 2\.000/)
    const genug = ['Name;Ort', ...Array.from({ length: MAX_DATENZEILEN }, (_, i) => `K${i};Köln`)].join('\n')
    expect(tabelleLesen(genug).zeilen).toHaveLength(MAX_DATENZEILEN)
  })
})

describe('dateiText', () => {
  it('liest UTF-8', () => {
    expect(dateiText(new TextEncoder().encode('Straße Müller').buffer as ArrayBuffer)).toBe('Straße Müller')
  })

  it('fällt bei Windows-1252 zurück', () => {
    // „Müller Straße“ in Windows-1252: ü = 0xFC, ß = 0xDF
    const bytes = new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x20, 0x53, 0x74, 0x72, 0x61, 0xdf, 0x65])
    expect(dateiText(bytes.buffer)).toBe('Müller Straße')
  })

  it('lehnt zu große Dateien ab', () => {
    expect(() => dateiText(new ArrayBuffer(2 * 1024 * 1024 + 1))).toThrow(/2 MB/)
  })
})

describe('zahlLesen', () => {
  it.each([
    ['1.234,50', 1234.5],
    ['1234,5', 1234.5],
    ['1234.5', 1234.5],
    ['1,234.50', 1234.5],
    ['12,5 %', 12.5],
    ['19%', 19],
    ['49 €', 49],
    ['€ 49,90', 49.9],
    ['49,90 EUR', 49.9],
    ['1.800', 1800],
    ['12.500.000', 12500000],
    ['0.125', 0.125],
    ['-3,5', -3.5],
    ['0', 0],
    ['7', 7],
  ])('%s → %s', (text, erwartet) => {
    expect(zahlLesen(text)).toBe(erwartet)
  })

  it.each(['', '  ', 'abc', 'zwölf', '1,2,3x', '--5', '€'])('„%s“ ist unlesbar', (text) => {
    expect(zahlLesen(text)).toBeNull()
  })
})

describe('Spalten zuordnen', () => {
  const aliase = {
    email: { genau: ['E-Mail', 'Mail'], teil: ['email'] },
    strasse: { genau: ['Straße', 'Adresse'] },
    name: { genau: ['Name'] },
  }

  it('normalisiert Umlaute und Satzzeichen', () => {
    expect(kopfNormal(' Straße-Nr. ')).toBe('strassenr')
    expect(kopfNormal('Größe')).toBe('groesse')
  })

  it('ordnet ganze Treffer zu, jedes Ziel höchstens einmal', () => {
    expect(spaltenZuordnen(['NAME', 'E-Mail', 'Strasse', 'Adresse', 'Foo'], aliase)).toEqual(['name', 'email', 'strasse', null, null])
  })

  it('nimmt Teiltreffer nur für freie Ziele', () => {
    expect(spaltenZuordnen(['E-Mail-Adresse', 'Mail'], aliase)).toEqual([null, 'email'])
    expect(spaltenZuordnen(['E-Mail-Adresse'], aliase)).toEqual(['email'])
  })

  it('liest Zellen nach Ziel', () => {
    const z = ['Müller', ' a@b.de ', '']
    const zuordnung = ['name', 'email', 'strasse'] as const
    expect(zelle(z, [...zuordnung], 'email')).toBe('a@b.de')
    expect(zelle(z, [...zuordnung], 'strasse')).toBeNull()
    expect(zelle(z, ['name', null, null], 'email')).toBeNull()
  })
})
