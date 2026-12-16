import { describe, expect, it } from 'vitest'
import type { ProtokollAenderung } from './abfragen'
import { ENTWURF_MAX_ZEICHEN, aufteilen, entwurfLage, entwurfLesen, entwurfText, jsonGleich, nochOffen, ohneAbschluss, unterschriftGueltig, zusammensetzen, type ProtokollEntwurf, type ServerStand } from './entwurf'

const ID = '7b0d2f0e-6f0a-4a3c-9d0e-2b1f4c5d6e7f'
const BILD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='
const BASIS = '2026-12-16T09:00:00.123456+00:00'

function entwurf(teil: Partial<ProtokollEntwurf> = {}): ProtokollEntwurf {
  return {
    protokoll_id: ID,
    titel: 'Dichtheitsprüfung Bad OG',
    basis: BASIS,
    gemerkt_am: '2026-12-16T09:05:00.000Z',
    aenderung: { werte: { anlagenteil: 'Bad OG', dicht: true } },
    unterschriften: {},
    zustand: 'wartet',
    haengt: false,
    ...teil,
  }
}

const zeile = (teil: Partial<ServerStand> = {}): ServerStand => ({
  status: 'entwurf',
  aktualisiert_am: BASIS,
  werte: {},
  maengel: [],
  monteur_name: null,
  monteur_unterschrift: null,
  kunde_name: null,
  kunde_unterschrift: null,
  ...teil,
})

describe('Entwurf vom Gerät lesen', () => {
  it('liest einen Entwurf, wie ihn die Ausfüllseite ablegt', () => {
    const e = entwurf({ aenderung: { werte: { dicht: true }, maengel: [{ id: 'm1', beschreibung: 'Silikonfuge offen' }], monteur_name: 'Mo Aydin', kunde_name: null, status: 'abgeschlossen' }, unterschriften: { monteur: 'bild', kunde: 'leer' } })
    expect(entwurfLesen(JSON.stringify(e), ID)).toEqual(e)
  })

  it('kennt nichts, wenn nichts oder Unlesbares gespeichert ist', () => {
    expect(entwurfLesen(null, ID)).toBeNull()
    expect(entwurfLesen('', ID)).toBeNull()
    expect(entwurfLesen('{kaputt', ID)).toBeNull()
    expect(entwurfLesen('[]', ID)).toBeNull()
    expect(entwurfLesen('"text"', ID)).toBeNull()
  })

  it('verwirft einen Entwurf, der zu einem anderen Protokoll gehört', () => {
    expect(entwurfLesen(JSON.stringify(entwurf()), '11111111-2222-4333-8444-555555555555')).toBeNull()
    expect(entwurfLesen(JSON.stringify(entwurf({ protokoll_id: 'x' })), 'x')).toBeNull()
  })

  it('verwirft Spalten, die ein Entwurf nicht setzen darf', () => {
    for (const fremd of [{ portal_sichtbar: true }, { betrieb_id: ID }, { auftrag_id: ID }, { titel: 'Neu' }, { felder: [] }, { monteur_unterschrift: BILD }, { abgeschlossen_am: BASIS }]) {
      const roh = JSON.stringify({ ...entwurf(), aenderung: { werte: {}, ...fremd } })
      expect(entwurfLesen(roh, ID), JSON.stringify(fremd)).toBeNull()
    }
  })

  it('lässt nur den Abschluss als Statuswechsel zu, nie das Wiederöffnen', () => {
    expect(entwurfLesen(JSON.stringify({ ...entwurf(), aenderung: { status: 'abgeschlossen' } }), ID)?.aenderung.status).toBe('abgeschlossen')
    expect(entwurfLesen(JSON.stringify({ ...entwurf(), aenderung: { status: 'entwurf' } }), ID)).toBeNull()
  })

  it('verwirft falsche Formen statt sie auszuführen', () => {
    const kaputt = [
      { aenderung: { werte: [] } },
      { aenderung: { werte: 'x' } },
      { aenderung: { maengel: {} } },
      { aenderung: { monteur_name: 5 } },
      { aenderung: { kunde_name: 'x'.repeat(201) } },
      { unterschriften: { monteur: 'data:image/png;base64,AAAA' } },
      { unterschriften: { buero: 'bild' } },
      { zustand: 'gesendet' },
      { basis: '' },
      { basis: 5 },
      { grund: 5 },
      { titel: null },
    ]
    for (const teil of kaputt) expect(entwurfLesen(JSON.stringify({ ...entwurf(), ...teil }), ID), JSON.stringify(teil)).toBeNull()
  })

  it('kennt alle vier Zustände', () => {
    for (const zustand of ['wartet', 'geaendert', 'abgelehnt', 'verwaist'] as const) expect(entwurfLesen(JSON.stringify(entwurf({ zustand })), ID)?.zustand).toBe(zustand)
  })

  it('kennt einen Entwurf ohne Inhalt nicht', () => {
    expect(entwurfLesen(JSON.stringify(entwurf({ aenderung: {}, unterschriften: {} })), ID)).toBeNull()
    expect(entwurfLesen(JSON.stringify(entwurf({ aenderung: {}, unterschriften: { kunde: 'bild' } })), ID)).not.toBeNull()
  })

  it('nimmt nichts an, was größer ist als ein ausgefülltes Protokoll', () => {
    const riesig = JSON.stringify(entwurf({ aenderung: { werte: { notiz: 'x'.repeat(ENTWURF_MAX_ZEICHEN) } } }))
    expect(entwurfLesen(riesig, ID)).toBeNull()
  })

  it('behält Grund und „hängt“ und setzt Fehlendes auf nein', () => {
    const roh = JSON.parse(JSON.stringify(entwurf({ zustand: 'geaendert', grund: 'Das Protokoll wurde inzwischen geändert.', haengt: true }))) as Record<string, unknown>
    expect(entwurfLesen(JSON.stringify(roh), ID)).toMatchObject({ zustand: 'geaendert', grund: 'Das Protokoll wurde inzwischen geändert.', haengt: true })
    delete roh.haengt
    delete roh.grund
    const ohne = entwurfLesen(JSON.stringify(roh), ID)
    expect(ohne?.haengt).toBe(false)
    expect(ohne && 'grund' in ohne).toBe(false)
  })
})

