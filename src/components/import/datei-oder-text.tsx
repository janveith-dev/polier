import { useState, type ReactNode } from 'react'
import { FileText } from 'lucide-react'
import { Meldung } from '#/components/ui/bausteine'
import { Textfeld } from '#/components/ui/eingabe'
import { Knopf, knopfKlassen } from '#/components/ui/knopf'
import { MAX_DATEI_BYTES, dateiText, tabelleLesen, type Tabelle } from '#/lib/tabelle-lesen'

/**
 * Schritt 1: CSV-Datei wählen oder aus Excel kopierten Text einfügen. Gelesen wird im Browser,
 * nichts wird verschickt.
 */
export function DateiOderText({ onGelesen, hinweis }: { onGelesen: (tabelle: Tabelle) => void; hinweis: ReactNode }) {
  const [text, setText] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [dateiname, setDateiname] = useState<string | null>(null)

  async function dateiGewaehlt(datei: File | undefined) {
    if (!datei) return
    setFehler(null)
    setDateiname(datei.name)
    if (/\.(xlsx|xls|xlsm|ods|numbers)$/i.test(datei.name)) {
      setFehler('Excel-Dateien kann Polier nicht direkt lesen. Speichere sie in Excel als „CSV (Trennzeichen-getrennt)“ oder kopiere die Zellen und füge sie unten ein.')
      return
    }
    if (datei.size > MAX_DATEI_BYTES) {
      setFehler('Die Datei ist zu groß. Erlaubt sind höchstens 2 MB. Teil sie in mehrere Dateien auf.')
      return
    }
    try {
      onGelesen(tabelleLesen(dateiText(await datei.arrayBuffer())))
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Die Datei lässt sich nicht lesen.')
    }
  }

  function textLesen() {
    setFehler(null)
    try {
      onGelesen(tabelleLesen(text))
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Der Text lässt sich nicht lesen.')
    }
  }

  return (
    <div className="space-y-5 p-5">
      <div className="text-grau">{hinweis}</div>

      <div>
        <h3 className="mb-2">CSV-Datei wählen</h3>
        <div className="flex flex-wrap items-center gap-3">
          <input
            id="import-datei"
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
            className="peer sr-only"
            onChange={(e) => {
              void dateiGewaehlt(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <label htmlFor="import-datei" className={knopfKlassen('sekundaer', 'normal', 'cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-signal/40')}>
            <FileText className="h-4 w-4" aria-hidden />
            Datei auswählen
          </label>
          {dateiname && <span className="min-w-0 break-all text-sm text-grau">{dateiname}</span>}
        </div>
      </div>

      <div className="flex items-center gap-3 text-sm text-grau-hell" aria-hidden>
        <span className="h-px flex-1 bg-linie" />
        oder
        <span className="h-px flex-1 bg-linie" />
      </div>

      <div>
        <label htmlFor="import-text" className="mb-2 block text-[17px] font-semibold">
          Aus Excel kopieren und hier einfügen
        </label>
        <Textfeld
          id="import-text"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Markiere in Excel die Zellen samt Kopfzeile, kopiere sie und füge sie hier ein."
          className="font-mono text-sm"
          spellCheck={false}
        />
        <div className="mt-3">
          <Knopf onClick={textLesen} disabled={text.trim() === ''}>
            Weiter
          </Knopf>
        </div>
      </div>

      {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
    </div>
  )
}
