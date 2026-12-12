import { Auswahl } from '#/components/ui/eingabe'
import { Tabelle, Td, Th } from '#/components/ui/bausteine'
import type { Tabelle as TabellenDaten } from '#/lib/tabelle-lesen'

export interface Ziel<Z extends string> {
  wert: Z
  label: string
}

const VORSCHAU_ZEILEN = 5

/** Schritt 2: je Spalte der Datei das passende Feld wählen, darunter eine Vorschau. Jedes Feld nur einmal. */
export function Zuordnung<Z extends string>({
  tabelle,
  ziele,
  zuordnung,
  onZuordnung,
}: {
  tabelle: TabellenDaten
  ziele: Ziel<Z>[]
  zuordnung: (Z | null)[]
  onZuordnung: (zuordnung: (Z | null)[]) => void
}) {
  // In der Vorschau reicht der Kurzname ohne Klammerzusatz.
  const labelVon = (z: Z) => (ziele.find((x) => x.wert === z)?.label ?? z).replace(/ \(.*\)$/, '')
  const spalten = tabelle.kopf.map((name, i) => ({ i, name: name || `Spalte ${i + 1}` }))
  const gewaehlt = spalten.filter((s) => zuordnung[s.i] !== null)
  const probe = tabelle.zeilen.slice(0, VORSCHAU_ZEILEN)

  function setzen(i: number, ziel: Z | null) {
    onZuordnung(zuordnung.map((z, j) => (j === i ? ziel : z)))
  }

  return (
    <div>
      <ul className="divide-y divide-linie">
        {spalten.map((s) => {
          const beispiel = tabelle.zeilen.map((z) => z[s.i]).find((w) => w && w.trim() !== '')
          return (
            <li key={s.i} className="grid gap-2 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center sm:gap-4">
              <div className="min-w-0">
                <div className="break-words font-semibold">{s.name}</div>
                <div className="truncate text-sm text-grau">{beispiel ? `z. B. ${beispiel}` : 'Alle Zellen leer'}</div>
              </div>
              <Auswahl value={zuordnung[s.i] ?? ''} onChange={(e) => setzen(s.i, (e.target.value || null) as Z | null)} aria-label={`Feld für Spalte ${s.name}`}>
                <option value="">Nicht übernehmen</option>
                {ziele.map((z) => (
                  <option key={z.wert} value={z.wert} disabled={zuordnung.some((w, j) => w === z.wert && j !== s.i)}>
                    {z.label}
                  </option>
                ))}
              </Auswahl>
            </li>
          )
        })}
      </ul>

      <div className="border-t border-linie">
        <h3 className="px-5 pt-4">Vorschau</h3>
        {gewaehlt.length === 0 ? (
          <p className="px-5 pb-5 pt-1 text-grau">Wähle oben mindestens ein Feld, dann siehst du hier die ersten Zeilen.</p>
        ) : probe.length === 0 ? (
          <p className="px-5 pb-5 pt-1 text-grau">Die Datei hat nur eine Kopfzeile und keine Daten.</p>
        ) : (
          <>
            <p className="px-5 pb-2 pt-1 text-sm text-grau">Die ersten {probe.length} Zeilen so, wie sie übernommen werden.</p>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    {gewaehlt.map((s) => (
                      <Th key={s.i}>{labelVon(zuordnung[s.i] as Z)}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {probe.map((z, r) => (
                    <tr key={r}>
                      {gewaehlt.map((s) => (
                        <Td key={s.i} className="max-w-64 truncate">
                          {z[s.i] || <span className="text-grau-hell">–</span>}
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie border-t border-linie md:hidden">
              {probe.map((z, r) => (
                <li key={r} className="px-5 py-3">
                  <dl className="space-y-0.5 text-sm">
                    {gewaehlt.map((s) => (
                      <div key={s.i} className="flex gap-2">
                        <dt className="w-2/5 shrink-0 text-grau">{labelVon(zuordnung[s.i] as Z)}</dt>
                        <dd className="min-w-0 break-words">{z[s.i] || <span className="text-grau-hell">–</span>}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
