import { describe, expect, it } from 'vitest'
import {
  FOTO_GRENZE,
  FOTO_MAX_BYTES,
  LEERER_PUFFER,
  PUFFER_GRENZE,
  TAGEBUCH_TEXT_MAX,
  abgelehnteVerwerfen,
  einreihen,
  fotoPfad,
  istNetzfehler,
  istSchonHochgeladen,
  nachVersuch,
  pufferLesen,
  uhrSicht,
  vorgangText,
  wartendeTagebuch,
  type PufferVorgang,
} from './puffer'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const start = (id = A): PufferVorgang => ({ art: 'zeit_anlegen', id, werte: { auftrag_id: null, beginn: '2026-12-03T07:00:00.000Z' } })
const ende = (id = A): PufferVorgang => ({ art: 'zeit_aendern', id, werte: { ende: '2026-12-03T15:30:00.000Z', pause_minuten: 30, taetigkeit: 'Wände' } })
const C = '33333333-3333-4333-8333-333333333333'
const eintrag = (id = A, auftrag = B): PufferVorgang => ({ art: 'tagebuch_anlegen', id, werte: { auftrag_id: auftrag, datum: '2026-12-03', wetter: null, text: 'Decke im Flur gespachtelt.' } })
const foto = (id = A, bezugId = B, bezug: 'auftrag' | 'bautagebuch' = 'auftrag'): PufferVorgang => ({
  art: 'foto_anlegen',
  id,
  werte: { betrieb_id: C, bezug, bezug_id: bezugId, name: 'IMG_0412.jpg', mime: 'image/jpeg', groesse: 412_000 },
})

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
    expect(vorgangText(eintrag())).toBe('Eintrag ins Bautagebuch')
    expect(vorgangText(foto())).toBe('Foto')
  })
})

