import { describe, expect, it } from 'vitest'
import { doppelteFinden, kundeAusZeile, nameTeilen, spaltenErraten, type KundeWerte, type VorhandenerKunde } from './import'

describe('spaltenErraten', () => {
  it('erkennt gängige Kopfzeilen', () => {
    const kopf = ['Kd-Nr', 'Firmenname', 'Anrede', 'Vorname', 'Nachname', 'E-Mail', 'Tel', 'Handy', 'Straße', 'Postleitzahl', 'Stadt', 'USt-IdNr', 'Bemerkung']
    expect(spaltenErraten(kopf)).toEqual(['nummer', 'firma', 'anrede', 'vorname', 'nachname', 'email', 'telefon', 'mobil', 'strasse', 'plz', 'ort', 'ust_id', 'notiz'])
  })

  it('kommt mit Groß/Klein, Umlauten und Varianten klar', () => {
    expect(spaltenErraten(['NAME', 'EMAIL', 'strasse', 'PLZ', 'ort', 'Mail', 'Unternehmen', 'Kundennummer', 'Notiz', 'Telefon', 'Mobil', 'Adresse'])).toEqual([
      'name', 'email', 'strasse', 'plz', 'ort', null, 'firma', 'nummer', 'notiz', 'telefon', 'mobil', null,
    ])
  })

  it('lässt Unbekanntes frei', () => {
    expect(spaltenErraten(['Lieblingsfarbe', ''])).toEqual([null, null])
  })

  it('erkennt Teiltreffer wie „Tel. Mobil“', () => {
    expect(spaltenErraten(['Tel. Mobil', 'Telefonnummer'])).toEqual(['mobil', 'telefon'])
  })
})

describe('nameTeilen', () => {
  it('nimmt das letzte Wort als Nachnamen', () => {
    expect(nameTeilen('Hans Peter Müller')).toEqual({ vorname: 'Hans Peter', nachname: 'Müller' })
  })
  it('liest „Nachname, Vorname“', () => {
    expect(nameTeilen('Müller, Hans Peter')).toEqual({ vorname: 'Hans Peter', nachname: 'Müller' })
    expect(nameTeilen('Müller,')).toEqual({ vorname: null, nachname: 'Müller' })
  })
  it('behandelt ein einzelnes Wort als Nachnamen', () => {
    expect(nameTeilen('  Müller ')).toEqual({ vorname: null, nachname: 'Müller' })
  })
  it('fasst Leerzeichen zusammen', () => {
    expect(nameTeilen('Hans   Müller')).toEqual({ vorname: 'Hans', nachname: 'Müller' })
  })
})

describe('kundeAusZeile', () => {
  it('baut einen privaten Kunden aus Namensfeldern', () => {
    const r = kundeAusZeile(['Frau', 'Anna', 'Berg', 'ANNA@Berg.DE', '50667', 'Köln'], ['anrede', 'vorname', 'nachname', 'email', 'plz', 'ort'])
    expect(r).toMatchObject({ ok: true, hinweise: [], kunde: { art: 'privat', anrede: 'Frau', vorname: 'Anna', nachname: 'Berg', email: 'anna@berg.de', plz: '50667', ort: 'Köln', firma: null, telefon: null } })
  })

  it('macht eine Firma zum Firmenkunden', () => {
    const r = kundeAusZeile(['Bau GmbH', 'DE 123456789'], ['firma', 'ust_id'])
    expect(r).toMatchObject({ ok: true, kunde: { art: 'firma', firma: 'Bau GmbH', ust_id: 'DE123456789', vorname: null, nachname: null } })
  })

  it('teilt das Feld „Name“', () => {
    expect(kundeAusZeile(['Hans Müller'], ['name'])).toMatchObject({ ok: true, kunde: { vorname: 'Hans', nachname: 'Müller' } })
    expect(kundeAusZeile(['Müller, Hans'], ['name'])).toMatchObject({ ok: true, kunde: { vorname: 'Hans', nachname: 'Müller' } })
  })

  it('bevorzugt eigene Vor- und Nachnamen vor „Name“', () => {
    expect(kundeAusZeile(['Hans Müller', 'Karl', 'Meier'], ['name', 'vorname', 'nachname'])).toMatchObject({ ok: true, kunde: { vorname: 'Karl', nachname: 'Meier' } })
  })

  it('lehnt Zeilen ohne Name und Firma ab', () => {
    expect(kundeAusZeile(['', 'a@b.de', 'Köln'], ['name', 'email', 'ort'])).toEqual({ ok: false, grund: 'Weder Name noch Firma' })
    expect(kundeAusZeile(['a@b.de'], ['email'])).toEqual({ ok: false, grund: 'Weder Name noch Firma' })
  })

  it('lässt eine ungültige E-Mail weg, nimmt die Zeile aber mit', () => {
    const r = kundeAusZeile(['Müller', 'keine-mail'], ['nachname', 'email'])
    expect(r).toMatchObject({ ok: true, kunde: { email: null, nachname: 'Müller' } })
    expect(r.ok && r.hinweise[0]).toMatch(/ungültig/)
  })

  it('meldet eine unbekannte Anrede', () => {
    const r = kundeAusZeile(['Dr.', 'Müller'], ['anrede', 'nachname'])
    expect(r).toMatchObject({ ok: true, kunde: { anrede: null } })
    expect(r.ok && r.hinweise).toHaveLength(1)
    expect(kundeAusZeile(['Hr.', 'Müller'], ['anrede', 'nachname'])).toMatchObject({ kunde: { anrede: 'Herr' } })
  })

  it('übernimmt eine Kundennummer', () => {
    expect(kundeAusZeile(['K-77', 'Müller'], ['nummer', 'nachname'])).toMatchObject({ kunde: { nummer: 'K-77' } })
  })
})

