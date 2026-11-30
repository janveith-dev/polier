import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kundeAnlegen, sql, type Client, type TestBetrieb } from './helfer'

// Die Kernkette von Polier: Anfrage → Angebot → Kundenportal → Auftrag →
// Abschlag → Schlussrechnung → Zahlung → Mahnung → Storno.

async function angebotMitPositionen(client: Client, kundeId: string, anfrageId?: string) {
  const angebot = await client
    .from('angebote')
    .insert({ kunde_id: kundeId, anfrage_id: anfrageId, titel: 'Wohnzimmer und Flur streichen' })
    .select()
    .single()
  if (angebot.error) throw angebot.error
  const positionen = await client.from('angebot_positionen').insert([
    { angebot_id: angebot.data.id, sortierung: 1, art: 'titel', kurztext: 'Malerarbeiten' },
    { angebot_id: angebot.data.id, sortierung: 2, kurztext: 'Wände streichen, zweifach', menge: 86.5, einheit: 'm²', einzelpreis_cents: 1250 },
    { angebot_id: angebot.data.id, sortierung: 3, kurztext: 'Decke streichen', menge: 32, einheit: 'm²', einzelpreis_cents: 1400, rabatt_prozent: 10 },
    { angebot_id: angebot.data.id, sortierung: 4, kurztext: 'Farbe Premiumweiß', menge: 3, einheit: 'Eimer', einzelpreis_cents: 8990, leistungsart: 'material' },
    { angebot_id: angebot.data.id, sortierung: 5, kurztext: 'Tapete entfernen (nur bei Bedarf)', menge: 20, einheit: 'm²', einzelpreis_cents: 900, optional: true },
  ], { defaultToNull: false })
  if (positionen.error) throw positionen.error
  return angebot.data
}

