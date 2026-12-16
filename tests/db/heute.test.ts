import { beforeAll, describe, expect, it } from 'vitest'
import { betriebAnlegen, inZeitzone, kundeAnlegen, sql, type Client, type TestBetrieb } from './helfer'

// „Heute“ ist der Tag in Deutschland. Die Datenbank läuft in UTC, und wer die API
// aufruft, kann seiner Anfrage eine eigene Zeitzone mitgeben. Beides darf nicht
// bestimmen, welches Datum auf einer Rechnung steht.
//
// Die zwei Zonen liegen so weit auseinander, dass zu jeder Uhrzeit mindestens
// eine von ihnen einen anderen Kalendertag hat als Deutschland.

const ZONEN = ['Pacific/Kiritimati', 'Etc/GMT+12'] as const
const tagIn = (zone: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date())
const heuteBerlin = () => tagIn('Europe/Berlin')

describe('Tagesdatum nach deutscher Zeit', () => {
  let chef: TestBetrieb
  let kunde: string
  const clients = {} as Record<(typeof ZONEN)[number], Client>

  beforeAll(async () => {
    chef = await betriebAnlegen()
    kunde = (await kundeAnlegen(chef.client)).id
    for (const zone of ZONEN) clients[zone] = await inZeitzone(chef, zone)
  })

  it('prüft wirklich etwas: Eine der beiden Zonen hat gerade einen anderen Tag, und die API übernimmt die Zone', async () => {
    expect(ZONEN.some((zone) => tagIn(zone) !== heuteBerlin())).toBe(true)
    const k = await clients['Pacific/Kiritimati'].from('kunden').select('erstellt_am').eq('id', kunde).single()
    expect(k.error).toBeNull()
    expect(k.data!.erstellt_am).toMatch(/\+14:00$/)
  })

  describe.each(ZONEN)('Anfrage in der Zone %s', (zone) => {
    it('Vorgaben für Datumsfelder nehmen den Tag in Deutschland', async () => {
      const client = clients[zone]
      const angebot = await client.from('angebote').insert({ kunde_id: kunde, titel: 'Flur streichen' }).select('datum').single()
      expect(angebot.error).toBeNull()
      expect(angebot.data!.datum).toBe(heuteBerlin())
      const aufgabe = await client.from('aufgaben').insert({ titel: 'Rückruf' }).select('faellig_am').single()
      expect(aufgabe.error).toBeNull()
      expect(aufgabe.data!.faellig_am).toBe(heuteBerlin())
    })

    it('die Stornorechnung trägt das Datum von heute in Deutschland', async () => {
      const client = clients[zone]
      const r = await client.from('rechnungen').insert({ kunde_id: kunde }).select('id, datum').single()
      expect(r.error).toBeNull()
      expect(r.data!.datum).toBe(heuteBerlin())
      await client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Malerarbeiten', einzelpreis_cents: 10000 })
      expect((await client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).error).toBeNull()
      const storno = await client.rpc('rechnung_stornieren', { p_rechnung_id: r.data!.id })
      expect(storno.error).toBeNull()
      const zeile = await client.from('rechnungen').select('datum, nummer').eq('storno_von_id', r.data!.id).single()
      expect(zeile.error).toBeNull()
      expect(zeile.data!.datum).toBe(heuteBerlin())
      // Die Nummer kommt aus dem Kreis des Jahres, das in Deutschland gerade läuft.
      expect(zeile.data!.nummer).toContain(heuteBerlin().slice(0, 4))
    })

    it('ein abgeschlossener Auftrag bekommt den Tag in Deutschland', async () => {
      const client = clients[zone]
      const auftrag = await client.from('auftraege').insert({ kunde_id: kunde, titel: 'Wohnung streichen' }).select('id').single()
      expect(auftrag.error).toBeNull()
      const fertig = await client.from('auftraege').update({ status: 'abgeschlossen' }).eq('id', auftrag.data!.id).select('abgeschlossen_am').single()
      expect(fertig.error).toBeNull()
      expect(fertig.data!.abgeschlossen_am).toBe(heuteBerlin())
    })

    it('die Mahnung rechnet Fälligkeit und Frist ab heute in Deutschland', async () => {
      const client = clients[zone]
      const r = await client.from('rechnungen').insert({ kunde_id: kunde, datum: '2026-01-10', zahlungsziel_tage: 7 }).select('id').single()
      expect(r.error).toBeNull()
      await client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Malerarbeiten', einzelpreis_cents: 10000 })
      expect((await client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })).error).toBeNull()
      const mahnung = await client.rpc('mahnung_erstellen', { p_rechnung_id: r.data!.id, p_frist_tage: 7 })
      expect(mahnung.error).toBeNull()
      const frist = new Date(`${heuteBerlin()}T12:00:00Z`)
      frist.setUTCDate(frist.getUTCDate() + 7)
      expect(mahnung.data!.datum).toBe(heuteBerlin())
      expect(mahnung.data!.frist).toBe(frist.toISOString().slice(0, 10))
    })
  })

  describe('Regel für alles, was noch kommt', () => {
    it('keine Vorgabe einer Spalte hängt an der Zeitzone der Sitzung', async () => {
      const spalten = await sql<{ spalte: string }>(
        `select c.table_name || '.' || c.column_name as spalte
           from information_schema.columns c
          where c.table_schema in ('public', 'intern')
            and c.column_default ~* '(current_date|current_time|localtime|now\\(\\)\\)?::date)'
            and c.column_default !~* 'Europe/Berlin'`,
      )
      expect(spalten.map((s) => s.spalte)).toEqual([])
    })

    it('jede Funktion, die mit dem Tagesdatum rechnet, legt die deutsche Zeit selbst fest', async () => {
      const funktionen = await sql<{ funktion: string }>(
        `select p.oid::regprocedure::text as funktion
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where n.nspname in ('public', 'intern')
            and (p.prosrc ~* '(current_date|current_time|localtime)'
              or pg_get_function_arguments(p.oid) ~* '(current_date|current_time|localtime)')
            and not coalesce(p.proconfig, '{}') @> array['TimeZone=Europe/Berlin']
          order by 1`,
      )
      expect(funktionen.map((f) => f.funktion)).toEqual([])
    })
  })
})
