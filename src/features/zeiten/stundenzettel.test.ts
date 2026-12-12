import { describe, expect, it } from 'vitest'
import { datumAusParameter, stundenzettel, type StundenzettelEintrag } from './stundenzettel'

// Ortszeit-Daten, damit die Tests in jeder Zeitzone dasselbe prüfen.
const lokal = (tag: number, stunde: number, minute = 0) => new Date(2026, 11, tag, stunde, minute).toISOString()

const eintrag = (id: string, werte: Partial<StundenzettelEintrag> & Pick<StundenzettelEintrag, 'beginn' | 'ende'>): StundenzettelEintrag => ({
  id,
  pause_minuten: 0,
  minuten: werte.ende ? Math.round((new Date(werte.ende).getTime() - new Date(werte.beginn).getTime()) / 60000) - (werte.pause_minuten ?? 0) : null,
  taetigkeit: null,
  status: 'offen',
  auftraege: null,
  ...werte,
})

describe('Stundenzettel', () => {
  const treppenhaus = { nummer: 'AU-2026-0001', titel: 'Treppenhaus' }
  // Bewusst durcheinander: Die Liste der Zeiterfassung kommt absteigend.
  const eintraege = [
    eintrag('c', { beginn: lokal(2, 7), ende: lokal(2, 15, 30), pause_minuten: 45, status: 'eingereicht', auftraege: treppenhaus, taetigkeit: ' Decken gestrichen ' }),
    eintrag('b', { beginn: lokal(1, 13), ende: lokal(1, 16), status: 'freigegeben', auftraege: { nummer: null, titel: 'Keller' } }),
    eintrag('uhr', { beginn: lokal(3, 7), ende: null }),
    eintrag('a', { beginn: lokal(1, 7), ende: lokal(1, 12), pause_minuten: 30, status: 'freigegeben', auftraege: treppenhaus }),
  ]
  const zettel = stundenzettel(eintraege)

  it('sortiert nach Beginn und lässt laufende Uhren weg', () => {
    expect(zettel.zeilen.map((z) => z.id)).toEqual(['a', 'b', 'c'])
    expect(zettel.laufend).toBe(1)
  })

  it('schreibt je Zeile Tag, Pause, Minuten, Auftrag und Tätigkeit', () => {
    expect(zettel.zeilen[0]).toMatchObject({ tag: '2026-12-01', pause_minuten: 30, minuten: 270, auftrag: 'AU-2026-0001 · Treppenhaus', taetigkeit: '', status: 'freigegeben' })
    expect(zettel.zeilen[1]).toMatchObject({ tag: '2026-12-01', minuten: 180, auftrag: 'Keller' })
    expect(zettel.zeilen[2]).toMatchObject({ tag: '2026-12-02', pause_minuten: 45, minuten: 465, taetigkeit: 'Decken gestrichen', status: 'eingereicht' })
  })

  it('nennt das Datum nur in der ersten Zeile eines Tages', () => {
    expect(zettel.zeilen.map((z) => z.ersteDesTages)).toEqual([true, false, true])
  })

  it('zieht die Tagessumme nur bei mehreren Einträgen am Tag', () => {
    expect(zettel.zeilen.map((z) => z.tagMinuten)).toEqual([null, 450, null])
  })

  it('summiert gesamt und freigegeben', () => {
    expect(zettel.minuten).toBe(270 + 180 + 465)
    expect(zettel.freigegebenMinuten).toBe(450)
    expect(zettel.tage).toBe(2)
  })

  it('bleibt ohne Einträge leer', () => {
    expect(stundenzettel([])).toEqual({ zeilen: [], minuten: 0, freigegebenMinuten: 0, tage: 0, laufend: 0 })
  })

  it('nimmt als Suchparameter nur ein echtes Datum', () => {
    expect(datumAusParameter('2026-12-01')).toBe('2026-12-01')
    expect(datumAusParameter('2026-13-41')).toBeUndefined()
    expect(datumAusParameter('01.12.2026')).toBeUndefined()
    expect(datumAusParameter(20261201)).toBeUndefined()
  })
})
