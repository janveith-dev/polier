import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useBlocker, useNavigate } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { GEWERKE, useKontext, type Gewerk } from '#/lib/kontext'
import { useVorlageSpeichern, type Vorlage } from './abfragen'
import { FELD_TYPEN, FELD_TYP_NAMEN, entwurfAus, felderAusEntwurf, felderLesen, type FeldEntwurf, type FeldTyp } from './typen'

type Zeile = FeldEntwurf & { zeile: number }

interface Stand {
  bezeichnung: string
  beschreibung: string
  gewerk: Gewerk | ''
  mitMaengelliste: boolean
  aktiv: boolean
  felder: FeldEntwurf[]
}

const ohneZeile = ({ zeile: _zeile, ...feld }: Zeile): FeldEntwurf => feld

/** Vorlage anlegen oder bearbeiten: Kopfdaten und die Feldliste. */
export function VorlageEditor({ vorlage }: { vorlage?: Vorlage }) {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const speichern = useVorlageSpeichern()
  const naechste = useRef(0)
  const mitZeile = (feld: FeldEntwurf): Zeile => ({ ...feld, zeile: naechste.current++ })

  const start = useMemo<Stand>(
    () => ({
      bezeichnung: vorlage?.bezeichnung ?? '',
      beschreibung: vorlage?.beschreibung ?? '',
      gewerk: vorlage?.gewerk ?? '',
      mitMaengelliste: vorlage?.mit_maengelliste ?? true,
      aktiv: vorlage?.aktiv ?? true,
      felder: felderLesen(vorlage?.felder).map(entwurfAus),
    }),
    [vorlage],
  )
  const [kopf, setKopf] = useState({ bezeichnung: start.bezeichnung, beschreibung: start.beschreibung, gewerk: start.gewerk, mitMaengelliste: start.mitMaengelliste, aktiv: start.aktiv })
  const [zeilen, setZeilen] = useState<Zeile[]>(() => start.felder.map(mitZeile))
  const [fehler, setFehler] = useState<{ text: string; zeile?: number } | null>(null)
  const gespeichert = useRef(false)
  const liste = useRef<HTMLDivElement>(null)

  const geaendert = useMemo(() => JSON.stringify({ ...kopf, felder: zeilen.map(ohneZeile) } satisfies Stand) !== JSON.stringify(start), [kopf, zeilen, start])
  const blocker = useBlocker({ shouldBlockFn: () => geaendert && !gespeichert.current, enableBeforeUnload: () => geaendert && !gespeichert.current, withResolver: true })

  const abschnittsnamen = [...new Set(zeilen.map((z) => z.abschnitt.trim()).filter(Boolean))]
  const aendern = (zeile: number, werte: Partial<FeldEntwurf>) => {
    setZeilen((alt) => alt.map((z) => (z.zeile === zeile ? { ...z, ...werte } : z)))
    if (fehler?.zeile === zeile) setFehler(null)
  }
  const schieben = (index: number, richtung: -1 | 1) =>
    setZeilen((alt) => {
      const ziel = index + richtung
      if (ziel < 0 || ziel >= alt.length) return alt
      const neu = [...alt]
      ;[neu[index], neu[ziel]] = [neu[ziel], neu[index]]
      return neu
    })

  function hinzufuegen() {
    const neu = mitZeile({ schluessel: null, label: '', typ: 'text', einheit: '', optionen: '', pflicht: false, abschnitt: zeilen.at(-1)?.abschnitt ?? '' })
    setZeilen((alt) => [...alt, neu])
    // Nach dem Rendern das neue Feld in den Blick holen und gleich beschriften lassen.
    requestAnimationFrame(() => liste.current?.querySelector<HTMLInputElement>(`[data-zeile="${neu.zeile}"] input`)?.focus())
  }

  function absenden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    if (!kopf.bezeichnung.trim()) return setFehler({ text: 'Gib der Vorlage eine Bezeichnung.' })
    const ergebnis = felderAusEntwurf(zeilen)
    if (!ergebnis.ok) {
      const zeile = zeilen[ergebnis.index]?.zeile
      setFehler({ text: ergebnis.fehler, zeile })
      liste.current?.querySelector(`[data-zeile="${zeile}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    speichern.mutate(
      {
        id: vorlage?.id,
        werte: {
          bezeichnung: kopf.bezeichnung.trim(),
          beschreibung: kopf.beschreibung.trim() || null,
          gewerk: kopf.gewerk || null,
          mit_maengelliste: kopf.mitMaengelliste,
          aktiv: kopf.aktiv,
          felder: ergebnis.felder,
        },
      },
      {
        onSuccess: () => {
          gespeichert.current = true
          toast.success(vorlage ? 'Vorlage gespeichert' : 'Vorlage angelegt')
          void navigate({ to: '/protokolle', search: { reiter: 'vorlagen' } })
        },
        onError: (err) => setFehler({ text: err.message }),
      },
    )
  }

  const gesperrt = !abo.schreibbar

  return (
    <form
      onSubmit={absenden}
      noValidate
      // Enter in einem Feld der langen Liste soll nicht die ganze Vorlage speichern.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') e.preventDefault()
      }}
    >
      <Seitenkopf
        titel={vorlage ? vorlage.bezeichnung : 'Neue Vorlage'}
        zurueck={{ to: '/protokolle', search: { reiter: 'vorlagen' } }}
        untertitel="Änderungen gelten für neue Protokolle. Bereits angelegte behalten ihre Felder."
        aktionen={
          !gesperrt && (
            <Knopf type="submit" laedt={speichern.isPending}>
              Speichern
            </Knopf>
          )
        }
      />

      <fieldset disabled={gesperrt} className="flex min-w-0 max-w-3xl flex-col gap-5">
        <Karte>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 p-4 sm:grid-cols-2 sm:p-5">
            <Feld label="Bezeichnung" pflicht className="sm:col-span-2">
              {(id) => <Eingabe id={id} value={kopf.bezeichnung} onChange={(e) => setKopf((alt) => ({ ...alt, bezeichnung: e.target.value }))} placeholder="z. B. Abnahmeprotokoll" />}
            </Feld>
            <Feld label="Gewerk">
              {(id) => (
                <Auswahl id={id} value={kopf.gewerk} onChange={(e) => setKopf((alt) => ({ ...alt, gewerk: e.target.value as Gewerk | '' }))}>
                  <option value="">Alle Gewerke</option>
                  {(Object.keys(GEWERKE) as Gewerk[]).map((g) => (
                    <option key={g} value={g}>
                      {GEWERKE[g].name}
                    </option>
                  ))}
                </Auswahl>
              )}
            </Feld>
            <Feld label="Beschreibung" className="sm:col-span-2" hinweis="Steht bei der Vorlagenwahl, damit jeder weiß, wofür sie gedacht ist.">
              {(id) => <Textfeld id={id} rows={2} value={kopf.beschreibung} onChange={(e) => setKopf((alt) => ({ ...alt, beschreibung: e.target.value }))} />}
            </Feld>
            <label className="flex items-start gap-2.5 py-1">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={kopf.mitMaengelliste} onChange={(e) => setKopf((alt) => ({ ...alt, mitMaengelliste: e.target.checked }))} />
              <span>
                <span className="font-semibold">Mit Mängelliste</span>
                <span className="block text-sm text-grau">Mängel mit Frist notieren und später abhaken.</span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 py-1">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={kopf.aktiv} onChange={(e) => setKopf((alt) => ({ ...alt, aktiv: e.target.checked }))} />
              <span>
                <span className="font-semibold">Aktiv</span>
                <span className="block text-sm text-grau">Inaktive Vorlagen stehen beim Anlegen nicht zur Wahl.</span>
              </span>
            </label>
          </div>
        </Karte>

        <Karte>
          <KartenKopf titel={zeilen.length === 0 ? 'Felder' : `Felder · ${zeilen.length}`} className="px-4 sm:px-5" />
          <div ref={liste} className="flex flex-col gap-3 p-3 sm:p-4">
            {zeilen.length === 0 && <p className="px-1 py-2 text-grau">Noch kein Feld. Ohne Felder besteht das Protokoll aus Mängelliste, Fotos und Unterschriften.</p>}
            {zeilen.map((z, i) => (
              <FeldZeile
                key={z.zeile}
                feld={z}
                nummer={i + 1}
                erste={i === 0}
                letzte={i === zeilen.length - 1}
                fehler={fehler?.zeile === z.zeile}
                abschnittsliste="protokoll-abschnitte"
                onAendern={(w) => aendern(z.zeile, w)}
                onHoch={() => schieben(i, -1)}
                onRunter={() => schieben(i, 1)}
                onEntfernen={() => setZeilen((alt) => alt.filter((x) => x.zeile !== z.zeile))}
              />
            ))}
            <datalist id="protokoll-abschnitte">
              {abschnittsnamen.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
            {!gesperrt && (
              <Knopf variante="sekundaer" className="h-12 self-start" onClick={hinzufuegen}>
                <Plus className="h-4 w-4" />
                Feld hinzufügen
              </Knopf>
            )}
          </div>
        </Karte>

        {fehler && <Meldung variante="fehler">{fehler.text}</Meldung>}
        {!gesperrt && (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Knopf variante="sekundaer" onClick={() => void navigate({ to: '/protokolle', search: { reiter: 'vorlagen' } })}>
              Abbrechen
            </Knopf>
            <Knopf type="submit" laedt={speichern.isPending}>
              Speichern
            </Knopf>
          </div>
        )}
      </fieldset>

      <Bestaetigen
        offen={blocker.status === 'blocked'}
        onOffen={(offen) => !offen && blocker.reset?.()}
        titel="Änderungen verwerfen?"
        text="Du hast die Vorlage geändert und noch nicht gespeichert."
        aktion="Verwerfen"
        gefahr
        onBestaetigt={() => blocker.proceed?.()}
      />
    </form>
  )
}

function FeldZeile({
  feld,
  nummer,
  erste,
  letzte,
  fehler,
  abschnittsliste,
  onAendern,
  onHoch,
  onRunter,
  onEntfernen,
}: {
  feld: Zeile
  nummer: number
  erste: boolean
  letzte: boolean
  fehler: boolean
  abschnittsliste: string
  onAendern: (werte: Partial<FeldEntwurf>) => void
  onHoch: () => void
  onRunter: () => void
  onEntfernen: () => void
}) {
  const name = feld.label.trim() || `Feld ${nummer}`
  return (
    <div data-zeile={feld.zeile} className={`rounded-kachel border bg-white ${fehler ? 'border-fehler ring-2 ring-fehler/20' : 'border-linie-stark'}`}>
      <div className="flex items-center gap-1 border-b border-linie py-1 pl-3.5 pr-1">
        <span className="eyebrow mr-auto">Feld {nummer}</span>
        <Knopf variante="still" groesse="icon" onClick={onHoch} disabled={erste} aria-label={`${name} nach oben`}>
          <ArrowUp className="h-4 w-4" />
        </Knopf>
        <Knopf variante="still" groesse="icon" onClick={onRunter} disabled={letzte} aria-label={`${name} nach unten`}>
          <ArrowDown className="h-4 w-4" />
        </Knopf>
        <Knopf variante="still" groesse="icon" className="text-fehler" onClick={onEntfernen} aria-label={`${name} entfernen`}>
          <Trash2 className="h-4 w-4" />
        </Knopf>
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 p-3.5 sm:grid-cols-2">
        <Feld label="Bezeichnung" pflicht className="sm:col-span-2">
          {(id) => <Eingabe id={id} value={feld.label} onChange={(e) => onAendern({ label: e.target.value })} placeholder="z. B. Prüfdruck" />}
        </Feld>
        <Feld label="Typ">
          {(id) => (
            <Auswahl id={id} value={feld.typ} onChange={(e) => onAendern({ typ: e.target.value as FeldTyp })}>
              {FELD_TYPEN.map((t) => (
                <option key={t} value={t}>
                  {FELD_TYP_NAMEN[t]}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <Feld label="Abschnitt">
          {(id) => <Eingabe id={id} list={abschnittsliste} value={feld.abschnitt} onChange={(e) => onAendern({ abschnitt: e.target.value })} placeholder="z. B. Prüfung" />}
        </Feld>
        {feld.typ === 'zahl' && (
          <Feld label="Einheit">{(id) => <Eingabe id={id} value={feld.einheit} onChange={(e) => onAendern({ einheit: e.target.value })} placeholder="z. B. bar, min, m²" />}</Feld>
        )}
        {feld.typ === 'auswahl' && (
          <Feld label="Optionen" pflicht className="sm:col-span-2" hinweis="Durch Komma getrennt.">
            {(id) => <Eingabe id={id} value={feld.optionen} onChange={(e) => onAendern({ optionen: e.target.value })} placeholder="z. B. Q1, Q2, Q3, Q4" />}
          </Feld>
        )}
        <label className="flex min-h-10 items-center gap-2.5 sm:col-span-2">
          <input type="checkbox" className="h-4 w-4 accent-signal" checked={feld.pflicht} onChange={(e) => onAendern({ pflicht: e.target.checked })} />
          <span className="font-semibold">Pflichtfeld</span>
          <span className="text-sm text-grau">Ohne Eintrag kein Abschluss.</span>
        </label>
      </div>
    </div>
  )
}
