import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, nutzerAnlegen, sql, type TestBetrieb } from './helfer'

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

  it('lässt anon nur die Portal-Funktionen ausführen', async () => {
    const funktionen = await sql<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
      order by 1`)
    expect(funktionen.map((z) => z.proname)).toEqual(['portal_angebot_entscheiden', 'portal_ansicht'])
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
})
