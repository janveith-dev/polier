import { describe, expect, it } from 'vitest'
import { MAPS_MAX_STOPPS, gleicheFolge, mapsRoute, nachUhrzeit, routeOrdnen, verschieben, zuSpeichern } from './route'

const termin = (id: string, stunde: number, minute = 0) => ({ id, beginn: new Date(2026, 11, 3, stunde, minute).toISOString() })
const ids = (liste: { id: string }[]) => liste.map((t) => t.id)

describe('Reihenfolge der Tagesroute', () => {
  const frueh = termin('frueh', 7)
  const mittag = termin('mittag', 12)
  const spaet = termin('spaet', 15, 30)

  it('sortiert ohne gespeicherte Reihenfolge nach Uhrzeit', () => {
    expect(ids(routeOrdnen([spaet, frueh, mittag], null))).toEqual(['frueh', 'mittag', 'spaet'])
    expect(ids(routeOrdnen([spaet, frueh, mittag], []))).toEqual(['frueh', 'mittag', 'spaet'])
  })

  it('hält die gespeicherte Reihenfolge ein', () => {
    expect(ids(routeOrdnen([frueh, mittag, spaet], ['spaet', 'frueh', 'mittag']))).toEqual(['spaet', 'frueh', 'mittag'])
  })

  it('hängt neue Termine nach Uhrzeit hinten an', () => {
    const neuFrueh = termin('neu-frueh', 6)
    const neuSpaet = termin('neu-spaet', 17)
    expect(ids(routeOrdnen([neuSpaet, frueh, neuFrueh, mittag], ['mittag', 'frueh']))).toEqual(['mittag', 'frueh', 'neu-frueh', 'neu-spaet'])
  })

  it('ignoriert gelöschte Termine und doppelte Einträge', () => {
    expect(ids(routeOrdnen([frueh, spaet], ['geloescht', 'spaet', 'spaet', 'frueh']))).toEqual(['spaet', 'frueh'])
    expect(routeOrdnen([], ['geloescht'])).toEqual([])
  })

  it('entscheidet bei gleicher Uhrzeit nach der ID', () => {
    expect(ids(nachUhrzeit([termin('b', 8), termin('a', 8)]))).toEqual(['a', 'b'])
  })

  it('verschiebt einen Stopp um eine Stelle und bleibt an den Rändern stehen', () => {
    expect(verschieben(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(verschieben(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
    expect(verschieben(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(verschieben(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })

  it('speichert nichts, wenn die Reihenfolge der Uhrzeit entspricht', () => {
    expect(zuSpeichern(['a', 'b'], ['a', 'b'])).toEqual([])
    expect(zuSpeichern(['b', 'a'], ['a', 'b'])).toEqual(['b', 'a'])
    expect(gleicheFolge(['a'], ['a', 'b'])).toBe(false)
  })
})

describe('Adresse für Google Maps', () => {
  const stopps = [
    { id: '1', adresse: 'Meerfeldstr. 60, 68163 Mannheim' },
    { id: '2', adresse: 'Augustaanlage 22, 68165 Mannheim' },
    { id: '3', adresse: 'Schwetzinger Str. 88, 68165 Mannheim' },
  ]

  it('baut Start, Zwischenstopps und Ziel in der Reihenfolge der Stopps', () => {
    const { url, ohneAdresse, zuViele } = mapsRoute('Werkstr. 1, 68219 Mannheim', stopps)
    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1' +
        '&origin=Werkstr.%201%2C%2068219%20Mannheim' +
        '&destination=Schwetzinger%20Str.%2088%2C%2068165%20Mannheim' +
        '&waypoints=Meerfeldstr.%2060%2C%2068163%20Mannheim%7CAugustaanlage%2022%2C%2068165%20Mannheim' +
        '&travelmode=driving',
    )
    expect(ohneAdresse).toEqual([])
    expect(zuViele).toEqual([])
  })

  it('kommt bei einem Stopp ohne Zwischenstopps aus', () => {
    const { url } = mapsRoute('Werkstr. 1', [stopps[0]])
    const parameter = new URL(url!).searchParams
    expect(parameter.get('origin')).toBe('Werkstr. 1')
    expect(parameter.get('destination')).toBe('Meerfeldstr. 60, 68163 Mannheim')
    expect(parameter.has('waypoints')).toBe(false)
    expect(parameter.get('travelmode')).toBe('driving')
  })

  it('überspringt Stopps ohne Adresse und meldet sie', () => {
    const { url, ohneAdresse } = mapsRoute('Werkstr. 1', [stopps[0], { id: 'x', adresse: '  ' }, { id: 'y', adresse: null }, stopps[1]])
    const parameter = new URL(url!).searchParams
    expect(parameter.get('waypoints')).toBe('Meerfeldstr. 60, 68163 Mannheim')
    expect(parameter.get('destination')).toBe('Augustaanlage 22, 68165 Mannheim')
    expect(ohneAdresse).toEqual(['x', 'y'])
  })

  it('lässt den Start weg, wenn keiner bekannt ist', () => {
    const { url } = mapsRoute('  ', stopps)
    expect(new URL(url!).searchParams.has('origin')).toBe(false)
  })

  it('gibt ohne Adressen keine Route', () => {
    expect(mapsRoute('Werkstr. 1', [{ id: 'x', adresse: '' }])).toEqual({ url: null, ohneAdresse: ['x'], zuViele: [] })
    expect(mapsRoute('Werkstr. 1', []).url).toBeNull()
  })

  it('kodiert Umlaute und Sonderzeichen', () => {
    const { url } = mapsRoute(null, [{ id: '1', adresse: 'Käfertaler Str. 5 & 7, Mannheim' }])
    expect(url).toContain('destination=K%C3%A4fertaler%20Str.%205%20%26%207%2C%20Mannheim')
    expect(new URL(url!).searchParams.get('destination')).toBe('Käfertaler Str. 5 & 7, Mannheim')
  })

  it('schneidet nach zehn Stopps ab und meldet den Rest', () => {
    const viele = Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1), adresse: `Straße ${i + 1}` }))
    const { url, zuViele } = mapsRoute(null, viele)
    const parameter = new URL(url!).searchParams
    expect(parameter.get('destination')).toBe(`Straße ${MAPS_MAX_STOPPS}`)
    expect(parameter.get('waypoints')!.split('|')).toHaveLength(MAPS_MAX_STOPPS - 1)
    expect(zuViele).toEqual(['11', '12'])
  })
})
