import { Plus, Trash2 } from 'lucide-react'
import { Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { MAX_FENSTER, TAGE, fensterAendern, fensterEntfernen, fensterHinzufuegen, wochenplanPruefen, type Wochenplan } from './wochenplan'

/** Wochenplan bearbeiten: je Wochentag bis zu vier Fenster von/bis. */
export function WochenplanEditor({ plan, onPlan, gesperrt }: { plan: Wochenplan; onPlan: (plan: Wochenplan) => void; gesperrt?: boolean }) {
  const fehler = wochenplanPruefen(plan)
  return (
    <ul className="divide-y divide-linie rounded-kachel border border-linie" aria-label="Wochenplan">
      {TAGE.map(({ nr, name }) => (
        <li key={nr} className="grid gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[7.5rem_1fr]">
          <div className="pt-2 font-semibold">{name}</div>
          <div className="flex min-w-0 flex-col gap-2">
            {plan[nr].length === 0 && <p className="pt-2 text-grau">Keine Termine</p>}
            {plan[nr].map((f, i) => (
              <div key={i} className="grid max-w-md grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2">
                <Eingabe
                  type="time"
                  step={900}
                  className="zahl"
                  aria-label={`${name}, Fenster ${i + 1}, von`}
                  value={f[0]}
                  disabled={gesperrt}
                  onChange={(e) => onPlan(fensterAendern(plan, nr, i, 0, e.target.value))}
                />
                <span className="text-grau">bis</span>
                <Eingabe
                  type="time"
                  step={900}
                  className="zahl"
                  aria-label={`${name}, Fenster ${i + 1}, bis`}
                  value={f[1]}
                  disabled={gesperrt}
                  onChange={(e) => onPlan(fensterAendern(plan, nr, i, 1, e.target.value))}
                />
                {gesperrt ? <span /> : (
                  <Knopf variante="still" groesse="icon" aria-label={`${name}, Fenster ${i + 1} entfernen`} onClick={() => onPlan(fensterEntfernen(plan, nr, i))}>
                    <Trash2 className="h-4 w-4" />
                  </Knopf>
                )}
              </div>
            ))}
            {fehler[nr] && <p className="text-sm text-fehler">{fehler[nr]}</p>}
            {!gesperrt && plan[nr].length < MAX_FENSTER && (
              <div>
                <Knopf variante="still" groesse="klein" onClick={() => onPlan(fensterHinzufuegen(plan, nr))}>
                  <Plus className="h-4 w-4" />
                  Zeitfenster
                </Knopf>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
