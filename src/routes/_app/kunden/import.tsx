import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { DateiOderText } from '#/components/import/datei-oder-text'
import { Pruefliste, type PruefZeile } from '#/components/import/pruefliste'
import { Fortschritt, Haken, Schritte, Zaehler } from '#/components/import/rahmen'
import { Zuordnung } from '#/components/import/zuordnung'
import { Karte, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Auswahl, Feld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import { doppelteFinden, kundeAusZeile, KUNDEN_ZIELE, KUNDEN_ZIEL_NAMEN, spaltenErraten, type KundenZuordnung, type VorhandenerKunde } from '#/features/kunden/import'
import { nurBuero, useKontext } from '#/lib/kontext'
import { ANFRAGE_QUELLEN } from '#/lib/status'
import { fehlertext, supabase, type Enums, type Neu } from '#/lib/supabase'
import type { Tabelle } from '#/lib/tabelle-lesen'

export const Route = createFileRoute('/_app/kunden/import')({
  beforeLoad: nurBuero,
  component: KundenImport,
})

const BLOCK = 100
const ZIELE = KUNDEN_ZIELE.map((wert) => ({ wert, label: KUNDEN_ZIEL_NAMEN[wert] }))

/** Alle Kunden des Betriebs, auch archivierte, für den Abgleich. */
async function kundenBestand(): Promise<VorhandenerKunde[]> {
  const alle: VorhandenerKunde[] = []
  for (let von = 0; ; von += 1000) {
    const { data, error } = await supabase.from('kunden').select('nummer, firma, vorname, nachname, email, plz').order('id').range(von, von + 999)
    if (error) throw new Error(fehlertext(error.message))
    alle.push(...data)
    if (data.length < 1000) return alle
  }
}

function KundenImport() {
  const { abo } = useKontext()
  const queryClient = useQueryClient()
  const [schritt, setSchritt] = useState(1)
  const [tabelle, setTabelle] = useState<Tabelle | null>(null)
  const [zuordnung, setZuordnung] = useState<KundenZuordnung>([])
  const [bestand, setBestand] = useState<VorhandenerKunde[] | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [ladefehler, setLadefehler] = useState<string | null>(null)
  const [ueberspringen, setUeberspringen] = useState(true)
  const [quelle, setQuelle] = useState<Enums['anfrage_quelle']>('bestandskunde')
  const [fortschritt, setFortschritt] = useState<{ fertig: number; gesamt: number } | null>(null)
  const [abbruch, setAbbruch] = useState<{ angelegt: number; gesamt: number; meldung: string } | null>(null)
  const [angelegt, setAngelegt] = useState<number | null>(null)

  const hatName = zuordnung.some((z) => z === 'firma' || z === 'vorname' || z === 'nachname' || z === 'name')

  const pruefung = useMemo(() => {
    if (!tabelle || !bestand) return null
    const ergebnisse = tabelle.zeilen.map((z) => kundeAusZeile(z, zuordnung))
    const doppelt = doppelteFinden(
      ergebnisse.map((e) => (e.ok ? e.kunde : null)),
      bestand,
    )
    const zeilen: (PruefZeile & { import: boolean; kunde: Neu<'kunden'> | null })[] = ergebnisse.map((e, i) => {
      const nr = i + 2
      if (!e.ok) return { nr, titel: tabelle.zeilen[i].find((c) => c !== '') ?? `Zeile ${nr}`, status: { text: 'Nicht lesbar', variante: 'fehler' }, hinweise: [e.grund], import: false, kunde: null }
      const k = e.kunde
      const d = doppelt[i]
      const hinweise = [...e.hinweise]
      if (d.grund) hinweise.unshift(d.grund)
      if (d.nummerBelegt) hinweise.push(`Kundennummer „${k.nummer}“ ist schon vergeben und bleibt leer`)
      const bekannt = d.status !== 'neu'
      return {
        nr,
        titel: k.firma ?? ([k.vorname, k.nachname].filter(Boolean).join(' ') || `Zeile ${nr}`),
        detail: [[k.plz, k.ort].filter(Boolean).join(' '), k.email].filter(Boolean).join(' · ') || undefined,
        status: d.status === 'neu' ? { text: 'Neu', variante: 'erfolg' } : d.status === 'vorhanden' ? { text: 'Schon vorhanden', variante: 'hinweis' } : { text: 'Doppelt in der Datei', variante: 'hinweis' },
        hinweise,
        import: !bekannt || !ueberspringen,
        kunde: { ...k, nummer: d.nummerBelegt ? null : k.nummer, quelle },
      }
    })
    return {
      zeilen,
      neu: zeilen.filter((z) => z.status.text === 'Neu').length,
      vorhanden: zeilen.filter((z) => z.status.variante === 'hinweis').length,
      unlesbar: zeilen.filter((z) => z.kunde === null).length,
      zuImportieren: zeilen.filter((z) => z.import && z.kunde),
    }
  }, [tabelle, bestand, zuordnung, ueberspringen, quelle])

  async function zurPruefung() {
    setLaedt(true)
    setLadefehler(null)
    try {
      setBestand(await kundenBestand())
      setAbbruch(null)
      setSchritt(3)
    } catch (e) {
      setLadefehler(e instanceof Error ? e.message : 'Die vorhandenen Kunden lassen sich nicht laden.')
    } finally {
      setLaedt(false)
    }
  }

  async function importieren() {
    if (!pruefung) return
    const zeilen = pruefung.zuImportieren.map((z) => z.kunde as Neu<'kunden'>)
    setAbbruch(null)
    setFortschritt({ fertig: 0, gesamt: zeilen.length })
    let fertig = 0
    try {
      for (let i = 0; i < zeilen.length; i += BLOCK) {
        const block = zeilen.slice(i, i + BLOCK)
        const { error } = await supabase.from('kunden').insert(block)
        if (error) {
          setAbbruch({ angelegt: fertig, gesamt: zeilen.length, meldung: fehlertext(error.message) })
          return
        }
        fertig += block.length
        setFortschritt({ fertig, gesamt: zeilen.length })
      }
      setAngelegt(fertig)
    } finally {
      setFortschritt(null)
      await queryClient.invalidateQueries({ queryKey: ['kunden'] })
    }
  }

  function neuBeginnen() {
    setSchritt(1)
    setTabelle(null)
    setBestand(null)
    setZuordnung([])
    setAngelegt(null)
    setAbbruch(null)
  }

  const kopf = <Seitenkopf titel="Kunden importieren" untertitel="Aus einer Tabelle in Polier übernehmen." zurueck={{ to: '/kunden' }} />

  if (!abo.schreibbar) {
    return (
      <>
        {kopf}
        <Meldung>Polier ist gerade im Lesemodus. Solange das so ist, kannst du keine Kunden importieren.</Meldung>
      </>
    )
  }

  if (angelegt !== null) {
    return (
      <>
        {kopf}
        <Karte className="p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-erfolg-tint text-erfolg">
              <Check className="h-5 w-5" aria-hidden />
            </span>
            <div role="status">
              <h2>{angelegt === 1 ? '1 Kunde importiert' : `${angelegt.toLocaleString('de-DE')} Kunden importiert`}</h2>
              <p className="mt-1 text-grau">Die Kunden stehen jetzt in deiner Kundenliste.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <KnopfLink to="/kunden">Zur Kundenliste</KnopfLink>
                <Knopf variante="sekundaer" onClick={neuBeginnen}>
                  Weitere Datei importieren
                </Knopf>
              </div>
            </div>
          </div>
        </Karte>
      </>
    )
  }

  const anzahl = pruefung?.zuImportieren.length ?? 0

  return (
    <>
      {kopf}
      <Schritte aktiv={schritt} namen={['Datei', 'Zuordnung', 'Prüfen']} />

      {schritt === 1 && (
        <Karte>
          <DateiOderText
            hinweis={
              <>
                <p>
                  Die erste Zeile muss die Spaltenüberschriften enthalten. Polier erkennt: Firma, Anrede, Vorname, Nachname (oder Name), E-Mail, Telefon, Mobil, Straße, PLZ, Ort, USt-IdNr., Notiz und
                  Kundennummer. Ohne Kundennummer vergibt Polier die Nummern fortlaufend.
                </p>
                <p className="mt-2">Die Datei bleibt in deinem Browser. Gespeichert wird erst, wenn du im letzten Schritt auf „Importieren“ drückst.</p>
              </>
            }
            onGelesen={(t) => {
              setTabelle(t)
              setZuordnung(spaltenErraten(t.kopf))
              setSchritt(2)
            }}
          />
        </Karte>
      )}

      {schritt === 2 && tabelle && (
        <Karte>
          <div className="border-b border-linie px-5 py-4">
            <h2>Spalten zuordnen</h2>
            <p className="mt-0.5 text-grau">
              {tabelle.zeilen.length.toLocaleString('de-DE')} {tabelle.zeilen.length === 1 ? 'Zeile' : 'Zeilen'} gefunden. Prüfe, welche Spalte welches Feld ist. Jedes Feld geht nur einmal.
            </p>
          </div>
          <Zuordnung tabelle={tabelle} ziele={ZIELE} zuordnung={zuordnung} onZuordnung={setZuordnung} />
          <div className="space-y-3 border-t border-linie p-5">
            {!hatName && <Meldung variante="hinweis">Ordne mindestens eine Spalte für Name oder Firma zu, sonst lässt sich keine Zeile übernehmen.</Meldung>}
            {ladefehler && <Meldung variante="fehler">{ladefehler}</Meldung>}
            <div className="flex flex-wrap gap-2">
              <Knopf variante="sekundaer" onClick={() => setSchritt(1)}>
                Zurück
              </Knopf>
              <Knopf onClick={() => void zurPruefung()} disabled={!hatName || tabelle.zeilen.length === 0} laedt={laedt}>
                Weiter zur Prüfung
              </Knopf>
            </div>
          </div>
        </Karte>
      )}

      {schritt === 3 && pruefung && (
        <div className="space-y-4">
          <Karte className="space-y-5 p-5">
            <div className="flex flex-wrap gap-3">
              <Zaehler zahl={pruefung.neu} label="neu" ton="erfolg" />
              <Zaehler zahl={pruefung.vorhanden} label="schon vorhanden" ton="hinweis" />
              <Zaehler zahl={pruefung.unlesbar} label="nicht lesbar" ton={pruefung.unlesbar > 0 ? 'fehler' : undefined} />
            </div>
            <p className="sr-only" aria-live="polite">
              {pruefung.neu} neu, {pruefung.vorhanden} schon vorhanden, {pruefung.unlesbar} nicht lesbar
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Feld label="Gekommen über">
                {(id) => (
                  <Auswahl id={id} value={quelle} onChange={(e) => setQuelle(e.target.value as Enums['anfrage_quelle'])}>
                    {Object.entries(ANFRAGE_QUELLEN).map(([wert, label]) => (
                      <option key={wert} value={wert}>
                        {label}
                      </option>
                    ))}
                  </Auswahl>
                )}
              </Feld>
              <div className="sm:pt-7">
                <Haken an={ueberspringen} onAn={setUeberspringen}>
                  Schon vorhandene überspringen
                </Haken>
              </div>
            </div>

            {abbruch && (
              <Meldung variante="fehler">
                <p className="font-semibold">Der Import ist angehalten.</p>
                <p className="mt-1">
                  {abbruch.angelegt === 0 ? 'Es wurde noch kein Kunde angelegt.' : `${abbruch.angelegt.toLocaleString('de-DE')} von ${abbruch.gesamt.toLocaleString('de-DE')} Kunden sind schon angelegt.`} Grund: {abbruch.meldung}
                </p>
                {abbruch.angelegt > 0 && <p className="mt-1">Die angelegten erkennt Polier bei einem neuen Versuch als „schon vorhanden“. Lade die Prüfung neu und importiere den Rest.</p>}
                <div className="mt-3">
                  <Knopf variante="sekundaer" onClick={() => void zurPruefung()} laedt={laedt}>
                    Prüfung neu laden
                  </Knopf>
                </div>
              </Meldung>
            )}

            {fortschritt ? (
              <Fortschritt fertig={fortschritt.fertig} gesamt={fortschritt.gesamt} text={`${fortschritt.fertig.toLocaleString('de-DE')} von ${fortschritt.gesamt.toLocaleString('de-DE')} Kunden angelegt …`} />
            ) : (
              <div className="flex flex-wrap gap-2">
                <Knopf variante="sekundaer" onClick={() => setSchritt(2)} disabled={abbruch !== null && abbruch.angelegt > 0}>
                  Zurück
                </Knopf>
                <Knopf onClick={() => void importieren()} disabled={anzahl === 0 || (abbruch !== null && abbruch.angelegt > 0)}>
                  {anzahl === 1 ? '1 Kunde importieren' : `${anzahl.toLocaleString('de-DE')} Kunden importieren`}
                </Knopf>
              </div>
            )}
          </Karte>

          <Karte>
            <Pruefliste zeilen={pruefung.zeilen} />
          </Karte>
        </div>
      )}
    </>
  )
}
