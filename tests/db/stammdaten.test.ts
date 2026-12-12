import { describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql } from './helfer'

describe('Reverse Charge am Kunden', () => {
  it('gibt die Steuerschuldumkehr an neue Rechnungen weiter und stellt deren Positionen auf 0 %', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client, { art: 'firma', firma: 'Bau GmbH', ust_id: 'DE123456789', reverse_charge: true })
    const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id, reverse_charge').single()
    expect(r.data?.reverse_charge).toBe(true)
    const p = await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Trockenbau', einzelpreis_cents: 100000 }).select('id, ust_satz').single()
    expect(Number(p.data?.ust_satz)).toBe(0)
    // Auch ein späterer Versuch, Umsatzsteuer einzutragen, bleibt ohne Wirkung.
    await b.client.from('rechnung_positionen').update({ ust_satz: 19 }).eq('id', p.data!.id)
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).error).toBeNull()
    const fest = await b.client.from('rechnungen').select('ust_cents, brutto_cents').eq('id', r.data!.id).single()
    expect(fest.data).toEqual({ ust_cents: 0, brutto_cents: 100000 })
  })

  it('stellt vorhandene Positionen um, wenn der Entwurf auf Steuerschuldumkehr wechselt', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id, reverse_charge').single()
    expect(r.data?.reverse_charge).toBe(false)
    await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Wände streichen', einzelpreis_cents: 50000 })
    expect((await b.client.from('rechnungen').select('ust_cents').eq('id', r.data!.id).single()).data?.ust_cents).toBe(9500)
    await b.client.from('rechnungen').update({ reverse_charge: true }).eq('id', r.data!.id)
    const danach = await b.client.from('rechnungen').select('ust_cents, brutto_cents').eq('id', r.data!.id).single()
    expect(danach.data).toEqual({ ust_cents: 0, brutto_cents: 50000 })
  })

  it('lässt Rechnungen anderer Kunden in Ruhe', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
    const p = await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Decke', einzelpreis_cents: 1000 }).select('ust_satz').single()
    expect(Number(p.data?.ust_satz)).toBe(19)
  })
})

