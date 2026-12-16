import { describe, expect, it } from 'vitest'
import { formelRechnen, type FormelGroessen } from './formel'
import { raumRechnen, type RaumMasse } from './rechnen'
import { formelGroessen, zeilenMenge, zeilenPositionen, zeilenQuelle, zeilenSummen, type ZeilenRaum } from './zeilen'
import type { KatalogLeistung } from './blitz'

const wohnzimmer: RaumMasse = {
  laenge_m: 5.2,
  breite_m: 4.1,
  hoehe_m: 2.5,
  zusatz_wand_m2: 0,
  zusatz_decke_m2: 0,
  abzuege: [
    { art: 'tuer', breite_m: 0.885, hoehe_m: 2.01, anzahl: 1 },
    { art: 'fenster', breite_m: 1.2, hoehe_m: 1.4, anzahl: 2 },
  ],
}
const ergebnis = raumRechnen(wohnzimmer)
const groessen: FormelGroessen = formelGroessen(wohnzimmer, ergebnis)

const wert = (formel: string) => {
  const r = formelRechnen(formel, groessen)
  if (!r.ok) throw new Error(r.fehler)
  return r.wert
}
const fehler = (formel: string) => {
  const r = formelRechnen(formel, groessen)
  return r.ok ? null : r.fehler
}

describe('Formel im Aufmaß', () => {
  it('rechnet Punkt vor Strich und Klammern', () => {
    expect(wert('2 + 3 * 4')).toBe(14)
    expect(wert('(2 + 3) * 4')).toBe(20)
    expect(wert('10 - 4 - 3')).toBe(3)
    expect(wert('12 / 4 / 3')).toBe(1)
    expect(wert('2 * (3 + (4 - 1))')).toBe(12)
  })

  it('liest Komma und Punkt als Dezimaltrenner', () => {
    expect(wert('1,5 * 2')).toBe(3)
    expect(wert('1.5 * 2')).toBe(3)
    expect(wert(',5 + ,25')).toBe(0.75)
  })

  it('versteht die Schreibweisen von der Baustelle', () => {
    expect(wert('2 x 3,5')).toBe(7)
    expect(wert('2×3,5')).toBe(7)
    expect(wert('2 · 3,5')).toBe(7)
    expect(wert('7 : 2')).toBe(3.5)
    expect(wert('5 − 2')).toBe(3)
    expect(wert('5 – 2')).toBe(3)
    expect(wert('-2 + 5')).toBe(3)
  })

  it('kennt die Größen des Raums, egal wie groß geschrieben', () => {
    expect(wert('L')).toBe(5.2)
    expect(wert('b')).toBe(4.1)
    expect(wert('Höhe')).toBe(2.5)
    expect(wert('L * B')).toBe(21.32)
    expect(wert('Wand')).toBe(ergebnis.wand)
    expect(wert('Decke + Boden')).toBe(42.64)
    expect(wert('Türen + Fenster')).toBe(3)
    // Sockelleiste mit 5 % Verschnitt
    expect(wert('Umfang * 1,05')).toBe(18.61)
    // Fries: einmal um den Raum, 30 cm hoch
    expect(wert('(L + B) * 2 * 0,3')).toBe(5.58)
  })

  it('rundet auf zwei Nachkommastellen', () => {
    expect(wert('1 / 3')).toBe(0.33)
    expect(wert('2 / 3')).toBe(0.67)
    expect(wert('1,005 * 1')).toBe(1.01)
  })

  it('sagt, was an einer Formel nicht stimmt', () => {
    expect(fehler('')).toMatch(/Trag eine Formel ein/)
    expect(fehler('   ')).toMatch(/Trag eine Formel ein/)
    expect(fehler('L * Q')).toMatch(/„Q“ kenne ich nicht/)
    expect(fehler('(2 + 3')).toMatch(/nicht geschlossen/)
    expect(fehler('2 + 3)')).toMatch(/ohne dass eine offen ist/)
    expect(fehler('2 +')).toMatch(/hört mitten in der Rechnung auf/)
    expect(fehler('* 2')).toMatch(/fehlt eine Zahl/)
    expect(fehler('2 3')).toMatch(/fehlt ein Rechenzeichen/)
    expect(fehler('2 L')).toMatch(/fehlt ein Rechenzeichen/)
    expect(fehler('5 / 0')).toMatch(/Durch null/)
    expect(fehler('5 / (L - L)')).toMatch(/Durch null/)
    expect(fehler('1.234,5')).toMatch(/ohne Tausenderpunkt/)
    expect(fehler('2 - 5')).toMatch(/weniger als null/)
    expect(fehler('999999 * 999999')).toMatch(/zu große Menge/)
  })

  it('führt nichts aus, was keine Rechnung ist', () => {
    expect(fehler('alert(1)')).toMatch(/kenne ich nicht/)
    expect(fehler('constructor')).toMatch(/kenne ich nicht/)
    expect(fehler('__proto__')).toMatch(/gehört nicht in eine Formel/)
    expect(fehler('toString')).toMatch(/kenne ich nicht/)
    expect(fehler('2; 3')).toMatch(/gehört nicht in eine Formel/)
    expect(fehler('2 ** 3')).toMatch(/fehlt eine Zahl/)
    expect(fehler('1e3')).toMatch(/fehlt ein Rechenzeichen/)
  })
})