describe('Vom Angebot bis zur bezahlten Rechnung', () => {
  let b: TestBetrieb
  let kundeId: string
  let anfrageId: string
  let angebotId: string
  let token: string
  let auftragId: string

  beforeAll(async () => {
    b = await betriebAnlegen()
    kundeId = (await kundeAnlegen(b.client)).id
  })

  it('vergibt Kunden- und Angebotsnummern fortlaufend', async () => {
    const kunde = await b.client.from('kunden').select('nummer').eq('id', kundeId).single()
    expect(kunde.data?.nummer).toBe('K-0001')
    const anfrage = await b.client.from('anfragen').insert({ kunde_id: kundeId, titel: 'Wohnung streichen', quelle: 'empfehlung' }).select().single()
    anfrageId = anfrage.data!.id
    const angebot = await angebotMitPositionen(b.client, kundeId, anfrageId)
    angebotId = angebot.id
    expect(angebot.nummer).toBe(`AN-${new Date().getFullYear()}-0001`)
    expect(angebot.gueltig_bis).not.toBeNull()
  })

  it('rechnet Summen: Rabatt je Zeile, Steuer auf die Summe, Bedarfspositionen außen vor', async () => {
    const { data } = await b.client.from('angebote').select('netto_cents, ust_cents, brutto_cents').eq('id', angebotId).single()
    // 86,5 × 12,50 = 1.081,25 · 32 × 14,00 − 10 % = 403,20 · 3 × 89,90 = 269,70
    expect(data).toEqual({ netto_cents: 175415, ust_cents: 33329, brutto_cents: 208744 })
  })

  it('versendet das Angebot: Portal-Link, Status, Nachfass-Aufgabe, Pipeline rückt vor', async () => {
    const versand = await b.client.rpc('angebot_versenden', { p_angebot_id: angebotId })
    expect(versand.error).toBeNull()
    token = versand.data!
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/)
    const nochmal = await b.client.rpc('angebot_versenden', { p_angebot_id: angebotId })
    expect(nochmal.data).toBe(token)

    const angebot = await b.client.from('angebote').select('status').eq('id', angebotId).single()
    expect(angebot.data?.status).toBe('versendet')
    const aufgaben = await b.client.from('aufgaben').select('art, erledigt_am').eq('angebot_id', angebotId)
    expect(aufgaben.data).toEqual([{ art: 'nachfassen', erledigt_am: null }])
    const anfrage = await b.client.from('anfragen').select('status').eq('id', anfrageId).single()
    expect(anfrage.data?.status).toBe('angebot')
  })

  it('zeigt dem Kunden das Angebot ohne Anmeldung und nur über das Token', async () => {
    const gast = anon()
    expect((await gast.rpc('portal_ansicht', { p_token: 'x'.repeat(32) })).data).toBeNull()
    const ansicht = (await gast.rpc('portal_ansicht', { p_token: token })).data as {
      art: string
      angebot: { brutto_cents: number; status: string }
      positionen: unknown[]
      kunde: { name: string }
    }
    expect(ansicht.art).toBe('angebot')
    expect(ansicht.angebot.brutto_cents).toBe(208744)
    expect(ansicht.positionen).toHaveLength(5)
    expect(ansicht.kunde.name).toBe('Petra Wagner')
    const verlauf = await b.client.from('aktivitaeten').select('art, text').eq('angebot_id', angebotId).eq('art', 'portal')
    expect(verlauf.data).toHaveLength(1)
    expect(verlauf.data?.[0].text).toMatch(/geöffnet/)
  })

  it('verlangt für die Annahme Name und Unterschrift', async () => {
    const ohne = await anon().rpc('portal_angebot_entscheiden', { p_token: token, p_annehmen: true, p_name: 'P', p_unterschrift: undefined })
    expect(fehlerVon(ohne)).toMatch(/Namen/)
  })

  it('macht aus der Annahme im Portal einen Auftrag', async () => {
    const unterschrift = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
    const annahme = await anon().rpc('portal_angebot_entscheiden', { p_token: token, p_annehmen: true, p_name: 'Petra Wagner', p_unterschrift: unterschrift })
    expect(annahme.error).toBeNull()

    const angebot = await b.client.from('angebote').select('status, auftrag_id, unterschrift_name').eq('id', angebotId).single()
    expect(angebot.data?.status).toBe('angenommen')
    expect(angebot.data?.unterschrift_name).toBe('Petra Wagner')
    auftragId = angebot.data!.auftrag_id!
    const auftrag = await b.client.from('auftraege').select('nummer, status, titel').eq('id', auftragId).single()
    expect(auftrag.data?.nummer).toBe(`AU-${new Date().getFullYear()}-0001`)
    expect((await b.client.from('anfragen').select('status').eq('id', anfrageId).single()).data?.status).toBe('gewonnen')
    expect((await b.client.from('aufgaben').select('erledigt_am').eq('angebot_id', angebotId).single()).data?.erledigt_am).not.toBeNull()

    const zweimal = await anon().rpc('portal_angebot_entscheiden', { p_token: token, p_annehmen: false })
    expect(fehlerVon(zweimal)).toMatch(/bereits entschieden/)
  })

  it('sperrt das angenommene Angebot gegen Änderungen', async () => {
    const titel = await b.client.from('angebote').update({ titel: 'Nachträglich geändert' }).eq('id', angebotId)
    expect(fehlerVon(titel)).toMatch(/nicht mehr ändern/)
    const position = await b.client.from('angebot_positionen').update({ einzelpreis_cents: 1 }).eq('angebot_id', angebotId)
    expect(fehlerVon(position)).toMatch(/nicht mehr ändern/)
    const loeschen = await b.client.from('angebote').delete().eq('id', angebotId)
    expect(fehlerVon(loeschen)).toMatch(/nicht löschen/)
  })

  let abschlagId: string
  it('stellt einen Abschlag über 30 % und schreibt ihn fest', async () => {
    const entwurf = await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'abschlag', p_abschlag_prozent: 30 })
    expect(entwurf.error).toBeNull()
    abschlagId = entwurf.data!
    const vorher = await b.client.from('rechnungen').select('status, nummer, netto_cents, titel').eq('id', abschlagId).single()
    expect(vorher.data).toEqual({ status: 'entwurf', nummer: null, netto_cents: 52625, titel: '1. Abschlagsrechnung' })
    const position = await b.client.from('rechnung_positionen').select('langtext').eq('rechnung_id', abschlagId).single()
    expect(position.data?.langtext).toContain('30 % der Auftragssumme von 1.754,15 € netto')

    const nummer = await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: abschlagId })
    expect(nummer.data).toBe(`RE-${new Date().getFullYear()}-0001`)
    const nachher = await b.client.from('rechnungen').select('status, brutto_cents, forderung_cents, faellig_am, absender, empfaenger').eq('id', abschlagId).single()
    expect(nachher.data?.status).toBe('offen')
    expect(nachher.data?.brutto_cents).toBe(62624)
    expect(nachher.data?.forderung_cents).toBe(62624)
    expect((nachher.data?.empfaenger as { name: string }).name).toBe('Petra Wagner')
    expect((nachher.data?.absender as { steuernummer: string }).steuernummer).toBe('38/123/45678')
  })

  it('hält festgeschriebene Rechnungen unveränderlich', async () => {
    expect(fehlerVon(await b.client.from('rechnungen').update({ titel: 'Anders' }).eq('id', abschlagId))).toMatch(/unveränderlich/)
    expect(fehlerVon(await b.client.from('rechnungen').update({ status: 'bezahlt' }).eq('id', abschlagId))).toMatch(/unveränderlich/)
    expect(fehlerVon(await b.client.from('rechnung_positionen').update({ einzelpreis_cents: 1 }).eq('rechnung_id', abschlagId))).toMatch(/unveränderlich/)
    expect(fehlerVon(await b.client.from('rechnung_positionen').delete().eq('rechnung_id', abschlagId))).toMatch(/unveränderlich/)
    expect(fehlerVon(await b.client.from('rechnungen').delete().eq('id', abschlagId))).toMatch(/nicht löschen/)
    expect(fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: abschlagId }))).toMatch(/bereits festgeschrieben/)
  })

  it('lässt Entwürfe nicht mit erfundener Nummer oder Status anlegen', async () => {
    const versuch = await b.client
      .from('rechnungen')
      .insert({ kunde_id: kundeId, nummer: 'RE-9999', status: 'bezahlt', bezahlt_cents: 100000, festgeschrieben_am: new Date().toISOString() })
      .select('status, nummer, bezahlt_cents, festgeschrieben_am')
      .single()
    expect(versuch.data).toEqual({ status: 'entwurf', nummer: null, bezahlt_cents: 0, festgeschrieben_am: null })
    const hochstufen = await b.client.from('rechnungen').update({ status: 'bezahlt' }).eq('status', 'entwurf').eq('kunde_id', kundeId)
    expect(fehlerVon(hochstufen)).toMatch(/setzt Polier beim Festschreiben/)
    await b.client.from('rechnungen').delete().eq('status', 'entwurf')
  })

  it('bucht Teil- und Restzahlung und führt den Zahlstand', async () => {
    await b.client.from('zahlungen').insert({ rechnung_id: abschlagId, betrag_cents: 30000 })
    expect((await b.client.from('rechnungen').select('status, bezahlt_cents').eq('id', abschlagId).single()).data).toEqual({ status: 'teilbezahlt', bezahlt_cents: 30000 })
    const rest = await b.client.from('zahlungen').insert({ rechnung_id: abschlagId, betrag_cents: 32624 }).select('id').single()
    expect((await b.client.from('rechnungen').select('status').eq('id', abschlagId).single()).data?.status).toBe('bezahlt')
    await b.client.from('zahlungen').delete().eq('id', rest.data!.id)
    expect((await b.client.from('rechnungen').select('status, bezahlt_cents').eq('id', abschlagId).single()).data).toEqual({ status: 'teilbezahlt', bezahlt_cents: 30000 })
    await b.client.from('zahlungen').insert({ rechnung_id: abschlagId, betrag_cents: 32624 })
  })

  let schlussId: string
  it('zieht in der Schlussrechnung die gestellten Abschläge ab', async () => {
    const entwurf = await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'schluss' })
    schlussId = entwurf.data!
    const positionen = await b.client.from('rechnung_positionen').select('kurztext').eq('rechnung_id', schlussId).order('sortierung')
    // Titel plus drei Positionen, die Bedarfsposition bleibt draußen
    expect(positionen.data).toHaveLength(4)
    const nummer = await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: schlussId })
    expect(nummer.data).toBe(`RE-${new Date().getFullYear()}-0002`)
    const r = await b.client
      .from('rechnungen')
      .select('netto_cents, brutto_cents, abschlaege_netto_cents, abschlaege_ust_cents, forderung_cents, status')
      .eq('id', schlussId)
      .single()
    expect(r.data).toEqual({
      netto_cents: 175415,
      brutto_cents: 208744,
      abschlaege_netto_cents: 52625,
      abschlaege_ust_cents: 9999,
      forderung_cents: 146120,
      status: 'offen',
    })
    expect((await b.client.from('auftraege').select('status').eq('id', auftragId).single()).data?.status).toBe('abgerechnet')
  })

  it('mahnt erst nach Fälligkeit und höchstens drei Stufen', async () => {
    expect(fehlerVon(await b.client.rpc('mahnung_erstellen', { p_rechnung_id: schlussId }))).toMatch(/noch nicht fällig/)
    await sql(`update public.rechnungen set faellig_am = current_date - 10 where id = $1`, [schlussId])
    const gebuehren: number[] = []
    for (const stufe of [1, 2, 3]) {
      const m = await b.client.rpc('mahnung_erstellen', { p_rechnung_id: schlussId })
      expect(m.error).toBeNull()
      expect(m.data?.stufe).toBe(stufe)
      expect(m.data?.offen_cents).toBe(146120)
      gebuehren.push(m.data!.gebuehr_cents)
    }
    expect(gebuehren).toEqual([0, 500, 1000])
    expect(fehlerVon(await b.client.rpc('mahnung_erstellen', { p_rechnung_id: schlussId }))).toMatch(/letzte Mahnstufe/)
  })

  it('zeigt Kennzahlen im Dashboard', async () => {
    const { data } = await b.client.rpc('dashboard_kennzahlen')
    const k = data as Record<string, number>
    expect(k.forderungen_offen_cents).toBe(146120)
    expect(k.forderungen_ueberfaellig_cents).toBe(146120)
    expect(k.rechnungen_ueberfaellig).toBe(1)
    // Abschlag 526,25 + Schlussrechnung 1.754,15 − 526,25
    expect(k.umsatz_monat_cents).toBe(175415)
    const verlauf = await b.client.rpc('umsatz_verlauf', { p_monate: 3 })
    expect(verlauf.data).toHaveLength(3)
    expect(verlauf.data?.[2].netto_cents).toBe(175415)
  })

  it('storniert mit eigener Nummer und negativen Beträgen', async () => {
    const gesperrt = await b.client.rpc('rechnung_stornieren', { p_rechnung_id: abschlagId })
    expect(fehlerVon(gesperrt)).toMatch(/Schlussrechnung/)

    const storno = await b.client.rpc('rechnung_stornieren', { p_rechnung_id: schlussId, p_grund: 'Falsche Menge' })
    expect(storno.error).toBeNull()
    const s = await b.client
      .from('rechnungen')
      .select('typ, status, nummer, netto_cents, brutto_cents, forderung_cents, storno_von_id, vortext')
      .eq('id', storno.data!)
      .single()
    expect(s.data).toMatchObject({
      typ: 'storno',
      status: 'storniert',
      nummer: `RE-${new Date().getFullYear()}-0003`,
      netto_cents: -175415,
      brutto_cents: -208744,
      forderung_cents: -146120,
      storno_von_id: schlussId,
    })
    expect(s.data?.vortext).toContain('Falsche Menge')
    expect((await b.client.from('rechnungen').select('status').eq('id', schlussId).single()).data?.status).toBe('storniert')
    expect((await b.client.from('auftraege').select('status').eq('id', auftragId).single()).data?.status).toBe('abgeschlossen')
    const kennzahlen = (await b.client.rpc('dashboard_kennzahlen')).data as Record<string, number>
    expect(kennzahlen.forderungen_offen_cents).toBe(0)
    expect(kennzahlen.umsatz_monat_cents).toBe(52625)
  })

  it('protokolliert jede Änderung an Rechnungen', async () => {
    const { data } = await b.client.from('protokoll').select('aktion').eq('tabelle', 'rechnungen').eq('datensatz_id', schlussId)
    expect(data!.length).toBeGreaterThanOrEqual(3)
  })
})