describe('Unterschriften', () => {
  it('nimmt nur ein gezeichnetes PNG in der Größe, die die Spalte fasst', () => {
    expect(unterschriftGueltig(BILD)).toBe(true)
    expect(unterschriftGueltig('https://example.org/bild.png')).toBe(false)
    expect(unterschriftGueltig('data:image/svg+xml;base64,AAAA')).toBe(false)
    expect(unterschriftGueltig(`data:image/png;base64,${'A'.repeat(400_000)}`)).toBe(false)
    expect(unterschriftGueltig(null)).toBe(false)
  })

  it('teilt eine Änderung in einfachen Teil und Bilder', () => {
    const a: ProtokollAenderung = { werte: { dicht: true }, maengel: [], monteur_name: 'Mo Aydin', monteur_unterschrift: BILD, kunde_name: null, kunde_unterschrift: null, status: 'abgeschlossen' }
    expect(aufteilen(a)).toEqual({
      aenderung: { werte: { dicht: true }, maengel: [], monteur_name: 'Mo Aydin', kunde_name: null, status: 'abgeschlossen' },
      bilder: { monteur: BILD, kunde: null },
    })
  })

  it('lässt beim Teilen heraus, was nur mit Netz geht', () => {
    const { aenderung, bilder } = aufteilen({ titel: 'Neuer Titel', durchgefuehrt_am: '2026-12-16', status: 'entwurf', kunde_unterschrift: 'https://example.org/x.png' })
    expect(aenderung).toEqual({})
    expect(bilder).toEqual({})
  })

  it('setzt aus Entwurf und Bildern wieder die Änderung zusammen', () => {
    const e = entwurf({ aenderung: { monteur_name: 'Mo Aydin' }, unterschriften: { monteur: 'bild', kunde: 'leer' } })
    expect(zusammensetzen(e, { monteur: BILD })).toEqual({ aenderung: { monteur_name: 'Mo Aydin', monteur_unterschrift: BILD, kunde_unterschrift: null }, fehlend: [] })
  })

  it('meldet eine Unterschrift, deren Bild auf dem Gerät fehlt oder keins ist, und lässt sie weg', () => {
    const e = entwurf({ aenderung: { kunde_name: 'Frau Berger' }, unterschriften: { monteur: 'bild', kunde: 'bild' } })
    expect(zusammensetzen(e, { monteur: null, kunde: 'kein bild' })).toEqual({ aenderung: { kunde_name: 'Frau Berger' }, fehlend: ['monteur', 'kunde'] })
  })

  it('kommt nach Teilen und Zusammensetzen wieder bei derselben Änderung an', () => {
    const a: ProtokollAenderung = { werte: { pruefdruck: 11 }, maengel: [{ id: 'm1' }], monteur_name: 'Mo', monteur_unterschrift: BILD, kunde_unterschrift: null }
    const { aenderung, bilder } = aufteilen(a)
    const e = entwurf({ aenderung, unterschriften: { monteur: 'bild', kunde: 'leer' } })
    expect(zusammensetzen(e, bilder).aenderung).toEqual(a)
  })
})