describe('Menge einer Raumzeile', () => {
  it('nimmt Flächen, Umfang und Öffnungen aus dem Raum', () => {
    expect(zeilenMenge({ quelle: 'wand', anzahl: 1, formel: null }, wohnzimmer, ergebnis)).toEqual({ menge: ergebnis.wand })
    expect(zeilenMenge({ quelle: 'decke', anzahl: 1, formel: null }, wohnzimmer, ergebnis).menge).toBe(21.32)
    expect(zeilenMenge({ quelle: 'boden', anzahl: 1, formel: null }, wohnzimmer, ergebnis).menge).toBe(21.32)
    expect(zeilenMenge({ quelle: 'umfang', anzahl: 1, formel: null }, wohnzimmer, ergebnis).menge).toBe(17.72)
    expect(zeilenMenge({ quelle: 'tueren', anzahl: 9, formel: null }, wohnzimmer, ergebnis).menge).toBe(1)
    expect(zeilenMenge({ quelle: 'fenster', anzahl: 9, formel: null }, wohnzimmer, ergebnis).menge).toBe(2)
  })

  it('nimmt bei Zählung die eingetragene Menge', () => {
    expect(zeilenMenge({ quelle: 'anzahl', anzahl: 3, formel: 'L' }, wohnzimmer, ergebnis)).toEqual({ menge: 3 })
    expect(zeilenMenge({ quelle: 'anzahl', anzahl: 2.5, formel: null }, wohnzimmer, ergebnis).menge).toBe(2.5)
    expect(zeilenMenge({ quelle: 'anzahl', anzahl: -1, formel: null }, wohnzimmer, ergebnis).menge).toBe(0)
  })

  it('rechnet die Formel und meldet, wenn sie nicht aufgeht', () => {
    expect(zeilenMenge({ quelle: 'formel', anzahl: 1, formel: 'Wand - 3,5' }, wohnzimmer, ergebnis).menge).toBe(Math.round((ergebnis.wand - 3.5) * 100) / 100)
    const kaputt = zeilenMenge({ quelle: 'formel', anzahl: 1, formel: 'Wand -' }, wohnzimmer, ergebnis)
    expect(kaputt.menge).toBe(0)
    expect(kaputt.fehler).toMatch(/hört mitten/)
    expect(zeilenMenge({ quelle: 'formel', anzahl: 1, formel: null }, wohnzimmer, ergebnis).fehler).toMatch(/Trag eine Formel ein/)
  })

  it('übersetzt den Vorschlag des Blitzangebots', () => {
    expect(zeilenQuelle('wand')).toBe('wand')
    expect(zeilenQuelle('tueren')).toBe('tueren')
    expect(zeilenQuelle('fest')).toBe('anzahl')
    expect(zeilenQuelle('raeume')).toBe('anzahl')
  })
})

const leistung = (id: string, kurztext: string, einheit: string, preis_cents: number, mehr: Partial<KatalogLeistung> = {}): KatalogLeistung => ({
  id,
  kurztext,
  langtext: null,
  einheit,
  preis_cents,
  ust_satz: 19,
  leistungsart: 'lohn',
  ...mehr,
})

const katalog = new Map<string, KatalogLeistung>([
  ['w', leistung('w', 'Wände streichen', 'm²', 890, { langtext: 'Zweimal deckend, Dispersion weiß' })],
  ['d', leistung('d', 'Decke streichen', 'm²', 990)],
  ['t', leistung('t', 'Türblatt lackieren', 'Stk', 8500, { ust_satz: 7, leistungsart: 'material' })],
])

const raeume: ZeilenRaum[] = [
  {
    bezeichnung: 'Wohnzimmer',
    zeilen: [
      { katalog_id: 'w', kurztext: 'Wände streichen (alt)', einheit: 'qm', menge: 41.36 },
      { katalog_id: 'd', kurztext: 'Decke streichen', einheit: 'm²', menge: 21.32 },
      { katalog_id: null, kurztext: 'Stuckleiste ausbessern', einheit: 'lfm', menge: 4 },
    ],
  },
  {
    bezeichnung: '',
    zeilen: [
      { katalog_id: 'w', kurztext: 'Wände streichen', einheit: 'm²', menge: 20.205 },
      { katalog_id: 't', kurztext: 'Türblatt lackieren', einheit: 'Stk', menge: 2 },
      { katalog_id: 'd', kurztext: 'Decke streichen', einheit: 'm²', menge: 0 },
      { katalog_id: 'weg', kurztext: 'Tapete entfernen', einheit: 'm²', menge: 12.5 },
      { katalog_id: null, kurztext: ' stuckleiste ausbessern ', einheit: 'LFM', menge: 1.5 },
    ],
  },
  { bezeichnung: 'Abstellraum', zeilen: [{ katalog_id: 'd', kurztext: 'Decke streichen', einheit: 'm²', menge: 0 }] },
]