describe('Bautagebuch und Fotos ohne Netz', () => {
  it('reiht Einträge und Fotos zwischen den Stempelzeiten ein und liest sie unverändert zurück', () => {
    let s = einreihen(LEERER_PUFFER, start(A), 'k1')
    s = einreihen(s, eintrag(B), 'k2')
    s = einreihen(s, foto(C), 'k3')
    expect(s.wartend.map((e) => e.vorgang.art)).toEqual(['zeit_anlegen', 'tagebuch_anlegen', 'foto_anlegen'])
    expect(pufferLesen(JSON.stringify(s))).toEqual(s)
    // Die Stempeluhr schaut nur auf ihre eigenen Vorgänge.
    expect(uhrSicht(s, null)).toEqual({ art: 'lokal', uhr: { id: A, beginn: '2026-12-03T07:00:00.000Z', auftrag_id: null } })
    expect(uhrSicht(einreihen(LEERER_PUFFER, eintrag(), 'k1'), B)).toEqual({ art: 'server' })
  })

  it('lässt einen Eintrag nur mit genau den Feldern des Formulars hinein', () => {
    const mit = (werte: Record<string, unknown>) => () => einreihen(LEERER_PUFFER, { art: 'tagebuch_anlegen', id: A, werte } as never, 'k')
    const gut = { auftrag_id: B, datum: '2026-12-03', wetter: 'Regen', text: 'Estrich abgedeckt.' }
    expect(mit(gut)).not.toThrow()
    expect(mit({ ...gut, text: '   ' })).toThrow(/nicht puffern/)
    expect(mit({ ...gut, text: 'x'.repeat(TAGEBUCH_TEXT_MAX + 1) })).toThrow(/nicht puffern/)
    expect(mit({ ...gut, datum: '03.12.2026' })).toThrow(/nicht puffern/)
    expect(mit({ ...gut, auftrag_id: 'kein-auftrag' })).toThrow(/nicht puffern/)
    expect(mit({ ...gut, wetter: undefined })).toThrow(/nicht puffern/)
    // Wer den Eintrag geschrieben hat und zu welchem Betrieb er gehört, setzt der Server.
    expect(mit({ ...gut, erstellt_von: C })).toThrow(/nicht puffern/)
    expect(mit({ ...gut, betrieb_id: C })).toThrow(/nicht puffern/)
    const ohneText: Record<string, unknown> = { ...gut }
    delete ohneText.text
    expect(mit(ohneText)).toThrow(/nicht puffern/)
  })

  it('lässt ein Foto nur als Bild, in erlaubter Größe und an einem Baustellen-Datensatz hinein', () => {
    const mit = (aenderung: Record<string, unknown>) => () => einreihen(LEERER_PUFFER, { art: 'foto_anlegen', id: A, werte: { ...foto().werte, ...aenderung } } as never, 'k')
    expect(mit({})).not.toThrow()
    expect(mit({ bezug: 'mangel' })).not.toThrow()
    expect(mit({ bezug: 'aufmass_raum' })).not.toThrow()
    expect(mit({ bezug: 'rechnung' })).toThrow(/nicht puffern/)
    expect(mit({ bezug: 'betrieb' })).toThrow(/nicht puffern/)
    expect(mit({ mime: 'application/pdf' })).toThrow(/nicht puffern/)
    expect(mit({ mime: 'image/jpeg; x=<script>' })).toThrow(/nicht puffern/)
    expect(mit({ groesse: 0 })).toThrow(/nicht puffern/)
    expect(mit({ groesse: FOTO_MAX_BYTES + 1 })).toThrow(/nicht puffern/)
    expect(mit({ name: '' })).toThrow(/nicht puffern/)
    expect(mit({ betrieb_id: '../..' })).toThrow(/nicht puffern/)
    expect(mit({ bezug_id: 'x/y' })).toThrow(/nicht puffern/)
    expect(mit({ pfad: 'fremd/auftrag/x.jpg' })).toThrow(/nicht puffern/)
  })

  it('begrenzt die Zahl wartender Fotos, nicht die der anderen Vorgänge', () => {
    let s = LEERER_PUFFER
    for (let i = 0; i < FOTO_GRENZE; i++) s = einreihen(s, foto(), `f${i}`)
    expect(() => einreihen(s, foto(), 'zu-viel')).toThrow(/warten schon 40 Fotos/)
    expect(() => einreihen(s, eintrag(), 'geht')).not.toThrow()
    expect(() => einreihen(s, start(), 'geht-auch')).not.toThrow()
  })

  it('nimmt das Foto zu einem abgelehnten Eintrag mit, andere Fotos nicht', () => {
    let s = einreihen(LEERER_PUFFER, eintrag(A), 'k1')
    s = einreihen(s, foto(B, A, 'bautagebuch'), 'k2')
    s = einreihen(s, foto(C, A, 'auftrag'), 'k3')
    s = nachVersuch(s, 'k1', { art: 'abgelehnt', grund: 'Den Auftrag gibt es nicht mehr.' })
    expect(s.wartend.map((e) => e.schluessel)).toEqual(['k3'])
    expect(s.abgelehnt.map((e) => e.schluessel)).toEqual(['k1', 'k2'])
    // Der Text des Eintrags bleibt lesbar, bis der Hinweis entfernt ist.
    const [abgelehnt] = s.abgelehnt
    expect(abgelehnt.vorgang.art === 'tagebuch_anlegen' && abgelehnt.vorgang.werte.text).toBe('Decke im Flur gespachtelt.')
  })

  it('zeigt die wartenden Einträge eines Auftrags in der Reihenfolge des Schreibens', () => {
    let s = einreihen(LEERER_PUFFER, eintrag(A, B), 'k1', new Date('2026-12-03T09:00:00Z'))
    s = einreihen(s, eintrag(C, A), 'k2')
    s = einreihen(s, foto(), 'k3')
    expect(wartendeTagebuch(s, B)).toEqual([{ id: A, angelegt_am: '2026-12-03T09:00:00.000Z', werte: { auftrag_id: B, datum: '2026-12-03', wetter: null, text: 'Decke im Flur gespachtelt.' } }])
    expect(wartendeTagebuch(s, C)).toEqual([])
  })

  it('legt ein Foto immer unter demselben Pfad ab und erkennt eine schon angekommene Datei', () => {
    const v = foto(A, B)
    if (v.art !== 'foto_anlegen') throw new Error('kein Foto')
    expect(fotoPfad(v, 'IMG_0412.jpg')).toBe(`${C}/auftrag/${B}/${A}-IMG_0412.jpg`)
    expect(istSchonHochgeladen({ message: 'The resource already exists', statusCode: '409' })).toBe(true)
    expect(istSchonHochgeladen({ message: 'Duplicate', status: 400 })).toBe(true)
    expect(istSchonHochgeladen({ message: 'irgendwas', status: 409 })).toBe(true)
    expect(istSchonHochgeladen({ message: 'new row violates row-level security policy', status: 400, statusCode: '403' })).toBe(false)
    expect(istSchonHochgeladen({ message: 'Failed to fetch' })).toBe(false)
    expect(istSchonHochgeladen(null)).toBe(false)
  })
})
