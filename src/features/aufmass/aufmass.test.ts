import { describe, expect, it } from 'vitest'
import { aufmassSummen, flaeche, raumRechnen, type RaumMasse } from './rechnen'
import { blitzPositionen, quelleVorschlagen, type BlitzAuswahl, type KatalogLeistung } from './blitz'

const wohnzimmer: RaumMasse = {
  laenge_m: 5.2,
  breite_m: 4.1,
  hoehe_m: 2.5,
  zusatz_wand_m2: 0,
  zusatz_decke_m2: 0,
  abzuege: [
    { art: 'tuer', breite_m: 0.885, hoehe_m: 2.01, anzahl: 1 },
    { art: 'fenster', breite_m: 2.4, hoehe_m: 1.4, anzahl: 1 },
    { art: 'fenster', breite_m: 1.2, hoehe_m: 1.4, anzahl: 2 },
  ],
}

const flur: RaumMasse = {
  laenge_m: 3.6,
  breite_m: 1.4,
  hoehe_m: 2.5,
  zusatz_wand_m2: 1.2,
  zusatz_decke_m2: -0.5,
  abzuege: [{ art: 'tuer', breite_m: 0.885, hoehe_m: 2.01, anzahl: 4 }],
}

describe('Aufmaß rechnen', () => {
  it('rechnet Wand, Decke, Boden und Umfang eines Raums', () => {
    const r = raumRechnen(wohnzimmer)
    // Umfang 18,6 m × 2,5 m = 46,5 m²
    expect(r.wand_brutto).toBe(46.5)
    // Tür 1,78 + Fenster 3,36 + 2 × 1,68 = 8,50 (gerundet)
    expect(r.abzug).toBe(8.5)
    expect(r.wand).toBe(38)
    expect(r.decke).toBe(21.32)
    expect(r.boden).toBe(21.32)
    // 18,6 m abzüglich einer Türbreite
    expect(r.umfang).toBe(17.72)
    expect(r.tueren).toBe(1)
    expect(r.fenster).toBe(3)
  })

  it('übermisst nach VOB Öffnungen bis 2,5 m² und zieht größere ab', () => {
    const r = raumRechnen(wohnzimmer, true)
    // Nur das große Fenster (3,36 m²) wird abgezogen, Tür und kleine Fenster bleiben drin.
    expect(r.abzug).toBe(3.36)
    expect(r.wand).toBe(43.14)
    // Die Zählung der Türen und Fenster ändert sich dadurch nicht.
    expect(r.tueren).toBe(1)
    expect(r.fenster).toBe(3)
  })

  it('behandelt genau 2,5 m² als übermessen', () => {
    const raum: RaumMasse = { ...wohnzimmer, abzuege: [{ art: 'sonstiges', breite_m: 1.25, hoehe_m: 2, anzahl: 1 }] }
    expect(raumRechnen(raum, true).abzug).toBe(0)
    expect(raumRechnen(raum, false).abzug).toBe(2.5)
  })

  it('nimmt Zuschläge mit, auch negative', () => {
    const r = raumRechnen(flur)
    expect(r.wand_brutto).toBe(26.2)
    expect(r.decke).toBe(4.54)
    expect(r.boden).toBe(5.04)
  })

  it('wird nie negativ, wenn die Abzüge größer sind als die Wand', () => {
    const r = raumRechnen({ ...flur, hoehe_m: 0.5, zusatz_wand_m2: 0 })
    expect(r.wand).toBe(0)
    expect(raumRechnen({ ...flur, zusatz_decke_m2: -99 }).decke).toBe(0)
  })

  it('summiert die gerundeten Raumwerte', () => {
    const s = aufmassSummen([raumRechnen(wohnzimmer), raumRechnen(flur)])
    expect(s.raeume).toBe(2)
    expect(s.wand).toBe(57.08)
    expect(s.decke).toBe(25.86)
    expect(s.tueren).toBe(5)
    expect(s.fenster).toBe(3)
    expect(flaeche(s.wand)).toBe('57,08')
  })

  it('kommt mit einem leeren Raum zurecht', () => {
    const leer = raumRechnen({ laenge_m: 0, breite_m: 0, hoehe_m: 2.5, zusatz_wand_m2: 0, zusatz_decke_m2: 0, abzuege: [] })
    expect(leer).toMatchObject({ wand: 0, decke: 0, boden: 0, umfang: 0 })
    expect(aufmassSummen([])).toMatchObject({ wand: 0, raeume: 0 })
  })
})

const leistung = (id: string, kurztext: string, einheit: string, preis_cents: number, extra: Partial<KatalogLeistung> = {}): KatalogLeistung => ({
  id,
  kurztext,
  langtext: null,
  einheit,
  preis_cents,
  ust_satz: 19,
  leistungsart: 'lohn',
  ...extra,
})

