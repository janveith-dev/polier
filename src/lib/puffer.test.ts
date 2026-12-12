import { describe, expect, it } from 'vitest'
import { LEERER_PUFFER, PUFFER_GRENZE, abgelehnteVerwerfen, einreihen, istNetzfehler, nachVersuch, pufferLesen, uhrSicht, vorgangText, type PufferVorgang } from './puffer'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const start = (id = A): PufferVorgang => ({ art: 'zeit_anlegen', id, werte: { auftrag_id: null, beginn: '2026-12-03T07:00:00.000Z' } })
const ende = (id = A): PufferVorgang => ({ art: 'zeit_aendern', id, werte: { ende: '2026-12-03T15:30:00.000Z', pause_minuten: 30, taetigkeit: 'Wände' } })

describe('Puffer für Einträge ohne Netz', () => {
  it('reiht in der Reihenfolge des Drückens ein und trägt genauso nach', () => {
    let s = einreihen(LEERER_PUFFER, start(), 'k1', new Date('2026-12-03T07:00:00Z'))
    s = einreihen(s, ende(), 'k2', new Date('2026-12-03T15:30:00Z'))
    expect(s.wartend.map((e) => e.schluessel)).toEqual(['k1', 'k2'])
    s = nachVersuch(s, 'k1', { art: 'ok' })
    expect(s.wartend.map((e) => e.schluessel)).toEqual(['k2'])
    expect(nachVersuch(s, 'k2', { art: 'netz' })).toBe(s)
    expect(nachVersuch(s, 'k2', { art: 'ok' }).wartend).toEqual([])
  })

  it('hebt Abgelehntes mit dem Grund auf und nimmt Folgeänderungen derselben Zeile mit', () => {
    let s = einreihen(LEERER_PUFFER, start(A), 'k1')
    s = einreihen(s, start(B), 'k2')
    s = einreihen(s, ende(A), 'k3')
    s = nachVersuch(s, 'k1', { art: 'abgelehnt', grund: 'Für diese Person läuft schon eine Uhr.' })
    expect(s.wartend.map((e) => e.schluessel)).toEqual(['k2'])
    expect(s.abgelehnt.map((e) => [e.schluessel, e.grund])).toEqual([
      ['k1', 'Für diese Person läuft schon eine Uhr.'],
      ['k3', 'Für diese Person läuft schon eine Uhr.'],
    ])
    expect(abgelehnteVerwerfen(s).abgelehnt).toEqual([])
    expect(abgelehnteVerwerfen(s).wartend).toHaveLength(1)
  })

  it('lässt nur Zeit-Vorgänge mit erlaubten Feldern hinein', () => {
    expect(() => einreihen(LEERER_PUFFER, { art: 'zeit_anlegen', id: 'keine-uuid', werte: {} }, 'k')).toThrow(/nicht puffern/)
    expect(() => einreihen(LEERER_PUFFER, { art: 'zeit_aendern', id: A, werte: { status: 'freigegeben' } as never }, 'k')).toThrow(/nicht puffern/)
    expect(() => einreihen(LEERER_PUFFER, { art: 'rechnung_loeschen', id: A, werte: {} } as never, 'k')).toThrow(/nicht puffern/)
    let s = LEERER_PUFFER
    for (let i = 0; i < PUFFER_GRENZE; i++) s = einreihen(s, start(), `k${i}`)
    expect(() => einreihen(s, start(), 'zu-viel')).toThrow(/voll/)
  })

  it('verwirft beim Lesen alles, was nicht der Form entspricht', () => {
    const gut = einreihen(LEERER_PUFFER, start(), 'k1')
    expect(pufferLesen(JSON.stringify(gut))).toEqual(gut)
    expect(pufferLesen(null)).toEqual(LEERER_PUFFER)
    expect(pufferLesen('kaputt')).toEqual(LEERER_PUFFER)
    const gemischt = { wartend: [...gut.wartend, { schluessel: 'x', angelegt_am: 'jetzt', vorgang: { art: 'zeit_aendern', id: A, werte: { mitarbeiter_id: B } } }, 'unsinn'], abgelehnt: 'nein' }
    expect(pufferLesen(JSON.stringify(gemischt))).toEqual(gut)
  })

  it('unterscheidet fehlendes Netz von einer Absage des Servers', () => {
    expect(istNetzfehler(new TypeError('Failed to fetch'))).toBe(true)
    expect(istNetzfehler({ message: 'TypeError: NetworkError when attempting to fetch resource.' })).toBe(true)
    expect(istNetzfehler(new Error('Load failed'))).toBe(true)
    expect(istNetzfehler(new Error('new row violates row-level security policy'))).toBe(false)
    expect(istNetzfehler(new Error('Für diese Person läuft schon eine Uhr.'))).toBe(false)
    expect(istNetzfehler(new Error('irgendwas'), false)).toBe(true)
    // Eine Anfrage, die hängt, bricht Polier nach ein paar Sekunden ab: Auch das ist „kein Netz“.
    expect(istNetzfehler({ message: 'AbortError: signal timed out' })).toBe(true)
    expect(istNetzfehler(new Error('The operation was aborted.'))).toBe(true)
  })

  it('zeigt eine ohne Netz gestartete Uhr, bis ihr Stop eingereiht ist', () => {
    expect(uhrSicht(LEERER_PUFFER, null)).toEqual({ art: 'keine' })
    expect(uhrSicht(LEERER_PUFFER, B)).toEqual({ art: 'server' })
    let s = einreihen(LEERER_PUFFER, start(), 'k1')
    expect(uhrSicht(s, null)).toEqual({ art: 'lokal', uhr: { id: A, beginn: '2026-12-03T07:00:00.000Z', auftrag_id: null } })
    // Der Auftrag lässt sich nachreichen, die Uhr läuft weiter.
    s = einreihen(s, { art: 'zeit_aendern', id: A, werte: { auftrag_id: B } }, 'k2')
    expect(uhrSicht(s, null)).toEqual({ art: 'lokal', uhr: { id: A, beginn: '2026-12-03T07:00:00.000Z', auftrag_id: B } })
    s = einreihen(s, ende(), 'k3')
    expect(uhrSicht(s, null)).toEqual({ art: 'keine' })
  })

  it('zählt eine Uhr vom Server als gestoppt, sobald ihr Stop wartet', () => {
    const s = einreihen(LEERER_PUFFER, ende(B), 'k1')
    expect(uhrSicht(s, B)).toEqual({ art: 'keine' })
    // Der Stop einer anderen Zeile ändert nichts an der laufenden Uhr.
    expect(uhrSicht(s, A)).toEqual({ art: 'server' })
    // Nachgetragene Zeiten mit Ende sind keine laufende Uhr.
    expect(uhrSicht(einreihen(LEERER_PUFFER, { art: 'zeit_anlegen', id: A, werte: { beginn: 'a', ende: 'b' } }, 'k1'), null)).toEqual({ art: 'keine' })
  })

  it('beschreibt Vorgänge für die Anzeige', () => {
    expect(vorgangText(start())).toBe('Uhr starten')
    expect(vorgangText(ende())).toBe('Uhr stoppen')
    expect(vorgangText({ art: 'zeit_anlegen', id: A, werte: { beginn: 'a', ende: 'b' } })).toBe('Zeit nachtragen')
  })
})
