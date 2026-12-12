import { beforeAll, describe, expect, it } from 'vitest'
import { anon, betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type Client, type TestBetrieb } from './helfer'

// Auswertung: Verlauf je Monat, Umsatz je Kunde, Stunden je Mitarbeiter.
// Ein Betrieb mit bekannten Zahlen im März und April 2026, daneben ein fremder.

/** Festgeschriebene Rechnung über einen Nettobetrag, 19 % Umsatzsteuer. */
async function rechnung(client: Client, kundeId: string, datum: string, nettoCents: number) {
  const r = await client.from('rechnungen').insert({ kunde_id: kundeId, datum }).select('id').single()
  if (r.error) throw r.error
  const p = await client.from('rechnung_positionen').insert({ rechnung_id: r.data.id, kurztext: 'Malerarbeiten', einzelpreis_cents: nettoCents })
  if (p.error) throw p.error
  const fest = await client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data.id })
  if (fest.error) throw fest.error
  return r.data.id
}

const heuteBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())

describe('Auswertung', () => {
  let chef: TestBetrieb
  let buero: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let wagner: string
  let albrecht: string
  let altlast: string
  let storniert: string
  let ohneAlles: string
  let auftragId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    buero = await kollegeAnlegen(chef, 'buero')
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()

    wagner = (await kundeAnlegen(chef.client, { nachname: 'Wagner' })).id
    albrecht = (await kundeAnlegen(chef.client, { vorname: 'Jens', nachname: 'Albrecht' })).id
    altlast = (await kundeAnlegen(chef.client, { vorname: 'Olga', nachname: 'Altlast' })).id
    storniert = (await kundeAnlegen(chef.client, { vorname: 'Sven', nachname: 'Storno' })).id
    ohneAlles = (await kundeAnlegen(chef.client, { vorname: 'Nora', nachname: 'Niemand' })).id

    // Wagner: 1.000 € netto im März, im April voll bezahlt.
    const r1 = await rechnung(chef.client, wagner, '2026-03-10', 100000)
    expect((await chef.client.from('zahlungen').insert({ rechnung_id: r1, datum: '2026-04-02', betrag_cents: 119000 })).error).toBeNull()
    // Albrecht: 500 € netto im März, 200 € angezahlt.
    const r2 = await rechnung(chef.client, albrecht, '2026-03-24', 50000)
    expect((await chef.client.from('zahlungen').insert({ rechnung_id: r2, datum: '2026-03-30', betrag_cents: 20000 })).error).toBeNull()
    // Altlast: Rechnung aus dem Vorjahr, nie bezahlt.
    await rechnung(chef.client, altlast, '2025-11-05', 30000)
    // Storno: Rechnung im Februar, gleich wieder storniert.
    const r4 = await rechnung(chef.client, storniert, '2026-02-12', 40000)
    expect((await chef.client.rpc('rechnung_stornieren', { p_rechnung_id: r4 })).error).toBeNull()
    // Ein Entwurf zählt nirgends.
    const entwurf = await chef.client.from('rechnungen').insert({ kunde_id: wagner, datum: '2026-03-11' }).select('id').single()
    await chef.client.from('rechnung_positionen').insert({ rechnung_id: entwurf.data!.id, kurztext: 'Decke', einzelpreis_cents: 70000 })

    // Lieferantenrechnung im März.
    expect(
      (await buero.client.from('eingangsrechnungen').insert({ lieferant_name: 'Farben Großhandel', netto_cents: 12000, ust_cents: 2280, brutto_cents: 14280, rechnungsdatum: '2026-03-15' })).error,
    ).toBeNull()

    // Zeiten des Monteurs: Montag 8 Std auf dem Auftrag, Dienstag 4 Std ohne, dazu eine laufende Stempelung.
    const auftrag = await chef.client.from('auftraege').insert({ kunde_id: wagner, titel: 'Wohnung streichen' }).select('id').single()
    if (auftrag.error) throw auftrag.error
    auftragId = auftrag.data.id
    const mitAuftrag = await monteur.client.from('zeiten').insert({ auftrag_id: auftragId, beginn: '2026-03-02T07:00:00Z', ende: '2026-03-02T15:00:00Z' }).select('id').single()
    expect(mitAuftrag.error).toBeNull()
    expect((await monteur.client.from('zeiten').insert({ beginn: '2026-03-03T07:00:00Z', ende: '2026-03-03T11:00:00Z' })).error).toBeNull()
    expect((await monteur.client.from('zeiten').insert({ beginn: '2026-03-04T07:00:00Z' })).error).toBeNull()
    expect((await chef.client.from('zeiten').update({ status: 'freigegeben' }).eq('id', mitAuftrag.data!.id)).error).toBeNull()

    // Abwesenheiten des Monteurs auf der Plantafel.
    const abwesend = async (art: 'urlaub' | 'krankheit', beginn: string, ende: string) => {
      const t = await chef.client.from('termine').insert({ titel: art, art, beginn, ende, ganztaegig: true }).select('id').single()
      if (t.error) throw t.error
      const z = await chef.client.from('termin_mitarbeiter').insert({ termin_id: t.data.id, mitarbeiter_id: monteur.mitarbeiterId })
      if (z.error) throw z.error
    }
    await abwesend('urlaub', '2026-03-08T23:00:00Z', '2026-03-13T22:59:00Z') // Montag bis Freitag
    await abwesend('urlaub', '2026-03-19T23:00:00Z', '2026-03-23T22:59:00Z') // Freitag bis Montag: zwei Werktage
    await abwesend('krankheit', '2026-03-30T22:00:00Z', '2026-04-01T21:59:00Z') // Dienstag und Mittwoch über den Monatswechsel

    // Der fremde Betrieb hat eigene Zahlen im selben Zeitraum.
    const fremdKunde = await kundeAnlegen(fremd.client, { nachname: 'Fremd' })
    await rechnung(fremd.client, fremdKunde.id, '2026-03-12', 900000)
    await fremd.client.from('zeiten').insert({ beginn: '2026-03-02T07:00:00Z', ende: '2026-03-02T17:00:00Z' })
  })

  describe('Rechte', () => {
    it('gibt dem Monteur und Fremden ohne Anmeldung nichts', async () => {
      expect(fehlerVon(await monteur.client.rpc('auswertung_monate', { p_von: '2026-01-01', p_bis: '2026-06-30' }))).toMatch(/Keine Berechtigung/)
      expect(fehlerVon(await monteur.client.rpc('auswertung_kunden'))).toMatch(/Keine Berechtigung/)
      expect(fehlerVon(await monteur.client.rpc('auswertung_stunden'))).toMatch(/Keine Berechtigung/)
      expect((await anon().rpc('auswertung_monate', { p_von: '2026-01-01', p_bis: '2026-06-30' })).error).not.toBeNull()
      expect((await anon().rpc('auswertung_kunden')).error).not.toBeNull()
      expect((await anon().rpc('auswertung_stunden')).error).not.toBeNull()
    })

    it('laufen mit den Rechten des Aufrufers', async () => {
      const rechte = await sql<{ proname: string; prosecdef: boolean }>(
        `select proname, prosecdef from pg_proc where pronamespace = 'public'::regnamespace and proname in ('auswertung_monate', 'auswertung_kunden', 'auswertung_stunden') order by proname`,
      )
      expect(rechte).toEqual([
        { proname: 'auswertung_kunden', prosecdef: false },
        { proname: 'auswertung_monate', prosecdef: false },
        { proname: 'auswertung_stunden', prosecdef: false },
      ])
    })
  })

  describe('Verlauf je Monat', () => {
    it('liefert jeden Monat des Zeitraums, auch leere', async () => {
      const antwort = await buero.client.rpc('auswertung_monate', { p_von: '2026-01-15', p_bis: '2026-06-02' })
      expect(antwort.error).toBeNull()
      expect(antwort.data!.map((z) => z.monat)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01'])
      expect(antwort.data![4]).toEqual({ monat: '2026-05-01', umsatz_cents: 0, auftragseingang_cents: 0, zahlungseingang_cents: 0, kosten_cents: 0, arbeitsminuten: 0 })
    })

    it('ordnet Umsatz, Zahlungen, Kosten und Stunden ihrem Monat zu', async () => {
      const { data } = await buero.client.rpc('auswertung_monate', { p_von: '2026-01-01', p_bis: '2026-06-30' })
      const monat = (m: string) => data!.find((z) => z.monat === m)!
      // Februar: die stornierte Rechnung steht mit ihrem Datum im Umsatz, das Storno trägt das Datum von heute.
      expect(monat('2026-02-01').umsatz_cents).toBe(40000)
      // März: 1.000 € + 500 € Umsatz, 200 € Anzahlung, 120 € Material, 8 + 4 Stunden. Der Entwurf fehlt.
      expect(monat('2026-03-01')).toEqual({ monat: '2026-03-01', umsatz_cents: 150000, auftragseingang_cents: 0, zahlungseingang_cents: 20000, kosten_cents: 12000, arbeitsminuten: 720 })
      // April: nur der Zahlungseingang von Wagner.
      expect(monat('2026-04-01')).toEqual({ monat: '2026-04-01', umsatz_cents: 0, auftragseingang_cents: 0, zahlungseingang_cents: 119000, kosten_cents: 0, arbeitsminuten: 0 })
    })

    it('zählt den Auftragseingang am Tag der Annahme und das Storno am Tag des Stornos', async () => {
      const a = await buero.client.from('angebote').insert({ kunde_id: albrecht, titel: 'Fassade streichen' }).select('id').single()
      await buero.client.from('angebot_positionen').insert({ angebot_id: a.data!.id, kurztext: 'Anstrich', menge: 10, einheit: 'm²', einzelpreis_cents: 1500 })
      expect((await buero.client.rpc('angebot_versenden', { p_angebot_id: a.data!.id })).error).toBeNull()
      expect((await buero.client.rpc('angebot_annehmen', { p_angebot_id: a.data!.id })).error).toBeNull()

      const heute = heuteBerlin()
      const { data } = await buero.client.rpc('auswertung_monate', { p_von: heute, p_bis: heute })
      expect(data).toHaveLength(1)
      expect(data![0]).toMatchObject({ monat: `${heute.slice(0, 7)}-01`, auftragseingang_cents: 15000, umsatz_cents: -40000 })
    })

    it('weist unbrauchbare Zeiträume ab', async () => {
      expect(fehlerVon(await buero.client.rpc('auswertung_monate', { p_von: '2026-06-01', p_bis: '2026-05-31' }))).toMatch(/Zeitraum passt nicht/)
      expect(fehlerVon(await buero.client.rpc('auswertung_monate', { p_von: '2010-01-01', p_bis: '2026-12-31' }))).toMatch(/Zeitraum passt nicht/)
    })

    it('zeigt dem fremden Betrieb nur dessen Zahlen', async () => {
      const { data } = await fremd.client.rpc('auswertung_monate', { p_von: '2026-03-01', p_bis: '2026-03-31' })
      expect(data).toEqual([{ monat: '2026-03-01', umsatz_cents: 900000, auftragseingang_cents: 0, zahlungseingang_cents: 0, kosten_cents: 0, arbeitsminuten: 600 }])
    })
  })

  describe('Umsatz je Kunde', () => {
    it('sortiert nach Umsatz und nennt, was heute offen ist', async () => {
      const antwort = await buero.client.rpc('auswertung_kunden', { p_von: '2026-03-01', p_bis: '2026-03-31' })
      expect(antwort.error).toBeNull()
      expect(antwort.data!.map((z) => z.kunde_id)).toEqual([wagner, albrecht, altlast])
      expect(antwort.data![0]).toMatchObject({ name: 'Petra Wagner', umsatz_cents: 100000, rechnungen: 1, offen_cents: 0, letzte_rechnung: '2026-03-10' })
      expect(antwort.data![0].nummer).toBeTruthy()
      // 595 € brutto, 200 € bezahlt.
      expect(antwort.data![1]).toMatchObject({ umsatz_cents: 50000, rechnungen: 1, offen_cents: 39500, letzte_rechnung: '2026-03-24' })
      // Kein Umsatz im März, aber die alte Rechnung ist offen: 357 € brutto.
      expect(antwort.data![2]).toMatchObject({ umsatz_cents: 0, rechnungen: 0, offen_cents: 35700, letzte_rechnung: null })
    })

    it('lässt Kunden ohne Umsatz, Auftrag und offene Rechnung weg', async () => {
      const april = await buero.client.rpc('auswertung_kunden', { p_von: '2026-04-01', p_bis: '2026-04-30' })
      // Wagner hat im April gezahlt, aber nichts Neues bekommen.
      expect(april.data!.map((z) => z.kunde_id).sort()).toEqual([albrecht, altlast].sort())
      const alles = await buero.client.rpc('auswertung_kunden')
      const ids = alles.data!.map((z) => z.kunde_id)
      expect(ids).not.toContain(ohneAlles)
      // Rechnung und Storno heben sich auf: kein Umsatz, keine Rechnung, nichts offen.
      expect(ids).not.toContain(storniert)
      expect(alles.data!.find((z) => z.kunde_id === wagner)).toMatchObject({ umsatz_cents: 100000, rechnungen: 1, auftraege: 1 })
      expect(alles.data!.find((z) => z.kunde_id === altlast)).toMatchObject({ umsatz_cents: 30000, rechnungen: 1, offen_cents: 35700 })
    })

    it('zeigt dem fremden Betrieb nur dessen Kunden', async () => {
      const { data } = await fremd.client.rpc('auswertung_kunden')
      expect(data).toHaveLength(1)
      expect(data![0]).toMatchObject({ umsatz_cents: 900000, rechnungen: 1 })
    })
  })

  describe('Stunden je Mitarbeiter', () => {
    it('rechnet Stunden, Anteil auf Aufträgen und Freigabe', async () => {
      const antwort = await buero.client.rpc('auswertung_stunden', { p_von: '2026-03-01', p_bis: '2026-03-31' })
      expect(antwort.error).toBeNull()
      // Wer am meisten gebucht hat, steht oben; die laufende Stempelung zählt nicht.
      expect(antwort.data![0]).toMatchObject({
        mitarbeiter_id: monteur.mitarbeiterId,
        aktiv: true,
        minuten: 720,
        minuten_auftrag: 480,
        minuten_freigegeben: 480,
        arbeitstage: 2,
      })
      // Aktive Kollegen ohne Buchung stehen mit null in der Liste.
      const ids = antwort.data!.map((z) => z.mitarbeiter_id)
      expect(ids).toContain(chef.mitarbeiterId)
      expect(ids).toContain(buero.mitarbeiterId)
      expect(antwort.data!.find((z) => z.mitarbeiter_id === chef.mitarbeiterId)).toMatchObject({ minuten: 0, arbeitstage: 0, urlaubstage: 0, krankheitstage: 0 })
    })

    it('zählt Urlaub und Krankheit von Montag bis Freitag und nur im Zeitraum', async () => {
      const zeile = async (von: string | null, bis: string | null) => {
        const { data, error } = await buero.client.rpc('auswertung_stunden', { p_von: von ?? undefined, p_bis: bis ?? undefined })
        expect(error).toBeNull()
        return data!.find((z) => z.mitarbeiter_id === monteur.mitarbeiterId)!
      }
      // März: 5 Tage + Freitag und Montag um das Wochenende, krank am 31.
      expect(await zeile('2026-03-01', '2026-03-31')).toMatchObject({ urlaubstage: 7, krankheitstage: 1 })
      // April: nur der zweite Krankheitstag.
      expect(await zeile('2026-04-01', '2026-04-30')).toMatchObject({ urlaubstage: 0, krankheitstage: 1, minuten: 0 })
      // Mitten in der Urlaubswoche.
      expect(await zeile('2026-03-10', '2026-03-11')).toMatchObject({ urlaubstage: 2, krankheitstage: 0 })
      // Das Wochenende allein zählt nicht.
      expect(await zeile('2026-03-21', '2026-03-22')).toMatchObject({ urlaubstage: 0 })
      // Ohne Zeitraum alles.
      expect(await zeile(null, null)).toMatchObject({ urlaubstage: 7, krankheitstage: 2, minuten: 720 })
    })

    it('führt ausgeschiedene Mitarbeiter nur mit Buchungen', async () => {
      const ex = await chef.client.from('mitarbeiter').insert({ vorname: 'Ede', nachname: 'Ehemals', rolle: 'monteur', aktiv: false }).select('id').single()
      expect(ex.error).toBeNull()
      const ohne = await buero.client.rpc('auswertung_stunden', { p_von: '2026-03-01', p_bis: '2026-03-31' })
      expect(ohne.data!.map((z) => z.mitarbeiter_id)).not.toContain(ex.data!.id)
      await sql(`insert into public.zeiten (betrieb_id, mitarbeiter_id, beginn, ende) values ($1, $2, '2026-03-05T07:00:00Z', '2026-03-05T09:00:00Z')`, [chef.betriebId, ex.data!.id])
      const mit = await buero.client.rpc('auswertung_stunden', { p_von: '2026-03-01', p_bis: '2026-03-31' })
      expect(mit.data!.find((z) => z.mitarbeiter_id === ex.data!.id)).toMatchObject({ aktiv: false, minuten: 120, arbeitstage: 1 })
    })

    it('weist einen verdrehten Zeitraum ab und trennt die Betriebe', async () => {
      expect(fehlerVon(await buero.client.rpc('auswertung_stunden', { p_von: '2026-04-01', p_bis: '2026-03-01' }))).toMatch(/Zeitraum passt nicht/)
      const { data } = await fremd.client.rpc('auswertung_stunden', { p_von: '2026-03-01', p_bis: '2026-03-31' })
      expect(data).toHaveLength(1)
      expect(data![0]).toMatchObject({ mitarbeiter_id: fremd.mitarbeiterId, minuten: 600, minuten_auftrag: 0, arbeitstage: 1 })
    })
  })
})
