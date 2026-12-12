import { describe, expect, it } from 'vitest'
import { LEERER_INHALT, inhaltLesen, minutenJePerson } from './inhalt'

describe('Inhalt des Tagesberichts', () => {
  const roh = {
    zeiten: [
      { name: 'Lena Vogel', beginn: '2026-12-03T07:00:00+01:00', ende: '2026-12-03T12:00:00+01:00', pause_minuten: 0, minuten: 300, taetigkeit: 'Abkleben' },
      { name: 'Mo Yilmaz', beginn: '2026-12-03T07:00:00+01:00', ende: '2026-12-03T15:00:00+01:00', pause_minuten: 30, minuten: 450, taetigkeit: null },
      { name: 'Lena Vogel', beginn: '2026-12-03T13:00:00+01:00', ende: '2026-12-03T15:00:00+01:00', pause_minuten: 0, minuten: 120, taetigkeit: '' },
    ],
    material: [{ bezeichnung: 'Spachtelmasse', menge: 2, einheit: 'Sack' }],
    minuten: 870,
  }

  it('liest Zeiten, Material und Summe', () => {
    const inhalt = inhaltLesen(roh)
    expect(inhalt.zeiten).toHaveLength(3)
    expect(inhalt.zeiten[0]).toEqual({ name: 'Lena Vogel', beginn: roh.zeiten[0].beginn, ende: roh.zeiten[0].ende, pause_minuten: 0, minuten: 300, taetigkeit: 'Abkleben' })
    expect(inhalt.zeiten[2].taetigkeit).toBeNull()
    expect(inhalt.material).toEqual([{ bezeichnung: 'Spachtelmasse', menge: 2, einheit: 'Sack' }])
    expect(inhalt.minuten).toBe(870)
  })

  it('wirft weg, was nicht passt', () => {
    const inhalt = inhaltLesen({
      zeiten: [null, 'x', { name: 'Ohne Ende', beginn: '2026-12-03T07:00:00+01:00' }, { beginn: '2026-12-03T07:00:00+01:00', ende: '2026-12-03T08:00:00+01:00', minuten: '60' }],
      material: [{ menge: 3 }, { bezeichnung: 'Kreppband', menge: 'viel' }],
    })
    expect(inhalt.zeiten).toEqual([{ name: 'Ohne Namen', beginn: '2026-12-03T07:00:00+01:00', ende: '2026-12-03T08:00:00+01:00', pause_minuten: 0, minuten: 0, taetigkeit: null }])
    expect(inhalt.material).toEqual([{ bezeichnung: 'Kreppband', menge: 0, einheit: '' }])
    expect(inhalt.minuten).toBe(0)
  })

  it('bleibt leer, wenn nichts festgehalten ist', () => {
    expect(inhaltLesen(null)).toEqual(LEERER_INHALT)
    expect(inhaltLesen([])).toEqual(LEERER_INHALT)
    expect(inhaltLesen('kaputt')).toEqual(LEERER_INHALT)
  })

  it('rechnet die Summe aus den Zeilen, wenn sie fehlt', () => {
    expect(inhaltLesen({ zeiten: roh.zeiten }).minuten).toBe(870)
  })

  it('summiert die Stunden je Person', () => {
    expect(minutenJePerson(inhaltLesen(roh).zeiten)).toEqual([
      { name: 'Lena Vogel', minuten: 420 },
      { name: 'Mo Yilmaz', minuten: 450 },
    ])
  })
})
