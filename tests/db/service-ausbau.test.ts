import { describe, expect, it } from 'vitest'
import { addDays, addMonths, formatISO, startOfDay, subDays } from 'date-fns'
import { betriebAnlegen, fehlerVon, kollegeAnlegen, kundeAnlegen, type TestBetrieb } from './helfer'

const tag = (d: Date) => formatISO(d, { representation: 'date' })

async function vertragAnlegen(b: TestBetrieb, kundeId: string, faellig = tag(addDays(new Date(), 10))) {
  const v = await b.client
    .from('wartungsvertraege')
    .insert({ kunde_id: kundeId, bezeichnung: 'Heizungswartung', intervall_monate: 12, naechste_faelligkeit: faellig })
    .select('id, naechste_faelligkeit')
    .single()
  if (v.error) throw v.error
  return v.data
}

async function terminAnlegen(b: TestBetrieb, vertragId: string, kundeId: string, beginn: Date) {
  const t = await b.client
    .from('termine')
    .insert({ art: 'wartung', titel: 'Wartung: Heizungswartung', kunde_id: kundeId, wartungsvertrag_id: vertragId, beginn: beginn.toISOString(), ende: new Date(beginn.getTime() + 2 * 3_600_000).toISOString() })
    .select('id')
    .single()
  if (t.error) throw t.error
  return t.data
}

describe('Wiedervorlagen zu Rechnung und Wartung', () => {
  it('legt das Büro an, der Monteur sieht sie nicht, fremde Vorgänge lassen sich nicht anhängen', async () => {
    const a = await betriebAnlegen()
    const buero = await kollegeAnlegen(a, 'buero')
    const monteur = await kollegeAnlegen(a, 'monteur')
    const fremd = await betriebAnlegen()
    const kunde = await kundeAnlegen(a.client)
    const rechnung = await a.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
    const vertrag = await vertragAnlegen(a, kunde.id)

    const zurRechnung = await buero.client
      .from('aufgaben')
      .insert({ titel: 'Zahlung nachhalten', art: 'nachfassen', faellig_am: tag(new Date()), kunde_id: kunde.id, rechnung_id: rechnung.data!.id })
      .select('id')
      .single()
    expect(zurRechnung.error).toBeNull()
    const zurWartung = await buero.client
      .from('aufgaben')
      .insert({ titel: 'Wartung abstimmen', art: 'aufgabe', faellig_am: tag(new Date()), kunde_id: kunde.id, wartungsvertrag_id: vertrag.id })
      .select('id')
      .single()
    expect(zurWartung.error).toBeNull()

    // So liest die Seite „Nachfassen“: mit Rechnung und Vertrag daneben.
    const liste = await buero.client.from('aufgaben').select('titel, rechnungen(nummer, titel, forderung_cents, bezahlt_cents, faellig_am), wartungsvertraege(bezeichnung, naechste_faelligkeit)').order('titel')
    expect(liste.error).toBeNull()
    expect(liste.data?.map((z) => [z.titel, z.rechnungen !== null, z.wartungsvertraege?.bezeichnung ?? null])).toEqual([
      ['Wartung abstimmen', false, 'Heizungswartung'],
      ['Zahlung nachhalten', true, null],
    ])

    expect((await monteur.client.from('aufgaben').select('id')).data).toEqual([])
    expect(fehlerVon(await monteur.client.from('aufgaben').insert({ titel: 'x', faellig_am: tag(new Date()), wartungsvertrag_id: vertrag.id }))).toMatch(/row-level security/)

    // Ein anderer Betrieb kommt an Rechnung und Vertrag nicht heran, auch nicht als Bezug.
    expect(fehlerVon(await fremd.client.from('aufgaben').insert({ titel: 'Fremd', faellig_am: tag(new Date()), rechnung_id: rechnung.data!.id }))).toMatch(/foreign key/)
    expect(fehlerVon(await fremd.client.from('aufgaben').insert({ titel: 'Fremd', faellig_am: tag(new Date()), wartungsvertrag_id: vertrag.id }))).toMatch(/foreign key/)
    expect((await fremd.client.from('aufgaben').select('id')).data).toEqual([])
  })

  it('verschwinden mit dem Vorgang', async () => {
    const a = await betriebAnlegen()
    const kunde = await kundeAnlegen(a.client)
    const rechnung = await a.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
    const vertrag = await vertragAnlegen(a, kunde.id)
    await a.client.from('aufgaben').insert([
      { titel: 'Zur Rechnung', faellig_am: tag(new Date()), rechnung_id: rechnung.data!.id },
      { titel: 'Zur Wartung', faellig_am: tag(new Date()), wartungsvertrag_id: vertrag.id },
      { titel: 'Bleibt', faellig_am: tag(new Date()), kunde_id: kunde.id },
    ])
    expect((await a.client.from('rechnungen').delete().eq('id', rechnung.data!.id)).error).toBeNull()
    expect((await a.client.from('wartungsvertraege').delete().eq('id', vertrag.id)).error).toBeNull()
    expect((await a.client.from('aufgaben').select('titel')).data).toEqual([{ titel: 'Bleibt' }])
  })
})