describe('Vergleich mit dem Stand auf dem Server', () => {
  it('vergleicht JSON ohne Rücksicht auf die Reihenfolge der Schlüssel', () => {
    expect(jsonGleich({ a: 1, b: { c: [1, 2, { d: null }] } }, { b: { c: [1, 2, { d: null }] }, a: 1 })).toBe(true)
    expect(jsonGleich({ a: 1, b: undefined }, { a: 1 })).toBe(true)
    expect(jsonGleich([1, 2], [2, 1])).toBe(false)
    expect(jsonGleich({ a: 1 }, { a: '1' })).toBe(false)
    expect(jsonGleich({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(jsonGleich(null, {})).toBe(false)
    expect(jsonGleich([], {})).toBe(false)
    expect(jsonGleich('x', 'x')).toBe(true)
  })

  it('findet einen Schlüssel der Kette nicht im Server-Stand', () => {
    // „constructor“ und „toString“ gibt es an jedem Objekt. Als Feldschlüssel dürfen sie nicht als vorhanden gelten.
    expect(jsonGleich({ constructor: 'x' }, {})).toBe(false)
    expect(jsonGleich({ werte: { toString: 1 } }, { werte: {} })).toBe(false)
  })

  it('nennt, was auf dem Server noch fehlt', () => {
    const a: ProtokollAenderung = { werte: { dicht: true }, monteur_name: 'Mo', kunde_name: null }
    expect(nochOffen(a, zeile({ werte: { dicht: true }, monteur_name: 'Bea' }))).toEqual({ monteur_name: 'Mo' })
  })

  it('erkennt, dass ein früherer Versuch schon angekommen ist', () => {
    const a: ProtokollAenderung = { werte: { dicht: true, anlagenteil: 'Bad OG' }, monteur_unterschrift: BILD, status: 'abgeschlossen' }
    const server = zeile({ status: 'abgeschlossen', aktualisiert_am: '2026-12-16T09:06:00+00:00', werte: { anlagenteil: 'Bad OG', dicht: true }, monteur_unterschrift: BILD })
    expect(entwurfLage(a, BASIS, server)).toBe('erledigt')
  })

  it('übernimmt, solange niemand das Protokoll angefasst hat', () => {
    expect(entwurfLage({ werte: { dicht: true } }, BASIS, zeile())).toBe('uebernehmen')
  })

  it('hält zurück, wenn das Protokoll inzwischen geändert wurde', () => {
    expect(entwurfLage({ werte: { dicht: true } }, BASIS, zeile({ aktualisiert_am: '2026-12-16T09:30:00+00:00', werte: { dicht: false } }))).toBe('geaendert')
  })

  it('hält Inhalt zurück, wenn das Protokoll inzwischen abgeschlossen ist, auch bei unverändertem Stand', () => {
    expect(entwurfLage({ werte: { dicht: true } }, BASIS, zeile({ status: 'abgeschlossen' }))).toBe('abgeschlossen')
    expect(entwurfLage({ kunde_unterschrift: BILD }, BASIS, zeile({ status: 'abgeschlossen' }))).toBe('abgeschlossen')
  })

  it('lässt die Mängelliste auch nach dem Abschluss weiterleben', () => {
    const nurMaengel: ProtokollAenderung = { maengel: [{ id: 'm1', erledigt: true }] }
    expect(entwurfLage(nurMaengel, BASIS, zeile({ status: 'abgeschlossen' }))).toBe('uebernehmen')
    expect(entwurfLage(nurMaengel, BASIS, zeile({ status: 'abgeschlossen', aktualisiert_am: '2026-12-16T10:00:00+00:00' }))).toBe('geaendert')
    // Der Inhalt steht schon so da, offen ist nur noch die Mängelliste.
    expect(entwurfLage({ ...nurMaengel, werte: { dicht: true } }, BASIS, zeile({ status: 'abgeschlossen', werte: { dicht: true } }))).toBe('uebernehmen')
  })

  it('meldet ein gelöschtes Protokoll', () => {
    expect(entwurfLage({ werte: {} }, BASIS, null)).toBe('weg')
  })
})

describe('Kleinkram', () => {
  it('nimmt den vorgemerkten Abschluss heraus und lässt den Rest', () => {
    expect(ohneAbschluss({ status: 'abgeschlossen', werte: { dicht: true }, monteur_name: 'Mo' })).toEqual({ werte: { dicht: true }, monteur_name: 'Mo' })
    expect(ohneAbschluss({ status: 'abgeschlossen' })).toEqual({})
  })

  it('beschreibt den Entwurf für die Anzeige', () => {
    expect(entwurfText(entwurf())).toBe('Protokoll „Dichtheitsprüfung Bad OG“')
    expect(entwurfText(entwurf({ aenderung: { status: 'abgeschlossen' } }))).toBe('Protokoll „Dichtheitsprüfung Bad OG“ mit Abschluss')
  })
})
