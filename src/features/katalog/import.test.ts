import { describe, expect, it } from 'vitest'
import { aenderung, bestandAbgleichen, eintragAusZeile, leistungsartLesen, neuerEintrag, spaltenErraten, type BestandsEintrag, type KatalogWerte } from './import'

describe('spaltenErraten', () => {
  it('erkennt gängige Kopfzeilen', () => {
    const kopf = ['Art.-Nr.', 'Bezeichnung', 'Beschreibung', 'ME', 'VK', 'EK', 'MwSt', 'Gruppe', 'Art', 'Minuten', 'Aufschlag']
    expect(spaltenErraten(kopf)).toEqual(['nummer', 'kurztext', 'langtext', 'einheit', 'preis', 'ek', 'ust_satz', 'kategorie', 'leistungsart', 'minuten', 'aufschlag_prozent'])
  })

  it('erkennt weitere Varianten', () => {
    expect(spaltenErraten(['Artikelnummer', 'Leistung', 'Verkaufspreis', 'Einkaufspreis', 'Einheit', 'USt', 'Kategorie'])).toEqual([
      'nummer', 'kurztext', 'preis', 'ek', 'einheit', 'ust_satz', 'kategorie',
    ])
    expect(spaltenErraten(['Artikel', 'Preis', 'Kurztext'])).toEqual(['kurztext', 'preis', null])
  })

  it('verwechselt Einkaufs- und Verkaufspreis nicht', () => {
    expect(spaltenErraten(['EK-Preis netto', 'Verkaufspreis netto'])).toEqual(['ek', 'preis'])
  })
})

describe('leistungsartLesen', () => {
  it('bildet Texte auf die Werte ab', () => {
    expect(leistungsartLesen('Lohn')).toBe('lohn')
    expect(leistungsartLesen(' MATERIAL ')).toBe('material')
    expect(leistungsartLesen('Fremdleistung')).toBe('fremd')
    expect(leistungsartLesen('Gerät')).toBe('geraet')
    expect(leistungsartLesen('Sonstiges')).toBe('sonstiges')
    expect(leistungsartLesen('Arbeit')).toBe('lohn')
  })
  it('gibt bei Unbekanntem null', () => {
    expect(leistungsartLesen('Zauberei')).toBeNull()
  })
})

const z = ['nummer', 'kurztext', 'einheit', 'preis', 'ek', 'ust_satz', 'leistungsart'] as const

describe('eintragAusZeile', () => {
  it('liest Euro in Cent und übernimmt die Felder', () => {
    const r = eintragAusZeile(['M-1', 'Farbe weiß', 'l', '12,50', '1.234,5', '19 %', 'Material'], [...z])
    expect(r).toMatchObject({ ok: true, hinweise: [], eintrag: { nummer: 'M-1', kurztext: 'Farbe weiß', einheit: 'l', preis_cents: 1250, ek_cents: 123450, ust_satz: 19, leistungsart: 'material' } })
  })

  it('rundet Cent sauber', () => {
    expect(eintragAusZeile(['x', '1,005'], ['kurztext', 'preis'])).toMatchObject({ eintrag: { preis_cents: 101 } })
    expect(eintragAusZeile(['x', '0,29'], ['kurztext', 'preis'])).toMatchObject({ eintrag: { preis_cents: 29 } })
  })

  it('lässt nicht zugeordnete und leere Felder null', () => {
    const r = eintragAusZeile(['Anstrich', ''], ['kurztext', 'preis'])
    expect(r).toMatchObject({ ok: true, eintrag: { nummer: null, einheit: null, preis_cents: null, ust_satz: null, leistungsart: null } })
  })

  it('braucht eine Bezeichnung', () => {
    expect(eintragAusZeile(['', '5'], ['kurztext', 'preis'])).toEqual({ ok: false, grund: 'Keine Bezeichnung' })
  })

  it('lehnt negative Preise ab', () => {
    expect(eintragAusZeile(['x', '-5'], ['kurztext', 'preis'])).toMatchObject({ ok: false })
    expect(eintragAusZeile(['x', '-5'], ['kurztext', 'ek'])).toMatchObject({ ok: false })
  })

  it('lehnt unlesbare Zahlen ab', () => {
    expect(eintragAusZeile(['x', 'auf Anfrage'], ['kurztext', 'preis'])).toMatchObject({ ok: false, grund: expect.stringContaining('auf Anfrage') })
  })

  it('lehnt USt-Sätze außerhalb von 0 bis 100 ab, und solche, die die Datenbank nicht kennt', () => {
    expect(eintragAusZeile(['x', '-1'], ['kurztext', 'ust_satz'])).toMatchObject({ ok: false })
    expect(eintragAusZeile(['x', '101'], ['kurztext', 'ust_satz'])).toMatchObject({ ok: false })
    expect(eintragAusZeile(['x', '16'], ['kurztext', 'ust_satz'])).toMatchObject({ ok: false, grund: expect.stringContaining('0, 7 und 19') })
    expect(eintragAusZeile(['x', '7'], ['kurztext', 'ust_satz'])).toMatchObject({ ok: true, eintrag: { ust_satz: 7 } })
    expect(eintragAusZeile(['x', '0'], ['kurztext', 'ust_satz'])).toMatchObject({ ok: true, eintrag: { ust_satz: 0 } })
  })

  it('meldet eine unbekannte Art, ohne die Zeile zu verwerfen', () => {
    const r = eintragAusZeile(['x', 'Zauberei'], ['kurztext', 'leistungsart'])
    expect(r).toMatchObject({ ok: true, eintrag: { leistungsart: null } })
    expect(r.ok && r.hinweise).toHaveLength(1)
  })

  it('prüft Aufschlag und Minuten', () => {
    expect(eintragAusZeile(['x', '1001'], ['kurztext', 'aufschlag_prozent'])).toMatchObject({ ok: false })
    expect(eintragAusZeile(['x', '-2'], ['kurztext', 'minuten'])).toMatchObject({ ok: false })
    expect(eintragAusZeile(['x', '12,5', '30'], ['kurztext', 'aufschlag_prozent', 'minuten'])).toMatchObject({ ok: true, eintrag: { aufschlag_prozent: 12.5, minuten: 30 } })
  })
})