describe('Wartungstermin in der Plantafel', () => {
  it('plant das Büro, der Monteur trägt die Wartung mit Termin, Protokoll und Auftrag ein', async () => {
    const a = await betriebAnlegen()
    const monteur = await kollegeAnlegen(a, 'monteur')
    const fremd = await betriebAnlegen()
    const kunde = await kundeAnlegen(a.client)
    const heute = startOfDay(new Date())
    const vertrag = await vertragAnlegen(a, kunde.id, tag(heute))
    const termin = await terminAnlegen(a, vertrag.id, kunde.id, new Date(heute.getTime() + 8 * 3_600_000))
    expect((await a.client.from('termin_mitarbeiter').insert({ termin_id: termin.id, mitarbeiter_id: monteur.mitarbeiterId })).error).toBeNull()

    // Planen bleibt Sache des Büros, und nur mit dem eigenen Vertrag.
    expect(
      fehlerVon(await monteur.client.from('termine').insert({ art: 'wartung', titel: 'x', wartungsvertrag_id: vertrag.id, beginn: heute.toISOString(), ende: addDays(heute, 1).toISOString() })),
    ).toMatch(/row-level security/)
    expect(
      fehlerVon(await fremd.client.from('termine').insert({ art: 'wartung', titel: 'Fremd', wartungsvertrag_id: vertrag.id, beginn: heute.toISOString(), ende: addDays(heute, 1).toISOString() })),
    ).toMatch(/foreign key/)

    // So liest die Wartungsseite: Vertrag mit den Terminen der letzten zwei Wochen und den verbrauchten.
    const lesen = () =>
      monteur.client
        .from('wartungsvertraege')
        .select('id, naechste_faelligkeit, termine(id, beginn, ende, notiz, termin_mitarbeiter(mitarbeiter_id)), wartungen(termin_id)')
        .gte('termine.beginn', subDays(heute, 14).toISOString())
        .not('wartungen.termin_id', 'is', null)
        .eq('id', vertrag.id)
        .single()
    const vorher = await lesen()
    expect(vorher.error).toBeNull()
    expect(vorher.data?.termine.map((t) => [t.id, t.termin_mitarbeiter.map((z) => z.mitarbeiter_id)])).toEqual([[termin.id, [monteur.mitarbeiterId]]])
    expect(vorher.data?.wartungen).toEqual([])

    const auftrag = await a.client.from('auftraege').insert({ kunde_id: kunde.id, titel: 'Wartung 2026' }).select('id').single()
    const protokoll = await monteur.client.from('protokolle').insert({ titel: 'Wartungsprotokoll', kunde_id: kunde.id }).select('id').single()
    const wartung = await monteur.client
      .from('wartungen')
      .insert({ vertrag_id: vertrag.id, datum: tag(heute), notiz: 'Brenner gereinigt', termin_id: termin.id, protokoll_id: protokoll.data!.id, auftrag_id: auftrag.data!.id })
      .select('id')
      .single()
    expect(wartung.error).toBeNull()

    const danach = await lesen()
    expect(danach.data?.naechste_faelligkeit).toBe(tag(addMonths(heute, 12)))
    expect(danach.data?.wartungen).toEqual([{ termin_id: termin.id }])

    // Die Historie zeigt, woran die Wartung hängt.
    const historie = await monteur.client.from('wartungen').select('notiz, termine(beginn), protokolle(id, titel), auftraege(id, nummer, titel)').eq('vertrag_id', vertrag.id)
    expect(historie.error).toBeNull()
    expect(historie.data?.[0].protokolle?.titel).toBe('Wartungsprotokoll')
    expect(historie.data?.[0].auftraege?.titel).toBe('Wartung 2026')
    expect(historie.data?.[0].termine).not.toBeNull()

    // Fremde Termine, Protokolle und Aufträge lassen sich nicht anhängen.
    const fremdKunde = await kundeAnlegen(fremd.client)
    const fremdVertrag = await vertragAnlegen(fremd, fremdKunde.id)
    expect(fehlerVon(await fremd.client.from('wartungen').insert({ vertrag_id: fremdVertrag.id, datum: tag(heute), termin_id: termin.id }))).toMatch(/foreign key/)
    expect(fehlerVon(await fremd.client.from('wartungen').insert({ vertrag_id: fremdVertrag.id, datum: tag(heute), protokoll_id: protokoll.data!.id }))).toMatch(/foreign key/)
    expect(fehlerVon(await fremd.client.from('wartungen').insert({ vertrag_id: fremdVertrag.id, datum: tag(heute), auftrag_id: auftrag.data!.id }))).toMatch(/foreign key/)
  })

  it('löst die Bezüge, wenn Termin oder Vertrag gelöscht werden, ohne den Rest mitzunehmen', async () => {
    const a = await betriebAnlegen()
    const kunde = await kundeAnlegen(a.client)
    const heute = startOfDay(new Date())
    const vertrag = await vertragAnlegen(a, kunde.id, tag(heute))
    const erledigt = await terminAnlegen(a, vertrag.id, kunde.id, subDays(heute, 1))
    const geplant = await terminAnlegen(a, vertrag.id, kunde.id, addDays(heute, 30))
    const wartung = await a.client.from('wartungen').insert({ vertrag_id: vertrag.id, datum: tag(subDays(heute, 1)), termin_id: erledigt.id }).select('id').single()
    expect(wartung.error).toBeNull()

    // Der Termin verschwindet aus der Plantafel, die eingetragene Wartung bleibt.
    expect((await a.client.from('termine').delete().eq('id', erledigt.id)).error).toBeNull()
    expect((await a.client.from('wartungen').select('termin_id, vertrag_id').eq('id', wartung.data!.id).single()).data).toEqual({ termin_id: null, vertrag_id: vertrag.id })

    // Mit dem Vertrag geht seine Historie, der geplante Termin bleibt als Termin ohne Vertrag stehen.
    expect((await a.client.from('wartungsvertraege').delete().eq('id', vertrag.id)).error).toBeNull()
    expect((await a.client.from('wartungen').select('id')).data).toEqual([])
    expect((await a.client.from('termine').select('id, wartungsvertrag_id, kunde_id').eq('id', geplant.id).single()).data).toEqual({ id: geplant.id, wartungsvertrag_id: null, kunde_id: kunde.id })
  })
})

