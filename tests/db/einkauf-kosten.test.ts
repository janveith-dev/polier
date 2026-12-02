import { beforeAll, describe, expect, it } from 'vitest'
import { betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, sql, type TestBetrieb } from './helfer'

// Lieferanten, Lager, Bestellungen mit Wareneingang, Material am Auftrag,
// Eingangsrechnungen, Nachkalkulation und Kontoauszug.

const jahr = new Date().getFullYear()

describe('Einkauf und Kosten', () => {
  let chef: TestBetrieb
  let buero: TestBetrieb
  let monteur: TestBetrieb
  let fremd: TestBetrieb
  let kundeId: string
  let auftragId: string
  let lieferantId: string
  let farbeId: string
  let vliesId: string

  beforeAll(async () => {
    chef = await betriebAnlegen()
    buero = await kollegeAnlegen(chef, 'buero')
    monteur = await kollegeAnlegen(chef, 'monteur')
    fremd = await betriebAnlegen()
    kundeId = (await kundeAnlegen(chef.client)).id

    // Angebot: 20 Std Lohn zu 58 €, 10 Eimer Farbe (EK 45 €), Gerüst als
    // Fremdleistung (EK 300 €), eine Bedarfsposition, die nicht zählt.
    const angebot = await chef.client.from('angebote').insert({ kunde_id: kundeId, titel: 'Fassade streichen' }).select('id').single()
    if (angebot.error) throw angebot.error
    const positionen = await chef.client.from('angebot_positionen').insert([
      { angebot_id: angebot.data.id, sortierung: 1, kurztext: 'Malerarbeiten', menge: 20, einheit: 'Std', einzelpreis_cents: 5800, leistungsart: 'lohn' },
      { angebot_id: angebot.data.id, sortierung: 2, kurztext: 'Fassadenfarbe', menge: 10, einheit: 'Eimer', einzelpreis_cents: 8000, leistungsart: 'material', ek_cents: 4500 },
      { angebot_id: angebot.data.id, sortierung: 3, kurztext: 'Gerüst', menge: 1, einheit: 'psch', einzelpreis_cents: 45000, leistungsart: 'fremd', ek_cents: 30000 },
      { angebot_id: angebot.data.id, sortierung: 4, kurztext: 'Sockel (bei Bedarf)', menge: 5, einheit: 'Std', einzelpreis_cents: 5800, leistungsart: 'lohn', optional: true },
    ], { defaultToNull: false })
    if (positionen.error) throw positionen.error
    const annahme = await chef.client.rpc('angebot_annehmen', { p_angebot_id: angebot.data.id })
    if (annahme.error) throw annahme.error
    const mitAuftrag = await chef.client.from('angebote').select('auftrag_id').eq('id', angebot.data.id).single()
    auftragId = mitAuftrag.data!.auftrag_id!

    const lieferant = await chef.client.from('lieferanten').insert({ name: 'Farben Großhandel Süd', kundennummer: '40112' }).select('id').single()
    if (lieferant.error) throw lieferant.error
    lieferantId = lieferant.data.id
    const katalog = await chef.client
      .from('katalog')
      .insert([
        { kurztext: 'Fassadenfarbe 12,5 l', einheit: 'Eimer', leistungsart: 'material', preis_cents: 8000, ek_cents: 4500, lieferant_id: lieferantId, lieferant_artikelnummer: 'FF-125' },
        { kurztext: 'Malervlies 50 m', einheit: 'Rolle', leistungsart: 'material', preis_cents: 3900, ek_cents: 2000, lieferant_id: lieferantId },
      ])
      .select('id, kurztext')
    if (katalog.error) throw katalog.error
    farbeId = katalog.data.find((k) => k.kurztext.startsWith('Fassadenfarbe'))!.id
    vliesId = katalog.data.find((k) => k.kurztext.startsWith('Malervlies'))!.id
  })

  describe('Sichtbarkeit', () => {
    it('zeigt dem Monteur weder Lieferanten noch Preise, Kosten oder Belege', async () => {
      for (const tabelle of ['lieferanten', 'lagerbestand', 'bestellungen', 'bestell_positionen', 'kostenbuchungen', 'eingangsrechnungen', 'kostensaetze', 'bank_buchungen'] as const) {
        expect((await monteur.client.from(tabelle).select('id')).data, tabelle).toEqual([])
      }
      expect(fehlerVon(await monteur.client.from('lieferanten').insert({ name: 'Eingeschleust' }))).toMatch(/row-level security/)
      expect(fehlerVon(await monteur.client.rpc('auftrag_nachkalkulation', { p_auftrag_id: auftragId }))).toMatch(/Keine Berechtigung/)
      expect(fehlerVon(await monteur.client.rpc('auswertung_auftraege'))).toMatch(/Keine Berechtigung/)
      expect(fehlerVon(await monteur.client.rpc('auswertung_betriebskosten'))).toMatch(/Keine Berechtigung/)
    })

    it('gibt dem Monteur die Artikelliste ohne Preise', async () => {
      const liste = await monteur.client.rpc('katalog_namen')
      expect(liste.error).toBeNull()
      expect(liste.data).toHaveLength(2)
      expect(Object.keys(liste.data![0]).sort()).toEqual(['einheit', 'id', 'kurztext', 'lager_menge', 'leistungsart', 'nummer'])
    })

    it('hält Kostensätze beim Inhaber', async () => {
      const standard = await chef.client.from('kostensaetze').insert({ kostensatz_cents: 3800 }).select('id').single()
      expect(standard.error).toBeNull()
      expect(fehlerVon(await chef.client.from('kostensaetze').insert({ kostensatz_cents: 4000 }))).toMatch(/duplicate key/)
      expect((await chef.client.from('kostensaetze').insert({ mitarbeiter_id: monteur.mitarbeiterId, kostensatz_cents: 3200 })).error).toBeNull()
      expect((await buero.client.from('kostensaetze').select('id')).data).toEqual([])
      expect(fehlerVon(await buero.client.from('kostensaetze').insert({ mitarbeiter_id: buero.mitarbeiterId, kostensatz_cents: 1 }))).toMatch(/row-level security/)
    })

    it('trennt Betriebe', async () => {
      for (const tabelle of ['lieferanten', 'bestellungen', 'kostenbuchungen', 'eingangsrechnungen', 'material_buchungen'] as const) {
        expect((await fremd.client.from(tabelle).select('id')).data, tabelle).toEqual([])
      }
      expect((await fremd.client.rpc('katalog_namen')).data).toEqual([])
      expect(fehlerVon(await fremd.client.rpc('auftrag_nachkalkulation', { p_auftrag_id: auftragId }))).toMatch(/nicht gefunden/)
      expect(fehlerVon(await fremd.client.from('bestellungen').insert({ lieferant_id: lieferantId }))).toMatch(/foreign key/)
      expect(fehlerVon(await fremd.client.from('material_buchungen').insert({ auftrag_id: auftragId, bezeichnung: 'Fremd', menge: 1 }))).toMatch(/foreign key/)
    })
  })

  describe('Bestellung und Wareneingang', () => {
    let lagerBestellung: string
    let lagerPositionen: Array<{ id: string; katalog_id: string | null }>
    let auftragsBestellung: string
    let auftragsPosition: string

    it('vergibt die Bestellnummer und hält Positionen nach dem Bestellen fest', async () => {
      const b = await buero.client.from('bestellungen').insert({ lieferant_id: lieferantId }).select('id, nummer, status, bestellt_am').single()
      expect(b.data).toMatchObject({ nummer: `B-${jahr}-0001`, status: 'entwurf', bestellt_am: null })
      lagerBestellung = b.data!.id
      const pos = await buero.client
        .from('bestell_positionen')
        .insert([
          { bestellung_id: lagerBestellung, sortierung: 1, katalog_id: farbeId, artikelnummer: 'FF-125', bezeichnung: 'Fassadenfarbe 12,5 l', menge: 6, einheit: 'Eimer', ek_cents: 4500 },
          { bestellung_id: lagerBestellung, sortierung: 2, katalog_id: vliesId, bezeichnung: 'Malervlies 50 m', menge: 4, einheit: 'Rolle', ek_cents: 2000 },
        ])
        .select('id, katalog_id')
      expect(pos.error).toBeNull()
      lagerPositionen = pos.data!
      expect(fehlerVon(await buero.client.from('bestell_positionen').update({ geliefert: 6 }).eq('id', lagerPositionen[0].id))).toMatch(/Wareneingang/)

      const raus = await buero.client.from('bestellungen').update({ status: 'bestellt' }).eq('id', lagerBestellung).select('bestellt_am').single()
      expect(raus.data?.bestellt_am).not.toBeNull()
      expect(fehlerVon(await buero.client.from('bestell_positionen').update({ menge: 60 }).eq('id', lagerPositionen[0].id))).toMatch(/nur im Entwurf/)
      expect(fehlerVon(await buero.client.from('bestell_positionen').delete().eq('id', lagerPositionen[0].id))).toMatch(/nur im Entwurf/)
    })

    it('bucht Ware ohne Auftrag ins Lager, erst teilweise, dann ganz', async () => {
      const farbe = lagerPositionen.find((p) => p.katalog_id === farbeId)!.id
      const vlies = lagerPositionen.find((p) => p.katalog_id === vliesId)!.id
      const teil = await buero.client.rpc('wareneingang_buchen', { p_bestellung_id: lagerBestellung, p_mengen: [{ position_id: farbe, menge: 4 }] })
      expect(teil.error).toBeNull()
      expect(teil.data?.status).toBe('teilgeliefert')
      const rest = await buero.client.rpc('wareneingang_buchen', {
        p_bestellung_id: lagerBestellung,
        p_mengen: [{ position_id: farbe, menge: 2 }, { position_id: vlies, menge: 4 }],
      })
      expect(rest.data?.status).toBe('geliefert')
      const lager = await buero.client.from('lagerbestand').select('katalog_id, menge').order('menge')
      expect(lager.data).toEqual([{ katalog_id: vliesId, menge: 4 }, { katalog_id: farbeId, menge: 6 }])
      // Ohne Auftrag entstehen keine Auftragskosten.
      expect((await buero.client.from('kostenbuchungen').select('id')).data).toEqual([])
    })

    it('bucht Ware mit Auftrag als Materialkosten auf den Auftrag, nicht ins Lager', async () => {
      const b = await buero.client.from('bestellungen').insert({ lieferant_id: lieferantId, auftrag_id: auftragId, status: 'bestellt' }).select('id, nummer').single()
      expect(b.data?.nummer).toBe(`B-${jahr}-0002`)
      auftragsBestellung = b.data!.id
      // Positionen kamen hier vor dem Bestellen nicht dazu: zurück in den Entwurf, ergänzen, bestellen.
      await buero.client.from('bestellungen').update({ status: 'entwurf' }).eq('id', auftragsBestellung)
      const pos = await buero.client
        .from('bestell_positionen')
        .insert({ bestellung_id: auftragsBestellung, katalog_id: farbeId, bezeichnung: 'Fassadenfarbe 12,5 l', menge: 10, einheit: 'Eimer', ek_cents: 4400 })
        .select('id')
        .single()
      auftragsPosition = pos.data!.id
      const eingang = await buero.client.rpc('wareneingang_buchen', { p_bestellung_id: auftragsBestellung, p_mengen: [{ position_id: auftragsPosition, menge: 10 }] })
      expect(eingang.data?.status).toBe('geliefert')
      expect(eingang.data?.bestellt_am).not.toBeNull()

      const kosten = await buero.client.from('kostenbuchungen').select('kostenart, betrag_cents, bezeichnung, bestellung_id').eq('auftrag_id', auftragId)
      expect(kosten.data).toEqual([
        { kostenart: 'material', betrag_cents: 44000, bezeichnung: `Wareneingang Farben Großhandel Süd (B-${jahr}-0002)`, bestellung_id: auftragsBestellung },
      ])
      expect((await buero.client.from('lagerbestand').select('menge').eq('katalog_id', farbeId).single()).data?.menge).toBe(6)
    })

    it('weist fremde Positionen, Monteure und andere Betriebe ab', async () => {
      const falsch = await buero.client.rpc('wareneingang_buchen', { p_bestellung_id: lagerBestellung, p_mengen: [{ position_id: auftragsPosition, menge: 1 }] })
      expect(fehlerVon(falsch)).toMatch(/gehört nicht/)
      const leer = await buero.client.rpc('wareneingang_buchen', { p_bestellung_id: lagerBestellung, p_mengen: [] })
      expect(fehlerVon(leer)).toMatch(/mindestens eine/)
      const mo = await monteur.client.rpc('wareneingang_buchen', { p_bestellung_id: lagerBestellung, p_mengen: [{ position_id: lagerPositionen[0].id, menge: 1 }] })
      expect(fehlerVon(mo)).toMatch(/Keine Berechtigung/)
      const fr = await fremd.client.rpc('wareneingang_buchen', { p_bestellung_id: lagerBestellung, p_mengen: [{ position_id: lagerPositionen[0].id, menge: 1 }] })
      expect(fehlerVon(fr)).toMatch(/nicht gefunden/)
    })

    it('löscht keinen Lieferanten mit Bestellungen', async () => {
      expect(fehlerVon(await chef.client.from('lieferanten').delete().eq('id', lieferantId))).toMatch(/bestellungen_lieferant_fkey/)
    })
  })

  describe('Material am Auftrag', () => {
    let buchungId: string

    it('lässt den Monteur aus dem Lager buchen: Bestand sinkt, Kosten entstehen', async () => {
      const buchung = await monteur.client
        .from('material_buchungen')
        .insert({ auftrag_id: auftragId, katalog_id: vliesId, bezeichnung: 'Malervlies 50 m', menge: 3, einheit: 'Rolle', aus_lager: true })
        .select('id, erstellt_von')
        .single()
      expect(buchung.error).toBeNull()
      expect(buchung.data?.erstellt_von).toBe(monteur.mitarbeiterId)
      buchungId = buchung.data!.id
      expect((await buero.client.from('lagerbestand').select('menge').eq('katalog_id', vliesId).single()).data?.menge).toBe(1)
      const kosten = await buero.client.from('kostenbuchungen').select('betrag_cents, kostenart, bezeichnung').eq('material_buchung_id', buchungId)
      expect(kosten.data).toEqual([{ betrag_cents: 6000, kostenart: 'material', bezeichnung: 'Lager: Malervlies 50 m' }])
      // Der Monteur sieht seine Buchung, aber nicht, was sie kostet.
      expect((await monteur.client.from('material_buchungen').select('id')).data).toHaveLength(1)
      expect((await monteur.client.from('kostenbuchungen').select('id')).data).toEqual([])
    })

    it('bucht frei eingegebenes Material ohne Lager und ohne Kosten', async () => {
      const frei = await monteur.client.from('material_buchungen').insert({ auftrag_id: auftragId, bezeichnung: 'Abdeckband aus dem Baumarkt', menge: 2 }).select('id').single()
      expect(frei.error).toBeNull()
      expect((await buero.client.from('kostenbuchungen').select('id').eq('material_buchung_id', frei.data!.id)).data).toEqual([])
      const ohneArtikel = await monteur.client.from('material_buchungen').insert({ auftrag_id: auftragId, bezeichnung: 'Irgendwas', menge: 1, aus_lager: true })
      expect(fehlerVon(ohneArtikel)).toMatch(/Katalog/)
      expect(fehlerVon(await monteur.client.from('material_buchungen').insert({ auftrag_id: auftragId, bezeichnung: 'Null', menge: 0 }))).toMatch(/check constraint/)
    })

    it('hält Menge und Artikel fest, die Kosten gehören zur Buchung', async () => {
      expect(fehlerVon(await monteur.client.from('material_buchungen').update({ menge: 30 }).eq('id', buchungId))).toMatch(/stehen fest/)
      expect((await monteur.client.from('material_buchungen').update({ notiz: 'Flur und Treppe' }).eq('id', buchungId)).error).toBeNull()
      const kosten = await buero.client.from('kostenbuchungen').select('id').eq('material_buchung_id', buchungId).single()
      expect(fehlerVon(await buero.client.from('kostenbuchungen').delete().eq('id', kosten.data!.id))).toMatch(/Lagerentnahme/)
      expect(fehlerVon(await buero.client.from('kostenbuchungen').update({ betrag_cents: 1 }).eq('id', kosten.data!.id))).toMatch(/Lagerentnahme/)
      const untergeschoben = await buero.client.from('kostenbuchungen').insert({ auftrag_id: auftragId, bezeichnung: 'Falsch verknüpft', betrag_cents: 100, material_buchung_id: buchungId })
      expect(fehlerVon(untergeschoben)).toMatch(/Materialbuchung/)
    })

    it('macht beim Löschen alles rückgängig, und nur eigene Buchungen gehen weg', async () => {
      const vomBuero = await buero.client
        .from('material_buchungen')
        .insert({ auftrag_id: auftragId, katalog_id: farbeId, bezeichnung: 'Fassadenfarbe 12,5 l', menge: 1, einheit: 'Eimer', aus_lager: true })
        .select('id')
        .single()
      expect((await monteur.client.from('material_buchungen').delete().eq('id', vomBuero.data!.id).select()).data).toEqual([])
      expect((await buero.client.from('material_buchungen').delete().eq('id', vomBuero.data!.id).select()).data).toHaveLength(1)
      expect((await buero.client.from('lagerbestand').select('menge').eq('katalog_id', farbeId).single()).data?.menge).toBe(6)

      expect((await monteur.client.from('material_buchungen').delete().eq('id', buchungId).select()).data).toHaveLength(1)
      expect((await buero.client.from('lagerbestand').select('menge').eq('katalog_id', vliesId).single()).data?.menge).toBe(4)
      expect((await buero.client.from('kostenbuchungen').select('id').not('material_buchung_id', 'is', null)).data).toEqual([])
    })
  })

  describe('Eingangsrechnungen', () => {
    it('prüft die Summe und erkennt doppelte Rechnungen', async () => {
      const neu = await buero.client
        .from('eingangsrechnungen')
        .insert({ lieferant_id: lieferantId, nummer: 'RE-7781', netto_cents: 12000, ust_cents: 2280, brutto_cents: 14280, kategorie: 'fahrzeug' })
        .select('id, lieferant_name, status, bezahlt_am')
        .single()
      expect(neu.data).toMatchObject({ lieferant_name: 'Farben Großhandel Süd', status: 'neu', bezahlt_am: null })
      const falsch = await buero.client.from('eingangsrechnungen').insert({ lieferant_name: 'Tankstelle', netto_cents: 100, ust_cents: 19, brutto_cents: 120 })
      expect(fehlerVon(falsch)).toMatch(/check constraint/)
      const doppelt = await buero.client.from('eingangsrechnungen').insert({ lieferant_name: 'farben großhandel süd', nummer: ' re-7781', netto_cents: 12000, ust_cents: 2280, brutto_cents: 14280 })
      expect(fehlerVon(doppelt)).toMatch(/eingangsrechnungen_doppelt_idx/)
      expect(fehlerVon(await buero.client.from('eingangsrechnungen').insert({ netto_cents: 100, ust_cents: 19, brutto_cents: 119 }))).toMatch(/Lieferanten/)

      const bezahlt = await buero.client.from('eingangsrechnungen').update({ status: 'bezahlt' }).eq('id', neu.data!.id).select('bezahlt_am').single()
      expect(bezahlt.data?.bezahlt_am).not.toBeNull()
      const zurueck = await buero.client.from('eingangsrechnungen').update({ status: 'geprueft' }).eq('id', neu.data!.id).select('bezahlt_am').single()
      expect(zurueck.data?.bezahlt_am).toBeNull()
    })

    it('summiert Rechnungen ohne Auftrag als Betriebskosten', async () => {
      await buero.client.from('eingangsrechnungen').insert({ lieferant_name: 'Versicherung AG', netto_cents: 60000, ust_cents: 0, ust_satz: 0, brutto_cents: 60000, kategorie: 'versicherung', rechnungsdatum: `${jahr}-02-01` })
      const alle = await buero.client.rpc('auswertung_betriebskosten')
      expect(alle.data).toEqual([
        { kategorie: 'versicherung', netto_cents: 60000, anzahl: 1 },
        { kategorie: 'fahrzeug', netto_cents: 12000, anzahl: 1 },
      ])
      const februar = await buero.client.rpc('auswertung_betriebskosten', { p_von: `${jahr}-02-01`, p_bis: `${jahr}-02-28` })
      expect(februar.data).toEqual([{ kategorie: 'versicherung', netto_cents: 60000, anzahl: 1 }])
    })
  })

  describe('Nachkalkulation', () => {
    type Nk = {
      erloes_cents: number
      fakturiert_cents: number
      soll_lohn_cents: number
      soll_material_cents: number
      soll_fremd_cents: number
      ist_lohn_cents: number
      ist_material_cents: number
      ist_fremd_cents: number
      ist_sonstiges_cents: number
      stunden_soll: number
      stunden_ist: number
      ek_fehlt: number
      kostensatz_fehlt: boolean
    }
    const nk = async () => {
      const antwort = await buero.client.rpc('auftrag_nachkalkulation', { p_auftrag_id: auftragId })
      if (antwort.error) throw antwort.error
      return antwort.data as unknown as Nk
    }

    it('rechnet das Soll aus dem angenommenen Angebot', async () => {
      const n = await nk()
      // Erlös: 20 × 58 + 10 × 80 + 450 = 2.410 €
      expect(n.erloes_cents).toBe(241000)
      // Lohn: 20 Std × 38 € Standard-Kostensatz · Material: 10 × 45 € · Fremd: 300 €
      expect(n).toMatchObject({ soll_lohn_cents: 76000, soll_material_cents: 45000, soll_fremd_cents: 30000, ek_fehlt: 0, kostensatz_fehlt: false })
      expect(Number(n.stunden_soll)).toBe(20)
    })

    it('rechnet das Ist aus Zeiten, Kostenbuchungen und Eingangsrechnungen', async () => {
      // Monteur 8 Std zu 32 €, Chef 4 Std zum Standard 38 €
      const tag = (std: number) => ({ beginn: `${jahr}-03-02T07:00:00Z`, ende: `${jahr}-03-02T${String(7 + std).padStart(2, '0')}:00:00Z` })
      expect((await monteur.client.from('zeiten').insert({ auftrag_id: auftragId, ...tag(8) })).error).toBeNull()
      expect((await chef.client.from('zeiten').insert({ auftrag_id: auftragId, ...tag(4) })).error).toBeNull()
      // Gerüstbauer schickt die Rechnung, eine Barauslage kommt dazu.
      await buero.client.from('eingangsrechnungen').insert({ lieferant_name: 'Gerüstbau Nord', nummer: 'G-12', netto_cents: 32000, ust_cents: 6080, brutto_cents: 38080, auftrag_id: auftragId, kostenart: 'fremd' })
      await buero.client.from('kostenbuchungen').insert({ auftrag_id: auftragId, kostenart: 'sonstiges', bezeichnung: 'Parkgebühren', betrag_cents: 1500 })

      const n = await nk()
      expect(n.ist_lohn_cents).toBe(8 * 3200 + 4 * 3800)
      expect(Number(n.stunden_ist)).toBe(12)
      // Material bisher nur der Wareneingang (10 × 44 €)
      expect(n).toMatchObject({ ist_material_cents: 44000, ist_fremd_cents: 32000, ist_sonstiges_cents: 1500 })
    })

    it('zählt Wareneingang und Rechnung zur selben Bestellung nicht doppelt', async () => {
      const bestellung = await buero.client.from('bestellungen').select('id').eq('auftrag_id', auftragId).single()
      await buero.client.from('eingangsrechnungen').insert({
        lieferant_id: lieferantId, nummer: 'RE-7900', netto_cents: 44800, ust_cents: 8512, brutto_cents: 53312,
        auftrag_id: auftragId, bestellung_id: bestellung.data!.id, kostenart: 'material',
      })
      // Ab jetzt gilt die Rechnung (448 €), nicht mehr der Wareneingang (440 €).
      expect((await nk()).ist_material_cents).toBe(44800)
    })

    it('zeigt, was schon abgerechnet ist, ohne Abschläge doppelt zu zählen', async () => {
      const abschlag = await chef.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'abschlag', p_abschlag_prozent: 30 })
      expect(abschlag.error).toBeNull()
      expect((await chef.client.rpc('rechnung_festschreiben', { p_rechnung_id: abschlag.data! })).error).toBeNull()
      expect((await nk()).fakturiert_cents).toBe(72300)
      const schluss = await chef.client.rpc('rechnung_aus_auftrag', { p_auftrag_id: auftragId, p_typ: 'schluss' })
      expect(schluss.error).toBeNull()
      // Entwurf zählt nicht.
      expect((await nk()).fakturiert_cents).toBe(72300)
      expect((await chef.client.rpc('rechnung_festschreiben', { p_rechnung_id: schluss.data! })).error).toBeNull()
      expect((await nk()).fakturiert_cents).toBe(241000)
    })

    it('meldet fehlende Kostensätze und Einkaufspreise, statt zu raten', async () => {
      const ohne = await betriebAnlegen()
      const kunde = await kundeAnlegen(ohne.client)
      const angebot = await ohne.client.from('angebote').insert({ kunde_id: kunde.id, titel: 'Ohne Zahlen' }).select('id').single()
      await ohne.client.from('angebot_positionen').insert([
        { angebot_id: angebot.data!.id, sortierung: 1, kurztext: 'Wände streichen', menge: 100, einheit: 'm²', einzelpreis_cents: 1160, leistungsart: 'lohn' },
        { angebot_id: angebot.data!.id, sortierung: 2, kurztext: 'Farbe', menge: 4, einheit: 'Eimer', einzelpreis_cents: 8000, leistungsart: 'material' },
      ], { defaultToNull: false })
      await ohne.client.rpc('angebot_annehmen', { p_angebot_id: angebot.data!.id })
      const auftrag = (await ohne.client.from('angebote').select('auftrag_id').eq('id', angebot.data!.id).single()).data!.auftrag_id!
      const n = (await ohne.client.rpc('auftrag_nachkalkulation', { p_auftrag_id: auftrag })).data as unknown as Nk
      // 1.160 € Lohnposition bei 58 € Verrechnungssatz = 20 Stunden, aber ohne Kostensatz keine Lohnkosten.
      expect(Number(n.stunden_soll)).toBe(20)
      expect(n).toMatchObject({ soll_lohn_cents: 0, soll_material_cents: 0, ek_fehlt: 1, kostensatz_fehlt: true })
    })

    it('liefert die Auswertung über alle Aufträge in einem Aufruf', async () => {
      const liste = await buero.client.rpc('auswertung_auftraege')
      expect(liste.error).toBeNull()
      expect(liste.data).toHaveLength(1)
      expect(liste.data![0]).toMatchObject({
        auftrag_id: auftragId,
        kunde_name: 'Petra Wagner',
        erloes_cents: 241000,
        fakturiert_cents: 241000,
        soll_cents: 76000 + 45000 + 30000,
        ist_cents: 8 * 3200 + 4 * 3800 + 44800 + 32000 + 1500,
        kostensatz_fehlt: false,
      })
      const frueher = await buero.client.rpc('auswertung_auftraege', { p_von: '2001-01-01', p_bis: '2001-12-31' })
      expect(frueher.data).toEqual([])
    })
  })

  describe('Kontoauszug', () => {
    let rechnungId: string
    let buchungId: string

    it('importiert Umsätze und nimmt dieselbe Zeile kein zweites Mal', async () => {
      const kunde = await kundeAnlegen(chef.client, { nachname: 'Sommer' })
      const r = await chef.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
      await chef.client.from('rechnung_positionen').insert({ rechnung_id: r.data!.id, kurztext: 'Reparatur', einzelpreis_cents: 10000 })
      await chef.client.rpc('rechnung_festschreiben', { p_rechnung_id: r.data!.id })
      rechnungId = r.data!.id

      const zeilen = [
        { datum: `${jahr}-03-10`, betrag_cents: 11900, name: 'Sommer, Petra', verwendungszweck: 'Rechnung RE Reparatur', referenz: 'a1b2c3d4e5f6' },
        { datum: `${jahr}-03-11`, betrag_cents: -4500, name: 'Tankstelle', verwendungszweck: 'Diesel', referenz: 'f6e5d4c3b2a1' },
      ]
      const erster = await buero.client.from('bank_buchungen').upsert(zeilen, { onConflict: 'betrieb_id,referenz', ignoreDuplicates: true }).select('id, betrag_cents')
      expect(erster.data).toHaveLength(2)
      buchungId = erster.data!.find((z) => z.betrag_cents > 0)!.id
      const zweiter = await buero.client.from('bank_buchungen').upsert(zeilen, { onConflict: 'betrieb_id,referenz', ignoreDuplicates: true }).select('id')
      expect(zweiter.data).toEqual([])
      expect((await buero.client.from('bank_buchungen').select('id')).data).toHaveLength(2)
    })

    it('macht aus der Zuordnung eine Zahlung und bezahlt die Rechnung', async () => {
      const zahlung = await buero.client.rpc('bankbuchung_zuordnen', { p_buchung_id: buchungId, p_rechnung_id: rechnungId })
      expect(zahlung.error).toBeNull()
      const r = await buero.client.from('rechnungen').select('status, bezahlt_cents').eq('id', rechnungId).single()
      expect(r.data).toEqual({ status: 'bezahlt', bezahlt_cents: 11900 })
      const z = await buero.client.from('zahlungen').select('datum, art, notiz').eq('id', zahlung.data!).single()
      expect(z.data).toEqual({ datum: `${jahr}-03-10`, art: 'ueberweisung', notiz: 'Aus Kontoauszug' })
      expect(fehlerVon(await buero.client.rpc('bankbuchung_zuordnen', { p_buchung_id: buchungId, p_rechnung_id: rechnungId }))).toMatch(/schon einer Rechnung/)
    })

    it('ordnet Ausgänge nicht zu und lässt Verknüpfung und Betrag nicht von Hand ändern', async () => {
      const ausgang = (await buero.client.from('bank_buchungen').select('id').lt('betrag_cents', 0).single()).data!.id
      expect(fehlerVon(await buero.client.rpc('bankbuchung_zuordnen', { p_buchung_id: ausgang, p_rechnung_id: rechnungId }))).toMatch(/Zahlungseingänge/)
      expect(fehlerVon(await buero.client.from('bank_buchungen').update({ betrag_cents: 1 }).eq('id', ausgang))).toMatch(/nicht ändern/)
      expect(fehlerVon(await buero.client.from('bank_buchungen').update({ zahlung_id: null }).eq('id', buchungId))).toMatch(/nicht ändern/)
      expect((await buero.client.from('bank_buchungen').update({ ignoriert: true }).eq('id', ausgang)).error).toBeNull()
    })

    it('gibt den Umsatz wieder frei, wenn die Zahlung gelöscht wird', async () => {
      const buchung = await buero.client.from('bank_buchungen').select('zahlung_id').eq('id', buchungId).single()
      expect((await buero.client.from('zahlungen').delete().eq('id', buchung.data!.zahlung_id!)).error).toBeNull()
      expect((await buero.client.from('bank_buchungen').select('zahlung_id').eq('id', buchungId).single()).data?.zahlung_id).toBeNull()
      expect((await buero.client.from('rechnungen').select('status').eq('id', rechnungId).single()).data?.status).toBe('offen')
    })

    it('lässt andere Betriebe und Monteure nicht zuordnen', async () => {
      expect(fehlerVon(await fremd.client.rpc('bankbuchung_zuordnen', { p_buchung_id: buchungId, p_rechnung_id: rechnungId }))).toMatch(/nicht gefunden/)
      expect(fehlerVon(await monteur.client.rpc('bankbuchung_zuordnen', { p_buchung_id: buchungId, p_rechnung_id: rechnungId }))).toMatch(/Keine Berechtigung/)
    })
  })

  it('sperrt im Lesemodus Einkauf und Buchungen', async () => {
    const betrieb = await betriebAnlegen()
    const lieferant = await betrieb.client.from('lieferanten').insert({ name: 'Vorher' }).select('id').single()
    const bestellung = await betrieb.client.from('bestellungen').insert({ lieferant_id: lieferant.data!.id }).select('id').single()
    const pos = await betrieb.client.from('bestell_positionen').insert({ bestellung_id: bestellung.data!.id, bezeichnung: 'Ware', menge: 1 }).select('id').single()
    await sql(`update public.abos set test_endet_am = now() - interval '1 day' where betrieb_id = $1`, [betrieb.betriebId])
    expect(fehlerVon(await betrieb.client.from('lieferanten').insert({ name: 'Zu spät' }))).toMatch(/row-level security/)
    expect(fehlerVon(await betrieb.client.from('eingangsrechnungen').insert({ lieferant_name: 'X', netto_cents: 1, ust_cents: 0, brutto_cents: 1 }))).toMatch(/row-level security/)
    const eingang = await betrieb.client.rpc('wareneingang_buchen', { p_bestellung_id: bestellung.data!.id, p_mengen: [{ position_id: pos.data!.id, menge: 1 }] })
    expect(fehlerVon(eingang)).toMatch(/Lesemodus/)
    // Lesen geht weiter.
    expect((await betrieb.client.from('bestellungen').select('id')).data).toHaveLength(1)
    expect((await betrieb.client.rpc('auswertung_auftraege')).error).toBeNull()
  })
})