describe('Eigene Felder', () => {
  it('legt nur der Admin an, alle lesen, fremde Betriebe sehen nichts', async () => {
    const a = await betriebAnlegen()
    const buero = await kollegeAnlegen(a, 'buero')
    const monteur = await kollegeAnlegen(a, 'monteur')
    const fremd = await betriebAnlegen()

    const feld = await a.client.from('eigene_felder').insert({ bereich: 'kunde', schluessel: 'heizung', bezeichnung: 'Heizungsart', typ: 'auswahl', optionen: ['Gas', 'Öl', 'Wärmepumpe'] }).select().single()
    expect(feld.error).toBeNull()
    expect(fehlerVon(await buero.client.from('eigene_felder').insert({ bereich: 'kunde', schluessel: 'x', bezeichnung: 'X' }))).toMatch(/row-level security/)
    expect((await monteur.client.from('eigene_felder').select('schluessel')).data).toEqual([{ schluessel: 'heizung' }])
    expect((await fremd.client.from('eigene_felder').select('schluessel')).data).toEqual([])
  })

  it('prüft Schlüssel, Auswahlwerte und die Zahl der Felder', async () => {
    const a = await betriebAnlegen()
    expect(fehlerVon(await a.client.from('eigene_felder').insert({ bereich: 'kunde', schluessel: 'Heizung Art', bezeichnung: 'Heizung' }))).toMatch(/schluessel/)
    expect(fehlerVon(await a.client.from('eigene_felder').insert({ bereich: 'kunde', schluessel: 'heizung', bezeichnung: 'Heizung', typ: 'auswahl' }))).toMatch(/check/)
    const feld = await a.client.from('eigene_felder').insert({ bereich: 'objekt', schluessel: 'wohnflaeche', bezeichnung: 'Wohnfläche', typ: 'zahl' }).select('id').single()
    expect(fehlerVon(await a.client.from('eigene_felder').insert({ bereich: 'objekt', schluessel: 'wohnflaeche', bezeichnung: 'Noch mal' }))).toMatch(/duplicate|unique/)
    expect(fehlerVon(await a.client.from('eigene_felder').update({ schluessel: 'flaeche' }).eq('id', feld.data!.id))).toMatch(/Schlüssel und Bereich/)
    expect((await a.client.from('eigene_felder').update({ bezeichnung: 'Wohnfläche in m²' }).eq('id', feld.data!.id)).error).toBeNull()

    await sql(
      `insert into public.eigene_felder (betrieb_id, bereich, schluessel, bezeichnung)
       select $1, 'auftrag', 'feld_' || n, 'Feld ' || n from generate_series(1, 30) n`,
      [a.betriebId],
    )
    expect(fehlerVon(await a.client.from('eigene_felder').insert({ bereich: 'auftrag', schluessel: 'eins_zu_viel', bezeichnung: 'Zu viel' }))).toMatch(/30 eigene Felder/)
  })

  it('speichert Werte flach an Kunde, Objekt und Auftrag', async () => {
    const a = await betriebAnlegen()
    const kunde = await kundeAnlegen(a.client, { felder: { heizung: 'Gas', schluessel_hinterlegt: true, wohnflaeche: 124.5 } })
    expect(kunde.felder).toEqual({ heizung: 'Gas', schluessel_hinterlegt: true, wohnflaeche: 124.5 })
    expect(fehlerVon(await a.client.from('kunden').update({ felder: { verschachtelt: { a: 1 } } }).eq('id', kunde.id))).toMatch(/kunden_felder_check/)
    expect(fehlerVon(await a.client.from('kunden').update({ felder: ['liste'] }).eq('id', kunde.id))).toMatch(/kunden_felder_check/)
    expect(fehlerVon(await a.client.from('kunden').update({ felder: { text: 'x'.repeat(9000) } }).eq('id', kunde.id))).toMatch(/kunden_felder_check/)

    const objekt = await a.client.from('objekte').insert({ kunde_id: kunde.id, bezeichnung: 'Haus', felder: { baujahr_heizung: 2011 } }).select('felder').single()
    expect(objekt.data?.felder).toEqual({ baujahr_heizung: 2011 })
    const auftrag = await a.client.from('auftraege').insert({ kunde_id: kunde.id, titel: 'Fassade', felder: { geruest: 'gestellt' } }).select('felder').single()
    expect(auftrag.data?.felder).toEqual({ geruest: 'gestellt' })
    expect(fehlerVon(await a.client.from('auftraege').update({ felder: { a: [1, 2] } }).eq('kunde_id', kunde.id))).toMatch(/auftraege_felder_check/)
  })
})

