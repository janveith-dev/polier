import { useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { Auswahl, Eingabe, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Meldung } from '#/components/ui/bausteine'
import { katalogAbfrage } from '#/features/katalog/abfragen'
import { daten, supabase } from '#/lib/supabase'
import { useKontext } from '#/lib/kontext'
import { euro, menge as mengeText, zeilenSumme } from '#/lib/geld'
import { MENGENQUELLEN, blitzPositionen, quelleVorschlagen, type BlitzAuswahl, type BlitzRaum, type Mengenquelle } from './blitz'
import type { AufmassSummen } from './rechnen'

interface BlitzDialogProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  aufmass: { id: string; titel: string; kunde_id: string; objekt_id: string | null; anfrage_id: string | null }
  raeume: BlitzRaum[]
  summen: AufmassSummen
  /** Schreibt offene Änderungen am Aufmaß weg, bevor das Angebot entsteht. */
  sichern: () => Promise<void>
}

/** Aus Aufmaß und Katalog ein Angebot: Leistungen wählen, Mengen kommen aus den Flächen. */
export function BlitzDialog({ offen, onOffen, aufmass, raeume, summen, sichern }: BlitzDialogProps) {
  const { betrieb } = useKontext()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: katalog = [], isPending } = useQuery({ ...katalogAbfrage(), enabled: offen })
  const [suche, setSuche] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Record<string, { quelle: Mengenquelle; menge: number }>>({})
  const [jeRaum, setJeRaum] = useState(raeume.length > 1)
  const standardUst = betrieb.kleinunternehmer ? 0 : 19

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return begriff ? katalog.filter((k) => [k.kurztext, k.nummer, k.kategorie].some((w) => w?.toLowerCase().includes(begriff))) : katalog
  }, [katalog, suche])

  const auswahl: BlitzAuswahl[] = katalog.filter((k) => gewaehlt[k.id]).map((k) => ({ leistung: k, quelle: gewaehlt[k.id].quelle, menge: gewaehlt[k.id].menge }))
  const positionen = blitzPositionen(raeume, summen, auswahl, { jeRaum, standardUst })
  const netto = positionen.reduce((s, p) => s + (p.art === 'position' ? zeilenSumme(p.menge ?? 0, p.einzelpreis_cents ?? 0, 0) : 0), 0)

  const mengeVon = (quelle: Mengenquelle, fest: number) => (quelle === 'fest' ? fest : quelle === 'raeume' ? summen.raeume : summen[quelle])

  const anlegen = useMutation({
    mutationFn: async () => {
      await sichern()
      const angebot = daten(
        await supabase
          .from('angebote')
          .insert({ kunde_id: aufmass.kunde_id, objekt_id: aufmass.objekt_id, anfrage_id: aufmass.anfrage_id, titel: aufmass.titel })
          .select('id')
          .single(),
      )
      try {
        daten(
          await supabase
            .from('angebot_positionen')
            .insert(positionen.map((p, i) => ({ ...p, angebot_id: angebot.id, sortierung: i + 1 })), { defaultToNull: false })
            .select('id'),
        )
      } catch (e) {
        // Kein leeres Angebot zurücklassen, wenn die Positionen nicht ankommen.
        await supabase.from('angebote').delete().eq('id', angebot.id)
        throw e
      }
      daten(await supabase.from('aufmasse').update({ angebot_id: angebot.id }).eq('id', aufmass.id).select('id'))
      return angebot.id
    },
    onSuccess: (angebotId) => {
      toast.success('Angebot aus dem Aufmaß angelegt')
      void queryClient.invalidateQueries({ queryKey: ['aufmasse'] })
      void queryClient.invalidateQueries({ queryKey: ['angebote'] })
      void navigate({ to: '/angebote/$angebotId', params: { angebotId } })
    },
    onError: (e) => toast.error(e.message),
  })

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Blitzangebot" beschreibung="Wähl die Leistungen. Die Mengen kommen aus dem Aufmaß, Preise aus dem Katalog." breite="breit">
      {!isPending && katalog.length === 0 ? (
        <Meldung variante="hinweis">
          Dein Leistungskatalog ist noch leer.{' '}
          <Link to="/katalog" className="font-semibold underline">
            Leistungen anlegen
          </Link>
          , dann geht das Blitzangebot.
        </Meldung>
      ) : (
        <>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-grau" strokeWidth={1.7} />
            <Eingabe value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Leistung suchen" className="pl-9" aria-label="Katalog durchsuchen" />
          </div>
          <ul className="-mx-2 max-h-[42vh] divide-y divide-linie overflow-y-auto">
            {gefiltert.map((k) => {
              const g = gewaehlt[k.id]
              return (
                <li key={k.id} className={cn('rounded-lg px-2 py-2.5', g && 'bg-signal-tint/50')}>
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-signal"
                      checked={Boolean(g)}
                      onChange={(e) =>
                        setGewaehlt((alt) => {
                          const neu = { ...alt }
                          if (e.target.checked) neu[k.id] = { quelle: quelleVorschlagen(k), menge: 1 }
                          else delete neu[k.id]
                          return neu
                        })
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{k.kurztext}</span>
                      <span className="zahl block text-sm text-grau">
                        {euro(k.preis_cents)} je {k.einheit}
                      </span>
                    </span>
                  </label>
                  {g && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 pl-7">
                      <span className="text-sm text-grau">Menge aus</span>
                      <Auswahl
                        value={g.quelle}
                        onChange={(e) => setGewaehlt((alt) => ({ ...alt, [k.id]: { ...alt[k.id], quelle: e.target.value as Mengenquelle } }))}
                        className="h-9 w-auto text-sm"
                        aria-label={`Menge für ${k.kurztext} aus`}
                      >
                        {(Object.keys(MENGENQUELLEN) as Mengenquelle[]).map((q) => (
                          <option key={q} value={q}>
                            {MENGENQUELLEN[q]}
                          </option>
                        ))}
                      </Auswahl>
                      {g.quelle === 'fest' ? (
                        <MengeEingabe
                          wert={g.menge}
                          onWert={(w) => setGewaehlt((alt) => ({ ...alt, [k.id]: { ...alt[k.id], menge: w ?? 0 } }))}
                          className="h-9 w-24 text-sm"
                          aria-label={`Menge für ${k.kurztext}`}
                        />
                      ) : (
                        <span className="zahl text-sm">
                          = {mengeText(mengeVon(g.quelle, g.menge))} {k.einheit}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {raeume.length > 1 && (
            <label className="mt-4 flex items-start gap-2.5">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={jeRaum} onChange={(e) => setJeRaum(e.target.checked)} />
              <span>
                <span className="font-semibold">Nach Räumen gliedern</span>
                <span className="block text-sm text-grau">Jeder Raum bekommt einen Titel mit seinen Leistungen. Ohne Haken steht jede Leistung einmal mit der Gesamtmenge im Angebot.</span>
              </span>
            </label>
          )}
          <DialogAktionen>
            <span className="mr-auto self-center text-sm text-grau max-sm:hidden">
              {auswahl.length === 0 ? 'Noch nichts gewählt' : `${positionen.filter((p) => p.art === 'position').length} Positionen · `}
              {auswahl.length > 0 && <span className="zahl font-medium text-graphit">{euro(netto)} netto</span>}
            </span>
            <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
              Abbrechen
            </Knopf>
            <Knopf laedt={anlegen.isPending} disabled={positionen.length === 0} onClick={() => anlegen.mutate()}>
              <Zap className="h-4 w-4" />
              Angebot anlegen
            </Knopf>
          </DialogAktionen>
        </>
      )}
    </Dialog>
  )
}