describe('Blitzangebot', () => {
  const wand = leistung('k1', 'Wände streichen, zweifach', 'm²', 1250)
  const decke = leistung('k2', 'Decke streichen, zweifach', 'm²', 1400)
  const sockel = leistung('k3', 'Sockelleisten lackieren', 'lfm', 650)
  const tueren = leistung('k4', 'Türen lackieren, beidseitig', 'Stk', 14500)
  const anfahrt = leistung('k5', 'Baustelleneinrichtung', 'psch', 9500)
  const raeume = [
    { bezeichnung: 'Wohnzimmer', ergebnis: raumRechnen(wohnzimmer) },
    { bezeichnung: '', ergebnis: raumRechnen(flur) },
  ]
  const summen = aufmassSummen(raeume.map((r) => r.ergebnis))
  const auswahl: BlitzAuswahl[] = [wand, decke, sockel, tueren, anfahrt].map((l) => ({ leistung: l, quelle: quelleVorschlagen(l) }))

  it('schlägt die Mengenquelle aus Einheit und Bezeichnung vor', () => {
    expect(auswahl.map((a) => a.quelle)).toEqual(['wand', 'decke', 'umfang', 'tueren', 'fest'])
    expect(quelleVorschlagen({ kurztext: 'Teppichboden verlegen', einheit: 'm²' })).toBe('boden')
    expect(quelleVorschlagen({ kurztext: 'Wandfliesen streichen', einheit: 'm²' })).toBe('wand')
    expect(quelleVorschlagen({ kurztext: 'Fensterbank lackieren', einheit: 'Stk' })).toBe('fenster')
    expect(quelleVorschlagen({ kurztext: 'Regiestunde', einheit: 'Std' })).toBe('fest')
  })

  it('baut ohne Gliederung eine Position je Leistung über alle Räume', () => {
    const p = blitzPositionen(raeume, summen, auswahl, { jeRaum: false, standardUst: 19 })
    expect(p.map((x) => [x.kurztext, x.menge, x.einheit])).toEqual([
      ['Wände streichen, zweifach', 57.08, 'm²'],
      ['Decke streichen, zweifach', 25.86, 'm²'],
      ['Sockelleisten lackieren', 24.18, 'lfm'],
      ['Türen lackieren, beidseitig', 5, 'Stk'],
      ['Baustelleneinrichtung', 1, 'psch'],
    ])
    expect(p[0]).toMatchObject({ einzelpreis_cents: 1250, ust_satz: 19, katalog_id: 'k1', leistungsart: 'lohn' })
  })

  it('gliedert auf Wunsch nach Räumen und stellt Allgemeines ans Ende', () => {
    const p = blitzPositionen(raeume, summen, auswahl, { jeRaum: true, standardUst: 19 })
    expect(p.map((x) => (x.art === 'titel' ? `# ${x.kurztext}` : `${x.kurztext}: ${x.menge}`))).toEqual([
      '# Wohnzimmer',
      'Wände streichen, zweifach: 38',
      'Decke streichen, zweifach: 21.32',
      'Sockelleisten lackieren: 17.72',
      'Türen lackieren, beidseitig: 1',
      '# Raum 2',
      'Wände streichen, zweifach: 19.08',
      'Decke streichen, zweifach: 4.54',
      'Sockelleisten lackieren: 6.46',
      'Türen lackieren, beidseitig: 4',
      '# Allgemein',
      'Baustelleneinrichtung: 1',
    ])
  })

  it('lässt Leistungen ohne Menge weg und setzt 0 % für Betriebe ohne Umsatzsteuer', () => {
    const ohneFenster = [{ leistung: leistung('k9', 'Fenster lackieren', 'Stk', 9000), quelle: 'fenster' as const }]
    const nurFlur = [{ bezeichnung: 'Flur', ergebnis: raumRechnen(flur) }]
    expect(blitzPositionen(nurFlur, aufmassSummen(nurFlur.map((r) => r.ergebnis)), ohneFenster, { jeRaum: false, standardUst: 19 })).toEqual([])
    const klein = blitzPositionen(raeume, summen, auswahl, { jeRaum: false, standardUst: 0 })
    expect(klein.every((x) => x.ust_satz === 0)).toBe(true)
  })

  it('übernimmt die feste Menge', () => {
    const p = blitzPositionen(raeume, summen, [{ leistung: anfahrt, quelle: 'fest', menge: 2 }], { jeRaum: false, standardUst: 19 })
    expect(p[0].menge).toBe(2)
  })
})