describe('Einstellungen je Mitarbeiter', () => {
  it('gehören dem Mitarbeiter allein, auch gegenüber dem Admin', async () => {
    const a = await betriebAnlegen()
    const monteur = await kollegeAnlegen(a, 'monteur')

    const eigene = await monteur.client.from('mitarbeiter_einstellungen').upsert({ dashboard: { ansicht: 'baustelle', aus: ['umsatz'] } }).select().single()
    expect(eigene.error).toBeNull()
    expect(eigene.data?.mitarbeiter_id).toBe(monteur.mitarbeiterId)
    expect((await a.client.from('mitarbeiter_einstellungen').select('*')).data).toEqual([])
    // Für einen anderen lässt sich nichts hinterlegen.
    expect(fehlerVon(await a.client.from('mitarbeiter_einstellungen').insert({ mitarbeiter_id: monteur.mitarbeiterId, dashboard: {} }))).toMatch(/row-level security|duplicate/)
    await a.client.from('mitarbeiter_einstellungen').update({ dashboard: { ansicht: 'inhaber' } }).eq('mitarbeiter_id', monteur.mitarbeiterId)
    expect((await monteur.client.from('mitarbeiter_einstellungen').select('dashboard').single()).data?.dashboard).toEqual({ ansicht: 'baustelle', aus: ['umsatz'] })

    const neu = await monteur.client.from('mitarbeiter_einstellungen').upsert({ dashboard: { ansicht: 'baustelle', aus: [] } }).select('dashboard').single()
    expect(neu.data?.dashboard).toEqual({ ansicht: 'baustelle', aus: [] })
    expect(fehlerVon(await monteur.client.from('mitarbeiter_einstellungen').upsert({ dashboard: [] as never }))).toMatch(/check/)
  })

  it('bleiben im Lesemodus änderbar', async () => {
    const a = await betriebAnlegen()
    await sql(`update public.abos set status = 'abgelaufen', test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [a.betriebId])
    expect((await a.client.rpc('betrieb_schreibbar')).data).toBe(false)
    expect((await a.client.from('mitarbeiter_einstellungen').upsert({ dashboard: { zeitraum: 'quartal' } })).error).toBeNull()
  })
})

describe('Dashboard: Zeitraum und Zahlungsmoral', () => {
  it('zählt Umsatz, Zahlungseingang und Angebote im Zeitraum und nichts für den Monteur', async () => {
    const b = await betriebAnlegen()
    const monteur = await kollegeAnlegen(b, 'monteur')
    const kunde = await kundeAnlegen(b.client)

    const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id, datum: '2026-03-10' }).select('id').single()
    await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Wände', einzelpreis_cents: 100000 })
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).error).toBeNull()
    expect((await b.client.from('zahlungen').insert({ rechnung_id: r.data!.id, datum: '2026-03-20', betrag_cents: 119000 })).error).toBeNull()
    // Entwürfe zählen nicht zum Umsatz.
    const entwurf = await b.client.from('rechnungen').insert({ kunde_id: kunde.id, datum: '2026-03-11' }).select('id').single()
    await b.client.from('rechnung_positionen').insert({ rechnung_id: entwurf.data!.id, kurztext: 'Decke', einzelpreis_cents: 70000 })

    const maerz = (await b.client.rpc('dashboard_zeitraum', { p_von: '2026-03-01', p_bis: '2026-03-31' })).data as Record<string, number>
    expect(maerz.umsatz_cents).toBe(100000)
    expect(maerz.zahlungseingang_cents).toBe(119000)
    const april = (await b.client.rpc('dashboard_zeitraum', { p_von: '2026-04-01', p_bis: '2026-04-30' })).data as Record<string, number>
    expect(april.umsatz_cents).toBe(0)
    expect(april.zahlungseingang_cents).toBe(0)

    const fuerMonteur = (await monteur.client.rpc('dashboard_zeitraum', { p_von: '2026-03-01', p_bis: '2026-03-31' })).data as Record<string, number>
    expect(fuerMonteur.umsatz_cents).toBe(0)
    expect(fuerMonteur.zahlungseingang_cents).toBe(0)

    const moral = (await b.client.rpc('zahlungsmoral', { p_monate: 60 })).data!
    expect(moral).toHaveLength(1)
    expect(moral[0]).toMatchObject({ kunde_id: kunde.id, rechnungen: 1, offen_cents: 0 })
    expect(Number(moral[0].tage_bis_zahlung)).toBe(10)
    expect((await monteur.client.rpc('zahlungsmoral')).data).toEqual([])
    expect((await anon().rpc('zahlungsmoral')).error).not.toBeNull()
    expect((await anon().rpc('dashboard_zeitraum', { p_von: '2026-03-01', p_bis: '2026-03-31' })).error).not.toBeNull()
  })
})

describe('Dashboard: Forderungen, Guthaben und Einbehalte getrennt', () => {
  it('zieht eine offene Gutschrift nicht von den Forderungen ab und führt den Einbehalt für sich', async () => {
    const b = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const fest = async (einbehalt: number) => {
      const r = await b.client.from('rechnungen').insert({ kunde_id: kunde.id, einbehalt_prozent: einbehalt }).select('id').single()
      await b.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Fassade', einzelpreis_cents: 100000 })
      expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).error).toBeNull()
      return r.data!.id
    }
    const mitEinbehalt = await fest(5)
    const ohne = await fest(0)
    // Einbehalt 5 % von 1.190,00 = 59,50: Die Forderung ist um den Einbehalt kleiner.
    const k1 = (await b.client.rpc('dashboard_kennzahlen')).data as Record<string, number>
    expect(k1.forderungen_offen_cents).toBe(119000 - 5950 + 119000)
    expect(k1.einbehalte_offen_cents).toBe(5950)
    expect(k1.guthaben_offen_cents).toBe(0)

    const gutschrift = (await b.client.rpc('gutschrift_erstellen', { p_rechnung_id: ohne })).data as string
    await b.client.from('rechnung_positionen').update({ menge: -0.1 }).eq('rechnung_id', gutschrift)
    expect((await b.client.rpc('rechnung_festschreiben', { p_rechnung_id: gutschrift })).error).toBeNull()
    const k2 = (await b.client.rpc('dashboard_kennzahlen')).data as Record<string, number>
    expect(k2.forderungen_offen_cents).toBe(k1.forderungen_offen_cents)
    expect(k2.guthaben_offen_cents).toBe(11900)

    expect((await b.client.rpc('gutschrift_verrechnen', { p_gutschrift_id: gutschrift })).data).toBe(11900)
    const k3 = (await b.client.rpc('dashboard_kennzahlen')).data as Record<string, number>
    expect(k3.forderungen_offen_cents).toBe(k1.forderungen_offen_cents - 11900)
    expect(k3.guthaben_offen_cents).toBe(0)
    expect(mitEinbehalt).toBeTruthy()
  })
})

describe('Kundenlink: Vorschau aus dem Büro', () => {
  it('zählt nur den Besuch des Kunden, nicht die Vorschau des eigenen Betriebs', async () => {
    const b = await betriebAnlegen()
    const fremd = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const angebot = await b.client.from('angebote').insert({ kunde_id: kunde.id, titel: 'Fassade' }).select('id').single()
    await b.client.from('angebot_positionen').insert({ angebot_id: angebot.data!.id, kurztext: 'Anstrich', einzelpreis_cents: 50000 })
    const token = (await b.client.rpc('angebot_versenden', { p_angebot_id: angebot.data!.id })).data as string
    expect(token).toBeTruthy()
    const stand = async () => (await b.client.from('portal_links').select('aufrufe, erstmals_geoeffnet_am').eq('angebot_id', angebot.data!.id).single()).data

    expect((await b.client.rpc('portal_ansicht', { p_token: token })).data).not.toBeNull()
    expect(await stand()).toEqual({ aufrufe: 0, erstmals_geoeffnet_am: null })

    // Ein angemeldeter Nutzer eines anderen Betriebs ist ein Besucher wie jeder andere.
    expect((await fremd.client.rpc('portal_ansicht', { p_token: token })).data).not.toBeNull()
    expect((await stand())?.aufrufe).toBe(1)
    expect((await anon().rpc('portal_ansicht', { p_token: token })).data).not.toBeNull()
    const danach = await stand()
    expect(danach?.aufrufe).toBe(2)
    expect(danach?.erstmals_geoeffnet_am).not.toBeNull()
  })

  it('funktioniert auch für Kunden, die selbst in einem anderen Betrieb bei Polier angemeldet sind', async () => {
    const b = await betriebAnlegen()
    const gast = await betriebAnlegen()
    const kunde = await kundeAnlegen(b.client)
    const angebot = await b.client.from('angebote').insert({ kunde_id: kunde.id, titel: 'Fassade' }).select('id').single()
    await b.client.from('angebot_positionen').insert({ angebot_id: angebot.data!.id, kurztext: 'Anstrich', einzelpreis_cents: 50000 })
    const token = (await b.client.rpc('angebot_versenden', { p_angebot_id: angebot.data!.id })).data as string

    expect((await gast.client.rpc('portal_ansicht', { p_token: token })).data).not.toBeNull()
    const annahme = await gast.client.rpc('portal_angebot_entscheiden', { p_token: token, p_annehmen: true, p_name: 'Petra Wagner', p_unterschrift: 'data:image/png;base64,iVBORw0KGgo=' })
    expect(annahme.error).toBeNull()
    const auftrag = await b.client.from('auftraege').select('id').eq('kunde_id', kunde.id).single()
    expect(auftrag.error).toBeNull()

    // Die Aktivitäten stehen beim Betrieb, ohne einen fremden Mitarbeiter als Urheber.
    const aktivitaeten = await b.client.from('aktivitaeten').select('art, erstellt_von').eq('angebot_id', angebot.data!.id).eq('art', 'portal')
    expect(aktivitaeten.data!.length).toBeGreaterThanOrEqual(2)
    expect(aktivitaeten.data!.every((a) => a.erstellt_von === null)).toBe(true)
    expect((await gast.client.from('aktivitaeten').select('id')).data).toEqual([])

    const bewertung = (await b.client.rpc('bewertung_anfragen', { p_kunde_id: kunde.id, p_auftrag_id: auftrag.data!.id })).data as string
    const abgabe = await gast.client.rpc('portal_bewertung_abgeben', { p_token: bewertung, p_sterne: 2, p_text: 'Farbe an der Leiste.' })
    expect(abgabe.error).toBeNull()
    expect((await b.client.from('aufgaben').select('id').eq('auftrag_id', auftrag.data!.id).eq('art', 'rueckruf')).data).toHaveLength(1)
  })
})