describe('Pflichtangaben und Sonderfälle', () => {
  it('schreibt ohne Steuernummer und Anschrift nicht fest', async () => {
    const b = await betriebAnlegen()
    await b.client.from('betriebe').update({ steuernummer: null, strasse: null }).eq('id', b.betriebId)
    const kunde = await kundeAnlegen(b.client, { strasse: null })
    const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
    await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Anfahrt', einzelpreis_cents: 4500 })
    const meldung = fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id }))
    expect(meldung).toContain('Anschrift des Betriebs')
    expect(meldung).toContain('Steuernummer oder USt-IdNr.')
    expect(meldung).toContain('Anschrift des Kunden')
    // Die Nummer ist nicht verbraucht.
    const kreis = await b.client.from('nummernkreise').select('naechste').eq('art', 'rechnung').single()
    expect(kreis.data?.naechste).toBe(1)
  })

  it('verlangt bei Steuerschuldumkehr 0 % auf allen Positionen', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client, { art: 'firma', firma: 'Bau GmbH' })
    const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id, reverse_charge: true }).select('id').single()
    const p = await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Trockenbau', einzelpreis_cents: 100000 }).select('id').single()
    expect(fehlerVon(await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id }))).toMatch(/13b/)
    await b.client.from('rechnung_positionen').update({ ust_satz: 0 }).eq('id', p.data!.id)
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).error).toBeNull()
    const fest = await b.client.from('rechnungen').select('ust_cents, brutto_cents').eq('id', r.data!.id).single()
    expect(fest.data).toEqual({ ust_cents: 0, brutto_cents: 100000 })
  })

  it('hängt Nachträge an den bestehenden Auftrag und führt sie in der Rechnung getrennt', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const haupt = await angebotMitPositionen(b.client, kunde.id)
    const auftragId = (await b.client.rpc('angebot_annehmen', { p_angebot_id: haupt.id })).data!
    const nachtrag = await b.client
      .from('angebote')
      .insert({ kunde_id: kunde.id, typ: 'nachtrag', auftrag_id: auftragId, titel: 'Zusätzlich Küche' })
      .select('id')
      .single()
    await b.client.from('angebot_positionen').insert({ angebot_id: nachtrag.data!.id, kurztext: 'Küche streichen', menge: 18, einheit: 'm²', einzelpreis_cents: 1300 })
    expect((await b.client.rpc('angebot_annehmen', { p_angebot_id: nachtrag.data!.id })).data).toBe(auftragId)
    expect((await b.client.from('auftraege').select('id')).data).toHaveLength(1)

    const rechnungId = (await b.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId })).data!
    const zeilen = await b.client.from('rechnung_positionen').select('art, kurztext').eq('rechnung_id', rechnungId).order('sortierung')
    const titel = zeilen.data!.filter((z) => z.art === 'titel').map((z) => z.kurztext)
    expect(titel[0]).toMatch(/^Angebot AN-/)
    expect(titel.at(-1)).toMatch(/^Nachtrag AN-.*Zusätzlich Küche$/)
    const r = await b.client.from('rechnungen').select('netto_cents').eq('id', rechnungId).single()
    expect(r.data?.netto_cents).toBe(175415 + 23400)
  })

  it('schiebt die Wartungsfälligkeit nach jeder Wartung um das Intervall weiter', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const vertrag = await b.client
      .from('wartungsvertraege')
      .insert({ kunde_id: kunde.id, bezeichnung: 'Heizungswartung', intervall_monate: 12, naechste_faelligkeit: '2026-11-15' })
      .select('id')
      .single()
    await b.client.from('wartungen').insert({ vertrag_id: vertrag.data!.id, datum: '2026-11-20' })
    const danach = await b.client.from('wartungsvertraege').select('naechste_faelligkeit').eq('id', vertrag.data!.id).single()
    expect(danach.data?.naechste_faelligkeit).toBe('2027-11-20')
  })

  it('rechnet das Gewährleistungsende aus Abnahme und Grundlage', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const auftrag = await b.client.from('auftraege').insert({ kunde_id: kunde.id, titel: 'Bad sanieren' }).select('id').single()
    const bgb = await b.client.from('auftraege').update({ abnahme_am: '2026-12-01' }).eq('id', auftrag.data!.id).select('gewaehrleistung_ende').single()
    expect(bgb.data?.gewaehrleistung_ende).toBe('2031-12-01')
    const vob = await b.client.from('auftraege').update({ gewaehrleistung_grundlage: 'vob' }).eq('id', auftrag.data!.id).select('gewaehrleistung_ende').single()
    expect(vob.data?.gewaehrleistung_ende).toBe('2030-12-01')
  })
})
