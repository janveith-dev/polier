import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { DoorOpen, FileText, MoreHorizontal, Pencil, Plus, Printer, SquareDashed, Trash2, X, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Meldung, Menue, MenuePunkt, MenueTrenner, Seitenkopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Formular } from '#/components/formular'
import { Dateien } from '#/features/dateien/dateien'
import { loeschenMitDateien } from '#/features/dateien/abfragen'
import { BlitzDialog } from '#/features/aufmass/blitz-dialog'
import { LeistungenDialog, type NeueZeile } from '#/features/aufmass/leistungen-dialog'
import { RaumZeilen, type ZeilenFelder } from '#/features/aufmass/raum-zeilen'
import { aufmassAbfrage, aufmassAngebotAbfrage, masse, type Abzug, type Raum, type RaumZeile } from '#/features/aufmass/abfragen'
import { FORMEL_ZEICHEN } from '#/features/aufmass/formel'
import { ZEILEN_QUELLEN, zeilenMenge, zeilenSummen, type ZeilenRaum } from '#/features/aufmass/zeilen'
import { katalogNamenAbfrage } from '#/features/material/abfragen'
import { STANDARD_ABZUG, UEBERMESSEN_BIS_M2, aufmassSummen, flaeche, raumRechnen, type AbzugArt, type RaumErgebnis } from '#/features/aufmass/rechnen'
import { daten, supabase } from '#/lib/supabase'
import { istBuero, useKontext } from '#/lib/kontext'
import { anschrift, datum } from '#/lib/format'
import { menge as mengeText } from '#/lib/geld'
import { ANGEBOT_STATUS } from '#/lib/status'

export const Route = createFileRoute('/_app/aufmass/$aufmassId')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(aufmassAbfrage(params.aufmassId)),
  component: AufmassSeite,
})

type RaumFelder = Pick<Raum, 'bezeichnung' | 'laenge_m' | 'breite_m' | 'hoehe_m' | 'zusatz_wand_m2' | 'zusatz_decke_m2'>
type AbzugFelder = Pick<Abzug, 'art' | 'bezeichnung' | 'breite_m' | 'hoehe_m' | 'anzahl'>

const ABZUG_ARTEN: Record<AbzugArt, string> = { tuer: 'Tür', fenster: 'Fenster', sonstiges: 'Öffnung' }