describe('Angebot aus den Raumzeilen', () => {
  it('gliedert nach Räumen und lässt Zeilen ohne Menge weg', () => {
    const p = zeilenPositionen(raeume, katalog, { jeRaum: true, standardUst: 19 })
    expect(p.map((x) => `${x.art}:${x.kurztext}`)).toEqual([
      'titel:Wohnzimmer',
      'position:Wände streichen',
      'position:Decke streichen',
      'position:Stuckleiste ausbessern',
      'titel:Raum 2',
      'position:Wände streichen',
      'position:Türblatt lackieren',
      'position:Tapete entfernen',
      'position:stuckleiste ausbessern',
    ])
  })

  it('nimmt Text, Einheit und Preis aus dem Katalog, solange es die Leistung dort gibt', () => {
    const [, wand] = zeilenPositionen(raeume, katalog, { jeRaum: true, standardUst: 19 })
    expect(wand).toEqual({
      art: 'position',
      kurztext: 'Wände streichen',
      langtext: 'Zweimal deckend, Dispersion weiß',
      menge: 41.36,
      einheit: 'm²',
      einzelpreis_cents: 890,
      ust_satz: 19,
      leistungsart: 'lohn',
      katalog_id: 'w',
    })
  })

  it('setzt freie Zeilen und verschwundene Leistungen ohne Preis ins Angebot', () => {
    const p = zeilenPositionen(raeume, katalog, { jeRaum: true, standardUst: 19 })
    const frei = p.find((x) => x.kurztext === 'Stuckleiste ausbessern')
    expect(frei).toEqual({ art: 'position', kurztext: 'Stuckleiste ausbessern', menge: 4, einheit: 'lfm', einzelpreis_cents: 0, ust_satz: 19, leistungsart: 'lohn' })
    const weg = p.find((x) => x.kurztext === 'Tapete entfernen')
    expect(weg?.einzelpreis_cents).toBe(0)
    expect(weg?.katalog_id).toBeUndefined()
  })

  it('fasst ohne Gliederung jede Leistung über alle Räume zusammen', () => {
    const p = zeilenPositionen(raeume, katalog, { jeRaum: false, standardUst: 19 })
    expect(p.every((x) => x.art === 'position')).toBe(true)
    expect(p.map((x) => [x.kurztext, x.menge, x.einheit])).toEqual([
      ['Wände streichen', 61.565, 'm²'],
      ['Decke streichen', 21.32, 'm²'],
      ['Stuckleiste ausbessern', 5.5, 'lfm'],
      ['Türblatt lackieren', 2, 'Stk'],
      ['Tapete entfernen', 12.5, 'm²'],
    ])
  })

  it('weist ohne Umsatzsteuer auch Katalogleistungen ohne aus', () => {
    const mit = zeilenPositionen(raeume, katalog, { jeRaum: false, standardUst: 19 })
    expect(mit.find((x) => x.katalog_id === 't')?.ust_satz).toBe(7)
    const ohne = zeilenPositionen(raeume, katalog, { jeRaum: false, standardUst: 0 })
    expect(ohne.every((x) => x.ust_satz === 0)).toBe(true)
  })

  it('liefert nichts, wenn keine Zeile eine Menge hat', () => {
    expect(zeilenPositionen([raeume[2]], katalog, { jeRaum: true, standardUst: 19 })).toEqual([])
    expect(zeilenPositionen([raeume[2]], katalog, { jeRaum: false, standardUst: 19 })).toEqual([])
    expect(zeilenPositionen([], katalog, { jeRaum: false, standardUst: 19 })).toEqual([])
  })

  it('summiert die Leistungen für die Übersicht', () => {
    expect(zeilenSummen(raeume)).toEqual([
      { kurztext: 'Wände streichen (alt)', einheit: 'qm', menge: 61.565, raeume: 2 },
      { kurztext: 'Decke streichen', einheit: 'm²', menge: 21.32, raeume: 3 },
      { kurztext: 'Stuckleiste ausbessern', einheit: 'lfm', menge: 5.5, raeume: 2 },
      { kurztext: 'Türblatt lackieren', einheit: 'Stk', menge: 2, raeume: 1 },
      { kurztext: 'Tapete entfernen', einheit: 'm²', menge: 12.5, raeume: 1 },
    ])
  })
})
