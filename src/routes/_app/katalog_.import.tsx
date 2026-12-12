import { useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { DateiOderText } from '#/components/import/datei-oder-text'
import { Pruefliste, type PruefZeile } from '#/components/import/pruefliste'
import { Fortschritt, Schritte, Zaehler } from '#/components/import/rahmen'
import { Zuordnung } from '#/components/import/zuordnung'
import { Karte, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Auswahl, Feld } from '#/components/ui/eingabe'
import { Knopf, KnopfLink } from '#/components/ui/knopf'
import {
  aenderung,
  bestandAbgleichen,
  eintragAusZeile,
  KATALOG_ZIELE,
  KATALOG_ZIEL_NAMEN,
  neuerEintrag,
  spaltenErraten,
  type BestandsEintrag,
  type KatalogErgebnis,
  type KatalogWerte,
  type KatalogZuordnung,
} from '#/features/katalog/import'
import { euro } from '#/lib/geld'
import { nurBuero, useKontext } from '#/lib/kontext'
import { fehlertext, supabase, type Neu } from '#/lib/supabase'
import type { Tabelle } from '#/lib/tabelle-lesen'

export const Route = createFileRoute('/_app/katalog_/import')({
  beforeLoad: nurBuero,
  component: KatalogImport,
})

const BLOCK = 100
const PARALLEL = 10
const ZIELE = KATALOG_ZIELE.map((wert) => ({ wert, label: KATALOG_ZIEL_NAMEN[wert] }))

type Modus = 'ueberspringen' | 'aktualisieren'

/** Welche Angaben ein Update ändert, für die Anzeige. */
const FELD_NAMEN: Record<string, string> = {
  nummer: 'Artikelnummer',
  langtext: 'Beschreibung',
  einheit: 'Einheit',
  preis_cents: 'Preis',
  ek_cents: 'Einkaufspreis',
  ust_satz: 'USt',
  kategorie: 'Kategorie',
  leistungsart: 'Art',
  minuten: 'Arbeitszeit',
  aufschlag_prozent: 'Aufschlag',
}

/** Alle Katalogeinträge des Betriebs, auch inaktive, für den Abgleich. */
async function katalogBestand(): Promise<BestandsEintrag[]> {
  const alle: BestandsEintrag[] = []
  for (let von = 0; ; von += 1000) {
    const { data, error } = await supabase.from('katalog').select('id, nummer, kurztext, einheit').order('id').range(von, von + 999)
    if (error) throw new Error(fehlertext(error.message))
    alle.push(...data)
    if (data.length < 1000) return alle
  }
}

interface Zeile extends PruefZeile {
  anlegen: Neu<'katalog'> | null
  aktualisieren: { id: string; werte: Partial<Neu<'katalog'>> } | null
}

function KatalogImport() {
  const { abo, betrieb } = useKontext()
  const queryClient = useQueryClient()
  const standardUst = betrieb.kleinunternehmer ? 0 : 19
  const [schritt, setSchritt] = useState(1)
  const [tabelle, setTabelle] = useState<Tabelle | null>(null)
  const [zuordnung, setZuordnung] = useState<KatalogZuordnung>([])
  const [bestand, setBestand] = useState<BestandsEintrag[] | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [ladefehler, setLadefehler] = useState<string | null>(null)
  const [modus, setModus] = useState<Modus>('ueberspringen')
  const [fortschritt, setFortschritt] = useState<{ fertig: number; gesamt: number } | null>(null)
  const [abbruch, setAbbruch] = useState<{ erledigt: number; gesamt: number; meldung: string } | null>(null)
  const [ergebnis, setErgebnis] = useState<{ angelegt: number; aktualisiert: number } | null>(null)

  const hatBezeichnung = zuordnung.includes('kurztext')

  const pruefung = useMemo(() => {
    if (!tabelle || !bestand) return null
    const ergebnisse: KatalogErgebnis[] = tabelle.zeilen.map((z) => eintragAusZeile(z, zuordnung))
    const abgleich = bestandAbgleichen(
      ergebnisse.map((e) => (e.ok ? e.eintrag : null)),
      bestand,
    )
    const zeilen: Zeile[] = ergebnisse.map((e, i) => {
      const nr = i + 2
      const basis = { nr, anlegen: null, aktualisieren: null }
      if (!e.ok) return { ...basis, titel: tabelle.zeilen[i][zuordnung.indexOf('kurztext')] || (tabelle.zeilen[i].find((c) => c !== '') ?? `Zeile ${nr}`), status: { text: 'Nicht lesbar', variante: 'fehler' }, hinweise: [e.grund] }
      const w: KatalogWerte = e.eintrag
      const a = abgleich[i]
      const detail = [w.nummer, w.preis_cents !== null ? `${euro(w.preis_cents)}${w.einheit ? ` / ${w.einheit}` : ''}` : null].filter(Boolean).join(' · ') || undefined
      const hinweise = [...e.hinweise]
      if (a.grund) hinweise.unshift(a.grund)
      const zeile = { ...basis, nr, titel: w.kurztext, detail, hinweise }
      if (a.status === 'neu') return { ...zeile, status: { text: 'Neu', variante: 'erfolg' }, anlegen: neuerEintrag(w, standardUst) as Neu<'katalog'> }
      if (a.status === 'doppelt_in_datei') return { ...zeile, status: { text: 'Doppelt in der Datei', variante: 'hinweis' } }
      if (modus === 'aktualisieren' && a.id) {
        const werte = aenderung(w) as Partial<Neu<'katalog'>>
        const felder = Object.keys(werte).map((k) => FELD_NAMEN[k] ?? k)
        if (felder.length === 0) return { ...zeile, status: { text: 'Schon vorhanden', variante: 'hinweis' }, hinweise: [...hinweise, 'Nichts zu ändern: keine ausgefüllten Angaben'] }
        return { ...zeile, status: { text: 'Schon vorhanden', variante: 'hinweis' }, hinweise: [...hinweise, `Wird aktualisiert: ${felder.join(', ')}`], aktualisieren: { id: a.id, werte } }
      }
      return { ...zeile, status: { text: 'Schon vorhanden', variante: 'hinweis' } }
    })
    return {
      zeilen,
      neu: zeilen.filter((z) => z.status.text === 'Neu').length,
      vorhanden: zeilen.filter((z) => z.status.variante === 'hinweis').length,
      unlesbar: zeilen.filter((z) => z.status.variante === 'fehler').length,
      anlegen: zeilen.flatMap((z) => (z.anlegen ? [z.anlegen] : [])),
      aktualisieren: zeilen.flatMap((z) => (z.aktualisieren ? [z.aktualisieren] : [])),
    }
  }, [tabelle, bestand, zuordnung, modus, standardUst])

  async function zurPruefung() {
    setLaedt(true)
    setLadefehler(null)
    try {
      setBestand(await katalogBestand())
      setAbbruch(null)
      setSchritt(3)
    } catch (e) {
      setLadefehler(e instanceof Error ? e.message : 'Der Katalog lässt sich nicht laden.')
    } finally {
      setLaedt(false)
    }
  }

  async function importieren() {
    if (!pruefung) return
    const { anlegen, aktualisieren } = pruefung
    const gesamt = anlegen.length + aktualisieren.length
    let angelegt = 0
    let aktualisiert = 0
    setAbbruch(null)
    setFortschritt({ fertig: 0, gesamt })
    try {
      for (let i = 0; i < anlegen.length; i += BLOCK) {
        const block = anlegen.slice(i, i + BLOCK)
        const { error } = await supabase.from('katalog').insert(block)
        if (error) {
          setAbbruch({ erledigt: angelegt + aktualisiert, gesamt, meldung: fehlertext(error.message) })
          return
        }
        angelegt += block.length
        setFortschritt({ fertig: angelegt + aktualisiert, gesamt })
      }
      for (let i = 0; i < aktualisieren.length; i += PARALLEL) {
        const gruppe = aktualisieren.slice(i, i + PARALLEL)
        const antworten = await Promise.all(gruppe.map((u) => supabase.from('katalog').update(u.werte).eq('id', u.id).select('id')))
        aktualisiert += antworten.filter((r) => !r.error && (r.data?.length ?? 0) > 0).length
        setFortschritt({ fertig: angelegt + aktualisiert, gesamt })
        const schlecht = antworten.find((r) => r.error || (r.data?.length ?? 0) === 0)
        if (schlecht) {
          setAbbruch({ erledigt: angelegt + aktualisiert, gesamt, meldung: schlecht.error ? fehlertext(schlecht.error.message) : 'Einen Eintrag gibt es nicht mehr.' })
          return
        }
      }
      setErgebnis({ angelegt, aktualisiert })
    } finally {
      setFortschritt(null)
      await queryClient.invalidateQueries({ queryKey: ['katalog'] })
    }
  }

  function neuBeginnen() {
    setSchritt(1)
    setTabelle(null)
    setBestand(null)
    setZuordnung([])
    setErgebnis(null)
    setAbbruch(null)
  }

  const kopf = <Seitenkopf titel="Katalog importieren" untertitel="Leistungen und Material aus einer Tabelle übernehmen." zurueck={{ to: '/katalog' }} />

  if (!abo.schreibbar) {
    return (
      <>
        {kopf}
        <Meldung>Polier ist gerade im Lesemodus. Solange das so ist, kannst du keinen Katalog importieren.</Meldung>
      </>
    )
  }

  if (ergebnis) {
    const teile = [
      ergebnis.angelegt > 0 && `${ergebnis.angelegt.toLocaleString('de-DE')} neu angelegt`,
      ergebnis.aktualisiert > 0 && `${ergebnis.aktualisiert.toLocaleString('de-DE')} aktualisiert`,
    ].filter(Boolean)
    return (
      <>
        {kopf}
        <Karte className="p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-erfolg-tint text-erfolg">
              <Check className="h-5 w-5" aria-hidden />
            </span>
            <div role="status">
              <h2>Katalog importiert</h2>
              <p className="mt-1 text-grau">{teile.join(', ')}.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <KnopfLink to="/katalog">Zum Katalog</KnopfLink>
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

  const nAnlegen = pruefung?.anlegen.length ?? 0
  const nAktualisieren = pruefung?.aktualisieren.length ?? 0
  const gesamt = nAnlegen + nAktualisieren
  const knopfText =
    modus === 'aktualisieren' && nAktualisieren > 0
      ? nAnlegen === 0
        ? nAktualisieren === 1
          ? '1 Leistung aktualisieren'
          : `${nAktualisieren.toLocaleString('de-DE')} Leistungen aktualisieren`
        : `${nAnlegen.toLocaleString('de-DE')} neu anlegen, ${nAktualisieren.toLocaleString('de-DE')} aktualisieren`
      : gesamt === 1
        ? '1 Leistung importieren'
        : `${gesamt.toLocaleString('de-DE')} Leistungen importieren`
  const teilweiseFertig = abbruch !== null && abbruch.erledigt > 0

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
                  Die erste Zeile muss die Spaltenüberschriften enthalten. Polier erkennt: Artikelnummer, Bezeichnung (Pflicht), Beschreibung, Einheit, Preis (netto), Einkaufspreis, USt, Kategorie, Art (Lohn,
                  Material, Fremdleistung, Gerät), Arbeitszeit in Minuten und Aufschlag. Preise in Euro, netto.
                </p>
                <p className="mt-2">Die Datei bleibt in deinem Browser. Gespeichert wird erst, wenn du im letzten Schritt auf den Knopf zum Importieren drückst.</p>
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
            {!hatBezeichnung && <Meldung variante="hinweis">Ordne eine Spalte der Bezeichnung zu. Ohne sie lässt sich keine Zeile übernehmen.</Meldung>}
            {ladefehler && <Meldung variante="fehler">{ladefehler}</Meldung>}
            <div className="flex flex-wrap gap-2">
              <Knopf variante="sekundaer" onClick={() => setSchritt(1)}>
                Zurück
              </Knopf>
              <Knopf onClick={() => void zurPruefung()} disabled={!hatBezeichnung || tabelle.zeilen.length === 0} laedt={laedt}>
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
            <Feld label="Wenn es einen Eintrag schon gibt" hinweis="Gleiche Artikelnummer, sonst gleiche Bezeichnung und Einheit. Beim Aktualisieren ändert Polier nur Angaben, die in der Datei zugeordnet und nicht leer sind.">
              {(id) => (
                <Auswahl id={id} value={modus} onChange={(e) => setModus(e.target.value as Modus)} className="sm:max-w-sm">
                  <option value="ueberspringen">Überspringen</option>
                  <option value="aktualisieren">Preise und Angaben aktualisieren</option>
                </Auswahl>
              )}
            </Feld>

            {abbruch && (
              <div role="alert">
                <Meldung variante="fehler">
                  <p className="font-semibold">Der Import ist angehalten.</p>
                  <p className="mt-1">
                    {abbruch.erledigt === 0 ? 'Es wurde noch nichts geändert.' : `${abbruch.erledigt.toLocaleString('de-DE')} von ${abbruch.gesamt.toLocaleString('de-DE')} Einträgen sind schon angelegt oder aktualisiert.`} Grund: {abbruch.meldung}
                  </p>
                  {abbruch.erledigt > 0 && <p className="mt-1">Lade die Prüfung neu: Was schon angelegt ist, erkennt Polier dann als „schon vorhanden“.</p>}
                  <div className="mt-3">
                    <Knopf variante="sekundaer" onClick={() => void zurPruefung()} laedt={laedt}>
                      Prüfung neu laden
                    </Knopf>
                  </div>
                </Meldung>
              </div>
            )}

            {fortschritt ? (
              <Fortschritt fertig={fortschritt.fertig} gesamt={fortschritt.gesamt} text={`${fortschritt.fertig.toLocaleString('de-DE')} von ${fortschritt.gesamt.toLocaleString('de-DE')} Einträgen gespeichert …`} />
            ) : (
              <div className="flex flex-wrap gap-2">
                <Knopf variante="sekundaer" onClick={() => setSchritt(2)} disabled={teilweiseFertig}>
                  Zurück
                </Knopf>
                <Knopf onClick={() => void importieren()} disabled={gesamt === 0 || teilweiseFertig}>
                  {knopfText}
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