describe('neuerEintrag und aenderung', () => {
  const leer: KatalogWerte = { nummer: null, kurztext: 'Wand', langtext: null, einheit: null, preis_cents: null, ek_cents: null, ust_satz: null, kategorie: null, leistungsart: null, minuten: null, aufschlag_prozent: null }

  it('setzt beim Anlegen die Standards', () => {
    expect(neuerEintrag(leer, 19)).toMatchObject({ kurztext: 'Wand', einheit: 'Stk', leistungsart: 'lohn', preis_cents: 0, ust_satz: 19 })
    expect(neuerEintrag(leer, 0).ust_satz).toBe(0)
    expect(neuerEintrag({ ...leer, ust_satz: 7, einheit: 'm²' }, 0)).toMatchObject({ ust_satz: 7, einheit: 'm²' })
  })

  it('ändert beim Aktualisieren nur gefüllte Felder und nie die Bezeichnung', () => {
    expect(aenderung(leer)).toEqual({})
    expect(aenderung({ ...leer, preis_cents: 0, ek_cents: 500, kategorie: 'Anstrich' })).toEqual({ preis_cents: 0, ek_cents: 500, kategorie: 'Anstrich' })
  })
})

describe('bestandAbgleichen', () => {
  const bestand: BestandsEintrag[] = [
    { id: 'a', nummer: 'M-100', kurztext: 'Dispersionsfarbe weiß', einheit: 'l' },
    { id: 'b', nummer: null, kurztext: 'Wände  streichen', einheit: 'm²' },
  ]
  const e = (nummer: string | null, kurztext: string, einheit: string | null) => ({ nummer, kurztext, einheit })

  it('gleicht über die Artikelnummer ab', () => {
    const [r] = bestandAbgleichen([e('m-100', 'ganz anderer Text', 'Stk')], bestand)
    expect(r).toMatchObject({ status: 'vorhanden', id: 'a' })
  })

  it('gleicht sonst über Bezeichnung und Einheit ab, normalisiert', () => {
    const r = bestandAbgleichen([e(null, 'wände streichen', 'M²'), e(null, 'Wände streichen', 'Std')], bestand)
    expect(r.map((x) => [x.status, x.id])).toEqual([['vorhanden', 'b'], ['neu', null]])
  })

  it('vergleicht nur die Bezeichnung, wenn die Datei keine Einheit hat', () => {
    expect(bestandAbgleichen([e(null, 'Wände streichen', null)], bestand)[0]).toMatchObject({ status: 'vorhanden', id: 'b' })
  })

  it('findet nichts Falsches', () => {
    expect(bestandAbgleichen([e('M-999', 'Neu', 'Stk')], bestand)[0].status).toBe('neu')
  })

  it('markiert Doppelte in der Datei: die zweite Zeile ist doppelt', () => {
    const r = bestandAbgleichen([e('N-1', 'Eins', 'Stk'), e('N-1', 'Zwei', 'Stk'), e(null, 'eins', 'stk'), e(null, 'Eins', 'm')], [])
    expect(r.map((x) => x.status)).toEqual(['neu', 'doppelt_in_datei', 'doppelt_in_datei', 'neu'])
  })

  it('ignoriert nicht lesbare Zeilen', () => {
    expect(bestandAbgleichen([null, e(null, 'Neu', 'Stk')], bestand).map((x) => x.status)).toEqual(['neu', 'neu'])
  })
})