describe('Nachrichten-Vorlagen', () => {
  it('kennen die Wartung als Anlass, Belegtexte nicht', async () => {
    const a = await betriebAnlegen()
    const buero = await kollegeAnlegen(a, 'buero')
    const monteur = await kollegeAnlegen(a, 'monteur')
    const fremd = await betriebAnlegen()
    expect((await buero.client.from('textbausteine').insert({ art: 'nachricht', beleg: 'wartung', titel: 'Wartung steht an', text: '{anrede}, Ihre Wartung ist am {datum} fällig.' })).error).toBeNull()
    expect((await buero.client.from('textbausteine').insert({ art: 'nachricht', beleg: 'alle', titel: 'Allgemein', text: '{anrede},' })).error).toBeNull()
    expect(fehlerVon(await buero.client.from('textbausteine').insert({ art: 'vortext', beleg: 'wartung', titel: 'Geht nicht', text: 'x' }))).toMatch(/textbausteine_wartung_check/)
    expect(fehlerVon(await buero.client.from('textbausteine').insert({ art: 'rundbrief', beleg: 'alle', titel: 'Geht nicht', text: 'x' }))).toMatch(/textbausteine_art_check/)
    expect(fehlerVon(await buero.client.from('textbausteine').insert({ art: 'nachricht', beleg: 'mahnung', titel: 'Geht nicht', text: 'x' }))).toMatch(/textbausteine_beleg_check/)
    expect((await monteur.client.from('textbausteine').select('id')).data).toEqual([])
    expect((await fremd.client.from('textbausteine').select('id')).data).toEqual([])
  })

  it('halten die geöffnete Nachricht im Verlauf fest, nur für das Büro', async () => {
    const a = await betriebAnlegen()
    const buero = await kollegeAnlegen(a, 'buero')
    const monteur = await kollegeAnlegen(a, 'monteur')
    const kunde = await kundeAnlegen(a.client)
    const rechnung = await a.client.from('rechnungen').insert({ kunde_id: kunde.id }).select('id').single()
    const eintrag = await buero.client
      .from('aktivitaeten')
      .insert({ art: 'whatsapp', text: 'An +491512345678\n\nGuten Tag', kunde_id: kunde.id, rechnung_id: rechnung.data!.id })
      .select('erstellt_von')
      .single()
    expect(eintrag.error).toBeNull()
    expect(eintrag.data?.erstellt_von).toBe(buero.mitarbeiterId)
    expect(fehlerVon(await monteur.client.from('aktivitaeten').insert({ art: 'email', text: 'x', kunde_id: kunde.id }))).toMatch(/row-level security/)
  })
})