const kunde = (teil: Partial<KundeWerte>): KundeWerte => ({
  art: 'privat', firma: null, anrede: null, vorname: null, nachname: null, email: null, telefon: null, mobil: null,
  strasse: null, plz: null, ort: null, ust_id: null, notiz: null, nummer: null, ...teil,
})
const bestand = (teil: Partial<VorhandenerKunde>): VorhandenerKunde => ({ nummer: null, firma: null, vorname: null, nachname: null, email: null, plz: null, ...teil })

describe('doppelteFinden', () => {
  const vorhanden = [bestand({ nummer: 'K-1', vorname: 'Hans', nachname: 'Müller', email: 'Hans@Mueller.de', plz: '50667' }), bestand({ nummer: 'K-2', firma: 'Bau  GmbH', plz: '10115' })]

  it('erkennt gleiche E-Mail ohne Groß/Klein', () => {
    const [r] = doppelteFinden([kunde({ nachname: 'Ganz Anders', email: 'hans@mueller.DE', plz: '1' })], vorhanden)
    expect(r.status).toBe('vorhanden')
  })

  it('erkennt gleichen Namen und gleiche PLZ, normalisiert', () => {
    const r = doppelteFinden(
      [kunde({ vorname: 'hans', nachname: ' MÜLLER ', plz: '50667' }), kunde({ art: 'firma', firma: 'bau gmbh', plz: '10115' }), kunde({ vorname: 'Hans', nachname: 'Müller', plz: '80331' })],
      vorhanden,
    )
    expect(r.map((x) => x.status)).toEqual(['vorhanden', 'vorhanden', 'neu'])
  })

  it('findet Doppelte in der Datei: die zweite Zeile ist doppelt', () => {
    const r = doppelteFinden(
      [kunde({ nachname: 'Neu', email: 'a@b.de' }), kunde({ nachname: 'Andere', email: 'A@B.de' }), kunde({ vorname: 'Eva', nachname: 'Roth', plz: '1' }), kunde({ vorname: 'Eva', nachname: 'Roth', plz: '1' })],
      [],
    )
    expect(r.map((x) => x.status)).toEqual(['neu', 'doppelt_in_datei', 'neu', 'doppelt_in_datei'])
  })

  it('ignoriert nicht lesbare Zeilen', () => {
    const r = doppelteFinden([null, kunde({ nachname: 'Neu' })], vorhanden)
    expect(r.map((x) => x.status)).toEqual(['neu', 'neu'])
  })

  it('meldet eine schon vergebene Kundennummer, ohne die Zeile zu verwerfen', () => {
    const r = doppelteFinden([kunde({ nachname: 'Neu', nummer: 'k-1' }), kunde({ nachname: 'Noch', nummer: 'X-9' }), kunde({ nachname: 'Wieder', nummer: 'x-9' })], vorhanden)
    expect(r.map((x) => [x.status, x.nummerBelegt])).toEqual([['neu', true], ['neu', false], ['neu', true]])
  })

  it('lässt Leute ohne PLZ nicht mit Namensvettern mit PLZ verschmelzen', () => {
    const [r] = doppelteFinden([kunde({ vorname: 'Hans', nachname: 'Müller' })], vorhanden)
    expect(r.status).toBe('neu')
  })
})
