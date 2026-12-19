import { beforeAll, describe, expect, it } from 'vitest'
import { admin, anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, nutzerAnlegen, sql, type TestBetrieb } from './helfer'

describe('Schema-Härtung', () => {
  it('hat RLS auf jeder Tabelle im Schema public', async () => {
    const ohne = await sql<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)
    expect(ohne.map((z) => z.relname)).toEqual([])
  })

  it('gibt anon keine Tabellenrechte', async () => {
    const rechte = await sql<{ table_name: string }>(`
      select distinct table_name from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'anon'`)
    expect(rechte.map((z) => z.table_name)).toEqual([])
  })

  it('lässt anon nur die Portal- und Buchungsfunktionen und die Abholung eines Mail-Laufs ausführen', async () => {
    const funktionen = await sql<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
      order by 1`)
    // Die Liste steht in intern.oeffentliche_funktionen; rechte_haerten gibt genau diese frei.
    const liste = await sql<{ name: string }>('select name from intern.oeffentliche_funktionen order by 1')
    expect(funktionen.map((z) => z.proname)).toEqual(liste.map((z) => z.name))
    expect(funktionen.map((z) => z.proname)).toContain('portal_ansicht')
    // mail_lauf_*: für die Serverfunktion, die automatische Mails verschickt. Ohne die Kennung eines Laufs geben sie nichts her.
    expect(funktionen.every((z) => /^(portal|buchung|mail_lauf)_/.test(z.proname))).toBe(true)
  })

  it('setzt search_path in jeder SECURITY-DEFINER-Funktion', async () => {
    const offen = await sql<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'intern') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)
    expect(offen.map((z) => z.proname)).toEqual([])
  })

  it('zeigt anon nichts über die REST-API', async () => {
    const antwort = await anon().from('kunden').select('id')
    expect(antwort.data ?? []).toEqual([])
  })
})

describe('Mandantentrennung', () => {
  let a: TestBetrieb
  let b: TestBetrieb
  let kundeB: { id: string }

  beforeAll(async () => {
    a = await betriebAnlegen()
    b = await betriebAnlegen()
    await kundeAnlegen(a.client, { nachname: 'Alpha' })
    kundeB = await kundeAnlegen(b.client, { nachname: 'Beta' })
  })

  it('zeigt nur die eigenen Kunden', async () => {
    const { data } = await a.client.from('kunden').select('nachname')
    expect(data?.map((k) => k.nachname)).toEqual(['Alpha'])
  })

  it('lässt fremde Datensätze weder lesen noch ändern noch löschen', async () => {
    const lesen = await a.client.from('kunden').select('id').eq('id', kundeB.id)
    expect(lesen.data).toEqual([])
    const aendern = await a.client.from('kunden').update({ nachname: 'Gekapert' }).eq('id', kundeB.id).select()
    expect(aendern.data).toEqual([])
    const loeschen = await a.client.from('kunden').delete().eq('id', kundeB.id).select()
    expect(loeschen.data).toEqual([])
    const nochDa = await b.client.from('kunden').select('nachname').eq('id', kundeB.id).single()
    expect(nochDa.data?.nachname).toBe('Beta')
  })

  it('verhindert das Anlegen unter fremder betrieb_id', async () => {
    const antwort = await a.client.from('kunden').insert({ nachname: 'Fremd', betrieb_id: b.betriebId })
    expect(fehlerVon(antwort)).toMatch(/row-level security/)
  })

  it('verhindert Verweise auf Datensätze fremder Betriebe', async () => {
    // Ohne den zusammengesetzten Fremdschlüssel könnte A ein Angebot auf den
    // Kunden von B ausstellen und beim Festschreiben dessen Adresse abgreifen.
    const antwort = await a.client.from('angebote').insert({ kunde_id: kundeB.id, titel: 'Zugriffsversuch' })
    expect(fehlerVon(antwort)).toMatch(/foreign key/)
  })

  it('lässt fremde Fachfunktionen ins Leere laufen', async () => {
    const angebotB = await b.client.from('angebote').insert({ kunde_id: kundeB.id, titel: 'Fassade' }).select('id').single()
    const annehmen = await a.client.rpc('angebot_annehmen', { p_angebot_id: angebotB.data!.id })
    expect(fehlerVon(annehmen)).toMatch(/nicht gefunden/)
    const versenden = await a.client.rpc('angebot_versenden', { p_angebot_id: angebotB.data!.id })
    expect(fehlerVon(versenden)).toMatch(/nicht gefunden/)
  })

  it('lässt den Betriebswechsel über die API nicht zu', async () => {
    const antwort = await a.client.from('mitarbeiter').update({ betrieb_id: b.betriebId }).eq('id', a.mitarbeiterId)
    expect(antwort.error).not.toBeNull()
  })
})

describe('Rollen', () => {
  let chef: TestBetrieb
  let buero: TestBetrieb
  let monteur: TestBetrieb

  beforeAll(async () => {
    chef = await betriebAnlegen()
    buero = await kollegeAnlegen(chef, 'buero')
    monteur = await kollegeAnlegen(chef, 'monteur')
    const kunde = await kundeAnlegen(chef.client)
    await chef.client.from('angebote').insert({ kunde_id: kunde.id, titel: 'Treppenhaus' })
  })

  it('verknüpft eingeladene Kollegen mit dem Betrieb', async () => {
    const { data } = await monteur.client.rpc('mein_kontext')
    const kontext = data as { mitarbeiter: { rolle: string }; betrieb: { id: string } }
    expect(kontext.mitarbeiter.rolle).toBe('monteur')
    expect(kontext.betrieb.id).toBe(chef.betriebId)
  })

  it('zeigt dem Monteur Kunden, aber keine Angebote, Rechnungen oder Katalogpreise', async () => {
    expect((await monteur.client.from('kunden').select('id')).data).toHaveLength(1)
    expect((await monteur.client.from('angebote').select('id')).data).toEqual([])
    expect((await monteur.client.from('rechnungen').select('id')).data).toEqual([])
    expect((await monteur.client.from('katalog').select('id')).data).toEqual([])
    expect((await buero.client.from('angebote').select('id')).data).toHaveLength(1)
  })

  it('lässt den Monteur keine Kunden anlegen', async () => {
    const antwort = await monteur.client.from('kunden').insert({ nachname: 'Heimlich' })
    expect(fehlerVon(antwort)).toMatch(/row-level security/)
  })

  it('verhindert, dass sich jemand selbst hochstuft', async () => {
    for (const person of [monteur, buero]) {
      const antwort = await person.client.from('mitarbeiter').update({ rolle: 'admin' }).eq('id', person.mitarbeiterId).select()
      expect(antwort.data ?? []).toEqual([])
    }
    const { data } = await chef.client.from('mitarbeiter').select('rolle').eq('id', monteur.mitarbeiterId).single()
    expect(data?.rolle).toBe('monteur')
  })

  it('schützt den letzten Admin', async () => {
    const herabstufen = await chef.client.from('mitarbeiter').update({ rolle: 'buero' }).eq('id', chef.mitarbeiterId)
    expect(fehlerVon(herabstufen)).toMatch(/letzte Admin/)
    const deaktivieren = await chef.client.from('mitarbeiter').update({ aktiv: false }).eq('id', chef.mitarbeiterId)
    expect(fehlerVon(deaktivieren)).toMatch(/letzte Admin/)
  })

  it('lässt Monteure nur die eigenen Zeiten sehen und buchen', async () => {
    const eigene = await monteur.client.from('zeiten').insert({ beginn: '2026-11-02T07:00:00Z', ende: '2026-11-02T15:30:00Z', pause_minuten: 30 }).select().single()
    expect(eigene.error).toBeNull()
    expect(eigene.data?.minuten).toBe(480)
    const fremde = await monteur.client.from('zeiten').insert({ mitarbeiter_id: chef.mitarbeiterId, beginn: '2026-11-02T07:00:00Z', ende: '2026-11-02T08:00:00Z' })
    expect(fehlerVon(fremde)).toMatch(/row-level security/)
    await chef.client.from('zeiten').insert({ beginn: '2026-11-03T07:00:00Z', ende: '2026-11-03T09:00:00Z' })
    expect((await monteur.client.from('zeiten').select('id')).data).toHaveLength(1)
    expect((await buero.client.from('zeiten').select('id')).data).toHaveLength(2)
  })

  it('lässt Monteure im Bautagebuch nur eigene Einträge ändern, Mängel aber abhaken', async () => {
    const kunde = (await chef.client.from('kunden').select('id').limit(1).single()).data!
    const auftrag = await chef.client.from('auftraege').insert({ kunde_id: kunde.id, titel: 'Treppenhaus' }).select('id').single()
    const vomBuero = await buero.client.from('bautagebuch').insert({ auftrag_id: auftrag.data!.id, text: 'Gerüst steht.' }).select('id').single()
    const vomMonteur = await monteur.client.from('bautagebuch').insert({ auftrag_id: auftrag.data!.id, text: '2. OG gestrichen.' }).select('id').single()
    expect(vomMonteur.error).toBeNull()

    expect((await monteur.client.from('bautagebuch').update({ text: 'Überschrieben' }).eq('id', vomBuero.data!.id).select()).data).toEqual([])
    expect((await monteur.client.from('bautagebuch').delete().eq('id', vomBuero.data!.id).select()).data).toEqual([])
    expect((await monteur.client.from('bautagebuch').update({ text: '2. und 3. OG gestrichen.' }).eq('id', vomMonteur.data!.id).select()).data).toHaveLength(1)
    // Niemand trägt im Namen eines Kollegen ein.
    const gefaelscht = await monteur.client.from('bautagebuch').insert({ auftrag_id: auftrag.data!.id, text: 'Angeblich vom Chef', erstellt_von: chef.mitarbeiterId })
    expect(fehlerVon(gefaelscht)).toMatch(/row-level security/)

    const mangel = await buero.client.from('maengel').insert({ auftrag_id: auftrag.data!.id, titel: 'Farbnase am Geländer' }).select('id').single()
    expect((await monteur.client.from('maengel').update({ behoben_am: '2026-12-01' }).eq('id', mangel.data!.id).select()).data).toHaveLength(1)
    expect((await monteur.client.from('maengel').delete().eq('id', mangel.data!.id).select()).data).toEqual([])
  })

  it('löscht keinen Mitarbeiter, für den Zeiten gebucht sind', async () => {
    const antwort = await chef.client.from('mitarbeiter').delete().eq('id', monteur.mitarbeiterId)
    expect(fehlerVon(antwort)).toMatch(/zeiten_mitarbeiter_fkey/)
  })

  it('erlaubt nur eine laufende Stempeluhr je Person', async () => {
    const erste = await monteur.client.from('zeiten').insert({ beginn: new Date().toISOString() })
    expect(erste.error).toBeNull()
    const zweite = await monteur.client.from('zeiten').insert({ beginn: new Date().toISOString() })
    expect(fehlerVon(zweite)).toMatch(/zeiten_eine_laufende_uhr/)
  })
})

describe('Registrierung und Lesemodus', () => {
  it('liefert ohne Betrieb keinen Kontext und legt genau einen Betrieb an', async () => {
    const nutzer = await nutzerAnlegen()
    expect((await nutzer.client.rpc('mein_kontext')).data).toBeNull()
    const erster = await nutzer.client.rpc('betrieb_anlegen', { p_name: 'Elektro Blitz', p_gewerk: 'elektro', p_vorname: 'Eva' })
    expect(erster.error).toBeNull()
    const zweiter = await nutzer.client.rpc('betrieb_anlegen', { p_name: 'Zweitbetrieb', p_gewerk: 'shk', p_vorname: 'Eva' })
    expect(fehlerVon(zweiter)).toMatch(/bereits zu einem Betrieb/)
    const kontext = (await nutzer.client.rpc('mein_kontext')).data as { abo: { status: string; schreibbar: boolean }; mitarbeiter: { rolle: string } }
    expect(kontext.abo.status).toBe('test')
    expect(kontext.abo.schreibbar).toBe(true)
    expect(kontext.mitarbeiter.rolle).toBe('admin')
  })

  it('startet den Test mit 30 Tagen', async () => {
    const betrieb = await betriebAnlegen()
    const { data } = await betrieb.client.from('abos').select('test_endet_am').single()
    const tage = (new Date(data!.test_endet_am).getTime() - Date.now()) / 86_400_000
    expect(tage).toBeGreaterThan(29.9)
    expect(tage).toBeLessThanOrEqual(30)
  })

  it('lässt das Abo nicht über die API ändern', async () => {
    const betrieb = await betriebAnlegen()
    const antwort = await betrieb.client.from('abos').update({ status: 'aktiv', test_endet_am: '2099-01-01' }).eq('betrieb_id', betrieb.betriebId).select()
    expect(antwort.data ?? []).toEqual([])
    const { data } = await betrieb.client.from('abos').select('status').single()
    expect(data?.status).toBe('test')
  })

  it('schaltet nach Testende in den Lesemodus: lesen ja, schreiben nein', async () => {
    const betrieb = await betriebAnlegen()
    const kunde = await kundeAnlegen(betrieb.client)
    const angebot = await betrieb.client.from('angebote').insert({ kunde_id: kunde.id, titel: 'Vor dem Testende' }).select('id').single()
    await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [betrieb.betriebId])

    expect((await betrieb.client.from('kunden').select('id')).data).toHaveLength(1)
    const kontext = (await betrieb.client.rpc('mein_kontext')).data as { abo: { schreibbar: boolean } }
    expect(kontext.abo.schreibbar).toBe(false)

    expect(fehlerVon(await betrieb.client.from('kunden').insert({ nachname: 'Neu' }))).toMatch(/row-level security/)
    expect((await betrieb.client.from('kunden').update({ nachname: 'Geändert' }).eq('id', kunde.id).select()).data).toEqual([])
    expect((await betrieb.client.from('kunden').delete().eq('id', kunde.id).select()).data).toEqual([])
    expect(fehlerVon(await betrieb.client.rpc('angebot_versenden', { p_angebot_id: angebot.data!.id }))).toMatch(/Lesemodus/)

    // Mit Abo geht es an derselben Stelle weiter.
    await sql(`update public.abos set status = 'aktiv' where betrieb_id = $1`, [betrieb.betriebId])
    expect((await betrieb.client.from('kunden').insert({ nachname: 'Wieder da' })).error).toBeNull()
  })

  it('lässt eine laufende Stempeluhr auch im Lesemodus stoppen', async () => {
    const betrieb = await betriebAnlegen()
    const uhr = await betrieb.client.from('zeiten').insert({ beginn: new Date(Date.now() - 3_600_000).toISOString() }).select('id').single()
    await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [betrieb.betriebId])
    const stopp = await betrieb.client.from('zeiten').update({ ende: new Date().toISOString() }).eq('id', uhr.data!.id).select('minuten')
    expect(stopp.data?.[0].minuten).toBe(60)
    // Danach ist der Eintrag wie alles andere gesperrt, neue Uhren gibt es nicht.
    expect((await betrieb.client.from('zeiten').update({ pause_minuten: 30 }).eq('id', uhr.data!.id).select()).data).toEqual([])
    expect(fehlerVon(await betrieb.client.from('zeiten').insert({ beginn: new Date().toISOString() }))).toMatch(/row-level security/)
  })

  it('lässt Nummernkreise nur vorwärts stellen und beachtet den eingestellten Start', async () => {
    const betrieb = await betriebAnlegen()
    const vor = await betrieb.client.from('nummernkreise').update({ naechste: 147, praefix: 'R' }).eq('art', 'rechnung').select('naechste')
    expect(vor.data?.[0].naechste).toBe(147)
    expect(fehlerVon(await betrieb.client.from('nummernkreise').update({ naechste: 5 }).eq('art', 'rechnung'))).toMatch(/nur erhöhen/)
    const kunde = await kundeAnlegen(betrieb.client)
    const r = await betrieb.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
    await betrieb.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Anfahrt', einzelpreis_cents: 4500 })
    const nummer = await betrieb.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })
    expect(nummer.data).toBe(`R-${new Date().getFullYear()}-0147`)
  })

  it('löscht einen Betrieb mit allen Daten restlos (Kontolöschung)', async () => {
    const betrieb = await betriebAnlegen()
    const kunde = await kundeAnlegen(betrieb.client)
    const angebot = await betrieb.client.from('angebote').insert({ kunde_id: kunde.id, titel: 'Flur' }).select('id').single()
    await betrieb.client.from('angebot_positionen').insert({ angebot_id: angebot.data!.id, kurztext: 'Streichen', einzelpreis_cents: 50000 })
    const auftragId = (await betrieb.client.rpc('angebot_annehmen', { p_angebot_id: angebot.data!.id })).data!
    const rechnungId = (await betrieb.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId })).data!
    await betrieb.client.rpc('rechnung_festschreiben', { p_rechnung_id: rechnungId })
    await betrieb.client.from('zahlungen').insert({ rechnung_id: rechnungId, betrag_cents: 10000 })
    await betrieb.client.rpc('rechnung_stornieren', { p_rechnung_id: rechnungId })
    await betrieb.client.from('zeiten').insert({ auftrag_id: auftragId, beginn: '2026-11-02T07:00:00Z', ende: '2026-11-02T15:00:00Z' })

    const geloescht = await admin.from('betriebe').delete().eq('id', betrieb.betriebId).select('id')
    expect(geloescht.error).toBeNull()
    expect(geloescht.data).toHaveLength(1)
    const reste = await sql<{ n: number }>(
      `select (select count(*) from public.rechnungen where betrieb_id = $1) + (select count(*) from public.kunden where betrieb_id = $1)
            + (select count(*) from public.zahlungen where betrieb_id = $1) + (select count(*) from public.protokoll where betrieb_id = $1) as n`,
      [betrieb.betriebId],
    )
    expect(Number(reste[0].n)).toBe(0)
  })
})