function AufmassSeite() {
  const { aufmassId } = Route.useParams()
  const { mitarbeiter, abo, betrieb } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const gesperrt = !abo.schreibbar
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: aufmass } = useSuspenseQuery(aufmassAbfrage(aufmassId))
  const { data: angebot } = useQuery(aufmassAngebotAbfrage(buero ? aufmass.angebot_id : null))

  // Die Maße leben lokal und speichern sich je Zeile beim Verlassen des Felds.
  // So rechnet die Seite sofort mit, auch wenn das Netz auf der Baustelle hakt.
  const [raeume, setRaeume] = useState<Raum[]>(aufmass.aufmass_raeume)
  const [vob, setVob] = useState(aufmass.vob_uebermessen)
  const geaendert = useRef(new Set<string>())
  const schlange = useRef<Promise<unknown>>(Promise.resolve())
  const stand = useRef(raeume)
  stand.current = raeume
  const [dialog, setDialog] = useState<'kopf' | 'loeschen' | 'blitz' | null>(null)
  const [raumWeg, setRaumWeg] = useState<Raum | null>(null)
  const [leistungenFuer, setLeistungenFuer] = useState<string | null>(null)
  // Namen und Einheiten ohne Preise: Die Liste dürfen auch Monteure lesen.
  const { data: katalogNamen = [] } = useQuery(katalogNamenAbfrage)

  useEffect(() => {
    if (geaendert.current.size === 0) setRaeume(aufmass.aufmass_raeume)
  }, [aufmass.aufmass_raeume])
  useEffect(() => setVob(aufmass.vob_uebermessen), [aufmass.vob_uebermessen])

  const einreihen = useCallback((aufgabe: () => Promise<unknown>) => {
    schlange.current = schlange.current.then(aufgabe).catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'Speichern fehlgeschlagen'))
    return schlange.current
  }, [])

  const speichern = useCallback(
    (schluessel: string) => {
      if (!geaendert.current.has(schluessel)) return
      const [art, id] = schluessel.split(':')
      if (art === 'r') {
        const r = stand.current.find((x) => x.id === id)
        if (!r) return
        geaendert.current.delete(schluessel)
        const werte: RaumFelder = {
          bezeichnung: r.bezeichnung,
          laenge_m: r.laenge_m,
          breite_m: r.breite_m,
          hoehe_m: r.hoehe_m,
          zusatz_wand_m2: r.zusatz_wand_m2,
          zusatz_decke_m2: r.zusatz_decke_m2,
        }
        void einreihen(async () => daten(await supabase.from('aufmass_raeume').update(werte).eq('id', id).select('id')))
      } else if (art === 'z') {
        const z = stand.current.flatMap((x) => x.aufmass_zeilen).find((x) => x.id === id)
        if (!z) return
        geaendert.current.delete(schluessel)
        const werte: Partial<ZeilenFelder> = { quelle: z.quelle, anzahl: z.anzahl }
        // Eine Formel mit Zeichen, die keine Rechnung sind, bleibt auf der Seite stehen und wird nicht gespeichert.
        const formel = z.formel?.trim() ?? ''
        if (FORMEL_ZEICHEN.test(formel)) werte.formel = formel === '' ? null : formel
        // Text und Einheit gehören bei Katalogleistungen dem Katalog, nur freie Zeilen tragen ihren eigenen.
        if (z.katalog_id === null) {
          if (z.kurztext.trim() !== '') werte.kurztext = z.kurztext.trim()
          if (z.einheit.trim() !== '') werte.einheit = z.einheit.trim()
        }
        void einreihen(async () => daten(await supabase.from('aufmass_zeilen').update(werte).eq('id', id).select('id')))
      } else {
        const a = stand.current.flatMap((x) => x.aufmass_abzuege).find((x) => x.id === id)
        if (!a) return
        // Ohne Breite oder Höhe gibt es keinen Abzug: erst speichern, wenn beides da ist.
        if (!(a.breite_m > 0 && a.hoehe_m > 0)) return
        geaendert.current.delete(schluessel)
        const werte: AbzugFelder = { art: a.art, bezeichnung: a.bezeichnung, breite_m: a.breite_m, hoehe_m: a.hoehe_m, anzahl: a.anzahl }
        void einreihen(async () => daten(await supabase.from('aufmass_abzuege').update(werte).eq('id', id).select('id')))
      }
    },
    [einreihen],
  )

  const sichern = useCallback(async () => {
    for (const s of [...geaendert.current]) speichern(s)
    await schlange.current
  }, [speichern])
  useEffect(
    () => () => {
      void sichern().then(() => queryClient.invalidateQueries({ queryKey: ['aufmasse'] }))
    },
    [sichern, queryClient],
  )

  const raumAendern = (id: string, werte: Partial<RaumFelder>) => {
    geaendert.current.add(`r:${id}`)
    setRaeume((alt) => alt.map((r) => (r.id === id ? { ...r, ...werte } : r)))
  }
  const abzugAendern = (raumId: string, id: string, werte: Partial<AbzugFelder>) => {
    geaendert.current.add(`a:${id}`)
    setRaeume((alt) => alt.map((r) => (r.id === raumId ? { ...r, aufmass_abzuege: r.aufmass_abzuege.map((a) => (a.id === id ? { ...a, ...werte } : a)) } : r)))
  }

  const zeileAendern = (raumId: string, id: string, werte: Partial<ZeilenFelder>) => {
    geaendert.current.add(`z:${id}`)
    setRaeume((alt) => alt.map((r) => (r.id === raumId ? { ...r, aufmass_zeilen: r.aufmass_zeilen.map((z) => (z.id === id ? { ...z, ...werte } : z)) } : r)))
  }

  async function zeilenHinzufuegen(raumId: string, neue: (NeueZeile & { anzahl?: number; formel?: string | null })[]) {
    if (neue.length === 0) return
    const letzte = Math.max(0, ...(stand.current.find((r) => r.id === raumId)?.aufmass_zeilen.map((z) => z.sortierung) ?? []))
    await einreihen(async () => {
      const zeilen = daten(
        await supabase
          .from('aufmass_zeilen')
          .insert(neue.map((n, i) => ({ ...n, raum_id: raumId, sortierung: letzte + i + 1 })), { defaultToNull: false })
          .select(),
      ) as RaumZeile[]
      zeilen.sort((a, b) => a.sortierung - b.sortierung)
      setRaeume((alt) => alt.map((r) => (r.id === raumId ? { ...r, aufmass_zeilen: [...r.aufmass_zeilen, ...zeilen] } : r)))
    })
  }

  /** Übernimmt die Leistungen eines anderen Raums: gleiche Leistung, gleiche Quelle der Menge. */
  async function zeilenUebernehmen(raumId: string, vonRaumId: string) {
    await sichern()
    const vorlage = stand.current.find((r) => r.id === vonRaumId)?.aufmass_zeilen ?? []
    await zeilenHinzufuegen(
      raumId,
      vorlage.map((z) => ({ katalog_id: z.katalog_id, kurztext: z.kurztext, einheit: z.einheit, quelle: z.quelle, anzahl: z.anzahl, formel: z.formel })),
    )
  }

  async function zeileLoeschen(raumId: string, id: string) {
    geaendert.current.delete(`z:${id}`)
    setRaeume((alt) => alt.map((r) => (r.id === raumId ? { ...r, aufmass_zeilen: r.aufmass_zeilen.filter((z) => z.id !== id) } : r)))
    await einreihen(async () => daten(await supabase.from('aufmass_zeilen').delete().eq('id', id).select('id')))
  }

  async function raumHinzufuegen() {
    await sichern()
    const letzter = raeume.at(-1)
    await einreihen(async () => {
      const neu = daten(
        await supabase
          .from('aufmass_raeume')
          .insert({ aufmass_id: aufmassId, sortierung: (letzter?.sortierung ?? 0) + 1, hoehe_m: letzter?.hoehe_m ?? 2.5 })
          .select()
          .single(),
      )
      setRaeume((alt) => [...alt, { ...neu, aufmass_abzuege: [], aufmass_zeilen: [] }])
    })
  }

  async function raumLoeschen(raum: Raum) {
    geaendert.current.delete(`r:${raum.id}`)
    for (const a of raum.aufmass_abzuege) geaendert.current.delete(`a:${a.id}`)
    for (const z of raum.aufmass_zeilen) geaendert.current.delete(`z:${z.id}`)
    setRaeume((alt) => alt.filter((r) => r.id !== raum.id))
    setRaumWeg(null)
    await einreihen(() => loeschenMitDateien('aufmass_raum', [raum.id], async () => daten(await supabase.from('aufmass_raeume').delete().eq('id', raum.id).select('id'))))
  }

  async function abzugHinzufuegen(raumId: string, art: AbzugArt) {
    const standard = STANDARD_ABZUG[art]
    await einreihen(async () => {
      const neu = daten(
        await supabase
          .from('aufmass_abzuege')
          .insert({ raum_id: raumId, art, bezeichnung: standard.bezeichnung, breite_m: standard.breite_m, hoehe_m: standard.hoehe_m })
          .select()
          .single(),
      ) as Abzug
      setRaeume((alt) => alt.map((r) => (r.id === raumId ? { ...r, aufmass_abzuege: [...r.aufmass_abzuege, neu] } : r)))
    })
  }

  async function abzugLoeschen(raumId: string, id: string) {
    geaendert.current.delete(`a:${id}`)
    setRaeume((alt) => alt.map((r) => (r.id === raumId ? { ...r, aufmass_abzuege: r.aufmass_abzuege.filter((a) => a.id !== id) } : r)))
    await einreihen(async () => daten(await supabase.from('aufmass_abzuege').delete().eq('id', id).select('id')))
  }

  const vobUmschalten = useMutation({
    mutationFn: async (wert: boolean) => daten(await supabase.from('aufmasse').update({ vob_uebermessen: wert }).eq('id', aufmassId).select('id')),
    onMutate: (wert) => setVob(wert),
    onError: (e) => {
      setVob(aufmass.vob_uebermessen)
      toast.error(e.message)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aufmasse'] }),
  })

  const loeschen = useMutation({
    mutationFn: async () => {
      geaendert.current.clear()
      await loeschenMitDateien('aufmass_raum', raeume.map((r) => r.id), () =>
        loeschenMitDateien('aufmass', [aufmassId], async () => daten(await supabase.from('aufmasse').delete().eq('id', aufmassId).select('id'))),
      )
    },
    onSuccess: () => {
      toast.success('Aufmaß gelöscht')
      void queryClient.invalidateQueries({ queryKey: ['aufmasse'] })
      void navigate({ to: '/aufmass' })
    },
    onError: (e) => toast.error(e.message),
  })

  const ergebnisse = useMemo(() => raeume.map((r) => raumRechnen(masse(r), vob)), [raeume, vob])
  const summen = useMemo(() => aufmassSummen(ergebnisse), [ergebnisse])
  const zeilenMengen = useMemo(() => raeume.map((r, i) => r.aufmass_zeilen.map((z) => zeilenMenge(z, masse(r), ergebnisse[i]))), [raeume, ergebnisse])
  // Solange es die Leistung im Katalog gibt, gelten Bezeichnung und Einheit von dort.
  const anzeige = useMemo(() => {
    const namen = new Map(katalogNamen.map((k) => [k.id, k]))
    return (z: RaumZeile) => {
      const k = z.katalog_id ? namen.get(z.katalog_id) : undefined
      return k ? { kurztext: k.kurztext, einheit: k.einheit } : { kurztext: z.kurztext, einheit: z.einheit }
    }
  }, [katalogNamen])
  const zeilenRaeume: ZeilenRaum[] = useMemo(
    () => raeume.map((r, i) => ({ bezeichnung: r.bezeichnung, zeilen: r.aufmass_zeilen.map((z, j) => ({ katalog_id: z.katalog_id, ...anzeige(z), menge: zeilenMengen[i][j].menge })) })),
    [raeume, zeilenMengen, anzeige],
  )
  const leistungen = useMemo(() => zeilenSummen(zeilenRaeume), [zeilenRaeume])
  const kunde = aufmass.kunden
  const raumName = (r: Raum | undefined, i: number) => r?.bezeichnung.trim() || `Raum ${i + 1}`
  /** Der nächste Raum davor, der schon Leistungen hat. */
  const vorlageFuer = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (raeume[j].aufmass_zeilen.length > 0) return j
    return undefined
  }

  return (
    <>
      <div className="print:hidden">
        <Seitenkopf
          titel={aufmass.titel}
          zurueck={{ to: '/aufmass' }}
          badge={angebot && <Badge variante={ANGEBOT_STATUS[angebot.status].variante}>Angebot {angebot.nummer}</Badge>}
          untertitel={
            <>
              <Link to="/kunden/$kundeId" params={{ kundeId: aufmass.kunde_id }} className="font-semibold hover:text-signal-hover">
                {kunde?.anzeigename}
              </Link>
              {aufmass.objekte && ` · ${aufmass.objekte.bezeichnung}`} · {datum(aufmass.datum)}
            </>
          }
          aktionen={
            <>
              {buero && abo.schreibbar && (
                <Knopf onClick={() => setDialog('blitz')} disabled={summen.raeume === 0}>
                  <Zap className="h-4 w-4" />
                  Blitzangebot
                </Knopf>
              )}
              {angebot && (
                <Link
                  to="/angebote/$angebotId"
                  params={{ angebotId: angebot.id }}
                  className="inline-flex h-10 items-center gap-2 rounded-knopf border border-linie-stark bg-white px-4 font-semibold hover:bg-beton"
                >
                  <FileText className="h-4 w-4" />
                  <span className="max-sm:hidden">Zum Angebot</span>
                </Link>
              )}
              <Menue
                ausloeser={
                  <Knopf variante="sekundaer" groesse="icon" aria-label="Weitere Aktionen">
                    <MoreHorizontal className="h-4 w-4" />
                  </Knopf>
                }
              >
                <MenuePunkt icon={Printer} onSelect={() => void sichern().then(() => window.print())}>
                  Aufmaßblatt drucken
                </MenuePunkt>
                {!gesperrt && (
                  <>
                    <MenuePunkt icon={Pencil} onSelect={() => setDialog('kopf')}>
                      Titel und Datum ändern
                    </MenuePunkt>
                    <MenueTrenner />
                    <MenuePunkt icon={Trash2} gefahr onSelect={() => setDialog('loeschen')}>
                      Aufmaß löschen
                    </MenuePunkt>
                  </>
                )}
              </Menue>
            </>
          }
        />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="order-2 flex min-w-0 flex-col gap-4 xl:order-1">
            {raeume.map((raum, i) => (
              <RaumKarte
                key={raum.id}
                raum={raum}
                nummer={i + 1}
                ergebnis={ergebnisse[i]}
                gesperrt={gesperrt}
                onAendern={(w) => raumAendern(raum.id, w)}
                onVerlassen={() => speichern(`r:${raum.id}`)}
                onLoeschen={() => setRaumWeg(raum)}
                onAbzugNeu={(art) => void abzugHinzufuegen(raum.id, art)}
                onAbzugAendern={(id, w) => abzugAendern(raum.id, id, w)}
                onAbzugVerlassen={(id) => speichern(`a:${id}`)}
                onAbzugLoeschen={(id) => void abzugLoeschen(raum.id, id)}
              >
                <RaumZeilen
                  zeilen={raum.aufmass_zeilen}
                  mengen={zeilenMengen[i]}
                  anzeige={anzeige}
                  gesperrt={gesperrt}
                  vorlage={vorlageFuer(i) === undefined ? undefined : raumName(raeume[vorlageFuer(i)!], vorlageFuer(i)!)}
                  onNeu={() => setLeistungenFuer(raum.id)}
                  onUebernehmen={() => void zeilenUebernehmen(raum.id, raeume[vorlageFuer(i)!].id)}
                  onAendern={(id, w) => zeileAendern(raum.id, id, w)}
                  onVerlassen={(id) => speichern(`z:${id}`)}
                  onLoeschen={(id) => void zeileLoeschen(raum.id, id)}
                />
              </RaumKarte>
            ))}
            {!gesperrt && (
              <Knopf variante="sekundaer" className="self-start" onClick={() => void raumHinzufuegen()}>
                <Plus className="h-4 w-4" />
                Raum
              </Knopf>
            )}
            {raeume.length === 0 && <p className="text-grau">Noch kein Raum. Leg den ersten an und trag Länge, Breite und Höhe ein.</p>}
            {leistungen.length > 0 && <LeistungenGesamt leistungen={leistungen} className="xl:hidden" />}
          </div>

          <aside className="order-1 xl:order-2">
            <Karte className="xl:sticky xl:top-20">
              <div className="grid grid-cols-3 gap-x-3 gap-y-4 p-5 xl:grid-cols-2">
                <Summe label="Wand" wert={`${flaeche(summen.wand)} m²`} stark />
                <Summe label="Decke" wert={`${flaeche(summen.decke)} m²`} stark />
                <Summe label="Boden" wert={`${flaeche(summen.boden)} m²`} />
                <Summe label="Umfang" wert={`${flaeche(summen.umfang)} m`} />
                <Summe label="Türen" wert={String(summen.tueren)} />
                <Summe label="Fenster" wert={String(summen.fenster)} />
              </div>
              <label className="flex items-start gap-2.5 border-t border-linie p-5">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={vob} disabled={gesperrt} onChange={(e) => vobUmschalten.mutate(e.target.checked)} />
                <span>
                  <span className="font-semibold">Nach VOB übermessen</span>
                  <span className="block text-sm text-grau">
                    Öffnungen bis {mengeText(UEBERMESSEN_BIS_M2)} m² zählen als Wand und werden nicht abgezogen (DIN 18363).
                  </span>
                </span>
              </label>
              {summen.abzug > 0 && <p className="border-t border-linie px-5 py-3 text-sm text-grau">Abgezogen: {flaeche(summen.abzug)} m² Öffnungen.</p>}
              {aufmass.notiz && <p className="whitespace-pre-wrap border-t border-linie px-5 py-3 text-sm">{aufmass.notiz}</p>}
            </Karte>
            {leistungen.length > 0 && <LeistungenGesamt leistungen={leistungen} className="mt-4 max-xl:hidden" />}
            <Meldung variante="stahl" className="mt-4 text-sm max-xl:hidden">
              Polier rechnet aus deinen Maßen. Ob sie stimmen, prüfst und verantwortest du.
            </Meldung>
          </aside>
        </div>
      </div>

      <Aufmassblatt betrieb={betrieb.name} titel={aufmass.titel} kunde={kunde?.anzeigename ?? ''} ort={kunde ? anschrift(kunde) : ''} datumText={datum(aufmass.datum)} raeume={raeume} ergebnisse={ergebnisse} summen={summen} vob={vob} zeilenRaeume={zeilenRaeume} leistungen={leistungen} />

      <Dialog offen={dialog === 'kopf'} onOffen={(o) => !o && setDialog(null)} titel="Aufmaß bearbeiten" breite="schmal">
        <Formular
          key={aufmass.aktualisiert_am}
          felder={[
            { name: 'titel', label: 'Titel', pflicht: true, spalten: 2 },
            { name: 'datum', label: 'Datum', art: 'datum', pflicht: true, spalten: 2 },
            { name: 'notiz', label: 'Notiz', art: 'mehrzeilig', platzhalter: 'Untergrund, Besonderheiten, Absprachen' },
          ]}
          start={{ titel: aufmass.titel, datum: aufmass.datum, notiz: aufmass.notiz }}
          absenden="Speichern"
          onAbbrechen={() => setDialog(null)}
          onAbsenden={async (w) => {
            daten(await supabase.from('aufmasse').update({ titel: w.titel, datum: w.datum, notiz: w.notiz }).eq('id', aufmassId).select('id'))
            await queryClient.invalidateQueries({ queryKey: ['aufmasse'] })
            toast.success('Gespeichert')
            setDialog(null)
          }}
        />
      </Dialog>

      <Bestaetigen
        offen={dialog === 'loeschen'}
        onOffen={(o) => !o && setDialog(null)}
        titel="Aufmaß löschen?"
        text={`„${aufmass.titel}“ wird mit allen Räumen und Fotos gelöscht. Ein daraus erstelltes Angebot bleibt erhalten.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() => loeschen.mutate()}
      />
      <Bestaetigen
        offen={raumWeg !== null}
        onOffen={(o) => !o && setRaumWeg(null)}
        titel="Raum löschen?"
        text={`„${raumWeg?.bezeichnung || 'Raum'}“ wird mit Abzügen und Fotos gelöscht.`}
        aktion="Löschen"
        gefahr
        onBestaetigt={() => raumWeg && void raumLoeschen(raumWeg)}
      />
      {dialog === 'blitz' && (
        <BlitzDialog
          offen
          onOffen={(o) => !o && setDialog(null)}
          aufmass={aufmass}
          raeume={raeume.map((r, i) => ({ bezeichnung: r.bezeichnung, ergebnis: ergebnisse[i] }))}
          summen={summen}
          zeilenRaeume={zeilenRaeume}
          sichern={sichern}
        />
      )}
      {leistungenFuer !== null && (
        <LeistungenDialog
          offen
          onOffen={(o) => !o && setLeistungenFuer(null)}
          raum={raumName(
            raeume.find((r) => r.id === leistungenFuer),
            raeume.findIndex((r) => r.id === leistungenFuer),
          )}
          buero={buero}
          onWaehlen={(neue) => zeilenHinzufuegen(leistungenFuer, neue)}
        />
      )}
    </>
  )
}

function LeistungenGesamt({ leistungen, className }: { leistungen: ReturnType<typeof zeilenSummen>; className?: string }) {
  return (
    <Karte className={className}>
      <div className="p-5">
        <div className="eyebrow mb-2">Leistungen gesamt</div>
        <ul className="flex flex-col gap-2">
          {leistungen.map((l, i) => (
            <li key={i} className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 leading-snug">{l.kurztext}</span>
              <span className="zahl whitespace-nowrap font-medium">
                {mengeText(l.menge)} {l.einheit}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Karte>
  )
}

function Summe({ label, wert, stark }: { label: string; wert: string; stark?: boolean }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className={`zahl mt-0.5 whitespace-nowrap ${stark ? 'text-[20px] font-medium' : ''}`}>{wert}</div>
    </div>
  )
}

interface RaumKarteProps {
  raum: Raum
  nummer: number
  ergebnis: RaumErgebnis
  gesperrt: boolean
  onAendern: (werte: Partial<RaumFelder>) => void
  onVerlassen: () => void
  onLoeschen: () => void
  onAbzugNeu: (art: AbzugArt) => void
  onAbzugAendern: (id: string, werte: Partial<AbzugFelder>) => void
  onAbzugVerlassen: (id: string) => void
  onAbzugLoeschen: (id: string) => void
  /** Die Leistungen des Raums, zwischen Ergebnis und Fotos */
  children?: React.ReactNode
}

function RaumKarte({ raum, nummer, ergebnis, gesperrt, onAendern, onVerlassen, onLoeschen, onAbzugNeu, onAbzugAendern, onAbzugVerlassen, onAbzugLoeschen, children }: RaumKarteProps) {
  const [zuschlaege, setZuschlaege] = useState(raum.zusatz_wand_m2 !== 0 || raum.zusatz_decke_m2 !== 0)
  const verlassen = (fn: () => void) => (e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) fn()
  }
  const mass = (feld: 'laenge_m' | 'breite_m' | 'hoehe_m', label: string) => (
    <label className="min-w-0">
      <span className="eyebrow mb-0.5 block">{label}</span>
      <MengeEingabe wert={raum[feld] || null} disabled={gesperrt} placeholder="0,00" onWert={(w) => onAendern({ [feld]: Math.max(0, w ?? 0) })} aria-label={`${label} in Metern`} />
    </label>
  )

  return (
    <Karte>
      <div onBlur={verlassen(onVerlassen)}>
        <div className="flex items-center gap-2 border-b border-linie px-4 py-3">
          <span className="zahl flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-graphit text-xs font-medium text-white">{nummer}</span>
          <Eingabe
            value={raum.bezeichnung}
            disabled={gesperrt}
            onChange={(e) => onAendern({ bezeichnung: e.target.value })}
            placeholder="Raum, z. B. Wohnzimmer"
            className="font-semibold"
            aria-label={`Bezeichnung Raum ${nummer}`}
          />
          {!gesperrt && (
            <Knopf variante="still" groesse="klein" className="w-8 shrink-0 px-0" onClick={onLoeschen} aria-label={`Raum ${nummer} löschen`}>
              <Trash2 className="h-4 w-4" />
            </Knopf>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3 px-4 pt-4">
          {mass('laenge_m', 'Länge m')}
          {mass('breite_m', 'Breite m')}
          {mass('hoehe_m', 'Höhe m')}
        </div>
        {zuschlaege ? (
          <div className="grid grid-cols-2 gap-3 px-4 pt-3">
            <label className="min-w-0">
              <span className="eyebrow mb-0.5 block">Zuschlag Wand m²</span>
              <MengeEingabe wert={raum.zusatz_wand_m2 || null} disabled={gesperrt} placeholder="0" onWert={(w) => onAendern({ zusatz_wand_m2: w ?? 0 })} aria-label="Zuschlag Wand in Quadratmetern" />
            </label>
            <label className="min-w-0">
              <span className="eyebrow mb-0.5 block">Zuschlag Decke m²</span>
              <MengeEingabe wert={raum.zusatz_decke_m2 || null} disabled={gesperrt} placeholder="0" onWert={(w) => onAendern({ zusatz_decke_m2: w ?? 0 })} aria-label="Zuschlag Decke in Quadratmetern" />
            </label>
            <p className="col-span-2 -mt-1 text-sm text-grau">Für Nischen, Schrägen und Vorsprünge. Mit Minus ziehst du ab.</p>
          </div>
        ) : (
          !gesperrt && (
            <button type="button" onClick={() => setZuschlaege(true)} className="mx-4 mt-2 text-sm font-semibold text-grau hover:text-graphit">
              Nische, Schräge oder Vorsprung ergänzen
            </button>
          )
        )}
      </div>

      <div className="px-4 pt-4">
        {raum.aufmass_abzuege.length > 0 && (
          <ul className="mb-2 flex flex-col gap-2">
            {raum.aufmass_abzuege.map((a) => (
              <li key={a.id} onBlur={verlassen(() => onAbzugVerlassen(a.id))} className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_2.9rem_2rem] items-end gap-2">
                <label className="min-w-0">
                  <span className="eyebrow mb-0.5 block">Abzug</span>
                  <Auswahl
                    value={a.art}
                    disabled={gesperrt}
                    onChange={(e) => onAbzugAendern(a.id, { art: e.target.value as AbzugArt, bezeichnung: ABZUG_ARTEN[e.target.value as AbzugArt] })}
                    className="px-2"
                    aria-label="Art des Abzugs"
                  >
                    {(Object.keys(ABZUG_ARTEN) as AbzugArt[]).map((art) => (
                      <option key={art} value={art}>
                        {ABZUG_ARTEN[art]}
                      </option>
                    ))}
                  </Auswahl>
                </label>
                <label className="min-w-0">
                  <span className="eyebrow mb-0.5 block">Breite m</span>
                  <MengeEingabe wert={a.breite_m || null} disabled={gesperrt} onWert={(w) => onAbzugAendern(a.id, { breite_m: Math.max(0, w ?? 0) })} className="px-2" aria-label="Breite des Abzugs in Metern" />
                </label>
                <label className="min-w-0">
                  <span className="eyebrow mb-0.5 block">Höhe m</span>
                  <MengeEingabe wert={a.hoehe_m || null} disabled={gesperrt} onWert={(w) => onAbzugAendern(a.id, { hoehe_m: Math.max(0, w ?? 0) })} className="px-2" aria-label="Höhe des Abzugs in Metern" />
                </label>
                <label className="min-w-0">
                  <span className="eyebrow mb-0.5 block">Anz.</span>
                  <Eingabe
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    value={a.anzahl}
                    disabled={gesperrt}
                    onChange={(e) => onAbzugAendern(a.id, { anzahl: Math.min(99, Math.max(1, Math.trunc(Number(e.target.value)) || 1)) })}
                    className="zahl px-2 text-right"
                    aria-label="Anzahl"
                  />
                </label>
                {!gesperrt && (
                  <Knopf variante="still" groesse="klein" className="mb-1 w-8 px-0" onClick={() => onAbzugLoeschen(a.id)} aria-label="Abzug entfernen">
                    <X className="h-4 w-4" />
                  </Knopf>
                )}
              </li>
            ))}
          </ul>
        )}
        {!gesperrt && (
          <div className="flex flex-wrap gap-2">
            <Knopf variante="sekundaer" groesse="klein" onClick={() => onAbzugNeu('tuer')}>
              <DoorOpen className="h-4 w-4" />
              Tür
            </Knopf>
            <Knopf variante="sekundaer" groesse="klein" onClick={() => onAbzugNeu('fenster')}>
              <SquareDashed className="h-4 w-4" />
              Fenster
            </Knopf>
            <Knopf variante="still" groesse="klein" onClick={() => onAbzugNeu('sonstiges')}>
              <Plus className="h-4 w-4" />
              Öffnung
            </Knopf>
          </div>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-linie bg-beton/60 px-4 py-3 sm:grid-cols-4">
        <Ergebnis label="Wand" wert={`${flaeche(ergebnis.wand)} m²`} zusatz={ergebnis.abzug > 0 ? `${flaeche(ergebnis.wand_brutto)} − ${flaeche(ergebnis.abzug)}` : undefined} />
        <Ergebnis label="Decke" wert={`${flaeche(ergebnis.decke)} m²`} />
        <Ergebnis label="Boden" wert={`${flaeche(ergebnis.boden)} m²`} />
        <Ergebnis label="Umfang" wert={`${flaeche(ergebnis.umfang)} m`} />
      </dl>
      {children}
      <div className="border-t border-linie px-4 py-3">
        <Dateien bezug="aufmass_raum" bezugId={raum.id} kompakt />
      </div>
    </Karte>
  )
}

function Ergebnis({ label, wert, zusatz }: { label: string; wert: string; zusatz?: string }) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd className="zahl font-medium">{wert}</dd>
      {zusatz && <dd className="zahl text-xs text-grau">{zusatz}</dd>}
    </div>
  )
}

/** Das Aufmaßblatt für den Druck: eine Tabelle statt der Eingabefelder. */
function Aufmassblatt({
  betrieb,
  titel,
  kunde,
  ort,
  datumText,
  raeume,
  ergebnisse,
  summen,
  vob,
  zeilenRaeume,
  leistungen,
}: {
  betrieb: string
  titel: string
  kunde: string
  ort: string
  datumText: string
  raeume: Raum[]
  ergebnisse: RaumErgebnis[]
  summen: ReturnType<typeof aufmassSummen>
  vob: boolean
  zeilenRaeume: ZeilenRaum[]
  leistungen: ReturnType<typeof zeilenSummen>
}) {
  return (
    <article className="hidden text-[10.5pt] print:block">
      <header className="flex items-start justify-between border-b-2 border-graphit pb-3">
        <div>
          <p className="font-display text-[20pt] font-semibold leading-none">Aufmaß</p>
          <p className="mt-1 text-[12pt] font-semibold">{titel}</p>
        </div>
        <p className="text-right">
          <span className="font-semibold">{betrieb}</span>
          <br />
          {datumText}
        </p>
      </header>
      <p className="mt-3">
        <span className="font-semibold">{kunde}</span>
        {ort && `, ${ort}`}
      </p>
      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="border-b border-graphit text-left text-[8.5pt] uppercase tracking-wide">
            <th className="py-1.5 pr-2 font-semibold">Nr.</th>
            <th className="py-1.5 pr-2 font-semibold">Raum</th>
            <th className="py-1.5 pr-2 text-right font-semibold">L × B × H m</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Wand brutto</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Abzug</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Wand m²</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Decke m²</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Boden m²</th>
            <th className="py-1.5 text-right font-semibold">Umfang m</th>
          </tr>
        </thead>
        <tbody>
          {raeume.map((r, i) => (
            <tr key={r.id} className="border-b border-linie align-top">
              <td className="zahl py-1.5 pr-2">{i + 1}</td>
              <td className="py-1.5 pr-2">
                {r.bezeichnung || `Raum ${i + 1}`}
                {r.aufmass_abzuege.length > 0 && (
                  <span className="zahl block text-[8.5pt] text-grau">
                    {r.aufmass_abzuege.map((a) => `${a.anzahl} × ${a.bezeichnung || ABZUG_ARTEN[a.art]} ${mengeText(a.breite_m)} × ${mengeText(a.hoehe_m)}`).join(' · ')}
                  </span>
                )}
                {(r.zusatz_wand_m2 !== 0 || r.zusatz_decke_m2 !== 0) && (
                  <span className="zahl block text-[8.5pt] text-grau">
                    Zuschlag Wand {flaeche(r.zusatz_wand_m2)} m², Decke {flaeche(r.zusatz_decke_m2)} m²
                  </span>
                )}
              </td>
              <td className="zahl whitespace-nowrap py-1.5 pr-2 text-right">
                {mengeText(r.laenge_m)} × {mengeText(r.breite_m)} × {mengeText(r.hoehe_m)}
              </td>
              <td className="zahl py-1.5 pr-2 text-right">{flaeche(ergebnisse[i].wand_brutto)}</td>
              <td className="zahl py-1.5 pr-2 text-right">{flaeche(ergebnisse[i].abzug)}</td>
              <td className="zahl py-1.5 pr-2 text-right font-medium">{flaeche(ergebnisse[i].wand)}</td>
              <td className="zahl py-1.5 pr-2 text-right">{flaeche(ergebnisse[i].decke)}</td>
              <td className="zahl py-1.5 pr-2 text-right">{flaeche(ergebnisse[i].boden)}</td>
              <td className="zahl py-1.5 text-right">{flaeche(ergebnisse[i].umfang)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-graphit font-semibold">
            <td />
            <td className="py-1.5 pr-2">Summe</td>
            <td />
            <td className="zahl py-1.5 pr-2 text-right">{flaeche(summen.wand_brutto)}</td>
            <td className="zahl py-1.5 pr-2 text-right">{flaeche(summen.abzug)}</td>
            <td className="zahl py-1.5 pr-2 text-right">{flaeche(summen.wand)}</td>
            <td className="zahl py-1.5 pr-2 text-right">{flaeche(summen.decke)}</td>
            <td className="zahl py-1.5 pr-2 text-right">{flaeche(summen.boden)}</td>
            <td className="zahl py-1.5 text-right">{flaeche(summen.umfang)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-4 text-[9pt] text-grau">
        {vob ? `Öffnungen bis ${mengeText(UEBERMESSEN_BIS_M2)} m² Einzelgröße sind nach VOB/C DIN 18363 übermessen und nicht abgezogen. ` : 'Alle Öffnungen sind abgezogen. '}
        Türen: {summen.tueren}, Fenster: {summen.fenster}. Der Umfang ist um die Türbreiten gekürzt.
      </p>
      {leistungen.length > 0 && (
        <>
          <h2 className="mt-6 font-display text-[14pt] font-semibold">Leistungen</h2>
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr className="border-b border-graphit text-left text-[8.5pt] uppercase tracking-wide">
                <th className="py-1.5 pr-2 font-semibold">Raum</th>
                <th className="py-1.5 pr-2 font-semibold">Leistung</th>
                <th className="py-1.5 pr-2 font-semibold">Menge aus</th>
                <th className="py-1.5 text-right font-semibold">Menge</th>
              </tr>
            </thead>
            <tbody>
              {zeilenRaeume.flatMap((raum, i) =>
                raum.zeilen.map((z, j) => {
                  const zeile = raeume[i].aufmass_zeilen[j]
                  return (
                    <tr key={zeile.id} className="border-b border-linie align-top">
                      <td className="py-1.5 pr-2">{j === 0 ? raum.bezeichnung.trim() || `Raum ${i + 1}` : ''}</td>
                      <td className="py-1.5 pr-2">{z.kurztext}</td>
                      <td className={zeile.quelle === 'formel' ? 'zahl py-1.5 pr-2' : 'py-1.5 pr-2'}>{zeile.quelle === 'formel' ? zeile.formel : ZEILEN_QUELLEN[zeile.quelle]}</td>
                      <td className="zahl whitespace-nowrap py-1.5 text-right">
                        {mengeText(z.menge)} {z.einheit}
                      </td>
                    </tr>
                  )
                }),
              )}
            </tbody>
            <tfoot>
              {leistungen.map((l, i) => (
                <tr key={i} className={i === 0 ? 'border-t-2 border-graphit font-semibold' : 'font-semibold'}>
                  <td className="py-1 pr-2">{i === 0 ? 'Summe' : ''}</td>
                  <td className="py-1 pr-2" colSpan={2}>
                    {l.kurztext}
                  </td>
                  <td className="zahl whitespace-nowrap py-1 text-right">
                    {mengeText(l.menge)} {l.einheit}
                  </td>
                </tr>
              ))}
            </tfoot>
          </table>
        </>
      )}
    </article>
  )
}
