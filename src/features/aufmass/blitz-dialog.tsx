import { useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { Auswahl, Eingabe, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Laden, Meldung, Reiter } from '#/components/ui/bausteine'
import { katalogAbfrage } from '#/features/katalog/abfragen'
import { daten, supabase } from '#/lib/supabase'
import { useKontext } from '#/lib/kontext'
import { euro, menge as mengeText, zeilenSumme } from '#/lib/geld'
import { MENGENQUELLEN, blitzPositionen, quelleVorschlagen, type BlitzAuswahl, type BlitzRaum, type Mengenquelle } from './blitz'
import type { AufmassSummen } from './rechnen'
import { zeilenPositionen, type ZeilenRaum } from './zeilen'

interface BlitzDialogProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  aufmass: { id: string; titel: string; kunde_id: string; objekt_id: string | null; anfrage_id: string | null }
  raeume: BlitzRaum[]
  summen: AufmassSummen
  /** Leistungen je Raum mit ihren Mengen, wie sie im Aufmaß stehen */
  zeilenRaeume: ZeilenRaum[]
  /** Schreibt offene Änderungen am Aufmaß weg, bevor das Angebot entsteht. */
  sichern: () => Promise<void>
}

/**
 * Aus Aufmaß und Katalog ein Angebot. Stehen im Aufmaß Leistungen je Raum,
 * kommen die Positionen von dort. Sonst wählt man Leistungen aus dem Katalog,
 * und die Mengen kommen aus den Flächen.
 */
export function BlitzDialog({ offen, onOffen, aufmass, raeume, summen, zeilenRaeume, sichern }: BlitzDialogProps) {
  const { betrieb } = useKontext()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Auch stillgelegte Leistungen: Eine Raumzeile darf auf sie zeigen und behält dann ihren Preis.
  const { data: alle = [], isPending } = useQuery({ ...katalogAbfrage(false), enabled: offen })
  const katalog = useMemo(() => alle.filter((k) => k.aktiv), [alle])
  const nachId = useMemo(() => new Map(alle.map((k) => [k.id, k])), [alle])
  const zeilenAnzahl = zeilenRaeume.reduce((s, r) => s + r.zeilen.length, 0)
  const [modus, setModus] = useState<'zeilen' | 'katalog'>(zeilenAnzahl > 0 ? 'zeilen' : 'katalog')
  const [suche, setSuche] = useState('')
  const [gewaehlt, setGewaehlt] = useState<Record<string, { quelle: Mengenquelle; menge: number }>>({})
  const [jeRaum, setJeRaum] = useState(raeume.length > 1)
  const standardUst = betrieb.kleinunternehmer ? 0 : 19

  const gefiltert = useMemo(() => {
    const begriff = suche.trim().toLowerCase()
    return begriff ? katalog.filter((k) => [k.kurztext, k.nummer, k.kategorie].some((w) => w?.toLowerCase().includes(begriff))) : katalog
  }, [katalog, suche])

  const auswahl: BlitzAuswahl[] = katalog.filter((k) => gewaehlt[k.id]).map((k) => ({ leistung: k, quelle: gewaehlt[k.id].quelle, menge: gewaehlt[k.id].menge }))
  const positionen = modus === 'zeilen' ? zeilenPositionen(zeilenRaeume, nachId, { jeRaum, standardUst }) : blitzPositionen(raeume, summen, auswahl, { jeRaum, standardUst })
  const echte = positionen.filter((p) => p.art === 'position')
  const netto = echte.reduce((s, p) => s + zeilenSumme(p.menge ?? 0, p.einzelpreis_cents ?? 0, 0), 0)
  const ohnePreis = modus === 'zeilen' ? echte.filter((p) => !p.katalog_id).length : 0
  const ohneMenge = modus === 'zeilen' ? zeilenRaeume.reduce((s, r) => s + r.zeilen.filter((z) => !(z.menge > 0)).length, 0) : 0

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
    <Dialog
      offen={offen}
      onOffen={onOffen}
      titel="Blitzangebot"
      beschreibung={modus === 'zeilen' ? 'Leistungen und Mengen stehen im Aufmaß, die Preise kommen aus dem Katalog.' : 'Wähl die Leistungen. Die Mengen kommen aus dem Aufmaß, Preise aus dem Katalog.'}
      breite="breit"
    >
      {zeilenAnzahl > 0 && (
        <Reiter
          className="mb-4"
          aktiv={modus}
          onWechsel={setModus}
          werte={[
            { wert: 'zeilen', label: 'Aus den Raumzeilen', anzahl: zeilenAnzahl },
            { wert: 'katalog', label: 'Leistungen wählen' },
          ]}
        />
      )}
      {isPending ? (
        <Laden />
      ) : modus === 'zeilen' ? (
        <>
          {echte.length === 0 ? (
            <Meldung variante="hinweis">Noch hat keine Zeile eine Menge. Trag im Aufmaß die Maße ein, dann stehen hier die Positionen.</Meldung>
          ) : (
            <ul className="-mx-2 max-h-[42vh] overflow-y-auto">
              {positionen.map((p, i) =>
                p.art === 'titel' ? (
                  <li key={i} className="eyebrow px-2 pb-1 pt-3 first:pt-0">
                    {p.kurztext}
                  </li>
                ) : (
                  <li key={i} className="flex items-baseline gap-3 border-b border-linie px-2 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold leading-snug">{p.kurztext}</span>
                      <span className="zahl block text-sm text-grau">
                        {mengeText(p.menge ?? 0)} {p.einheit} {p.katalog_id ? `× ${euro(p.einzelpreis_cents ?? 0)}` : '· Preis fehlt'}
                      </span>
                    </span>
                    <span className="zahl whitespace-nowrap">{p.katalog_id ? euro(zeilenSumme(p.menge ?? 0, p.einzelpreis_cents ?? 0, 0)) : '–'}</span>
                  </li>
                ),
              )}
            </ul>
          )}
          {(ohnePreis > 0 || ohneMenge > 0) && (
            <Meldung variante="hinweis" className="mt-3 text-sm">
              {ohnePreis > 0 && <p>{ohnePreis === 1 ? 'Eine Position steht' : `${ohnePreis} Positionen stehen`} nicht im Katalog. Den Preis trägst du im Angebot nach.</p>}
              {ohneMenge > 0 && (
                <p>
                  {ohneMenge === 1 ? 'Eine Zeile hat' : `${ohneMenge} Zeilen haben`} keine Menge und {ohneMenge === 1 ? 'kommt' : 'kommen'} nicht ins Angebot.
                </p>
              )}
            </Meldung>
          )}
        </>
      ) : katalog.length === 0 ? (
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
        </>
      )}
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
          {echte.length === 0 ? (modus === 'zeilen' ? 'Keine Positionen' : 'Noch nichts gewählt') : `${echte.length} ${echte.length === 1 ? 'Position' : 'Positionen'} · `}
          {echte.length > 0 && <span className="zahl font-medium text-graphit">{euro(netto)} netto</span>}
        </span>
        <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
          Abbrechen
        </Knopf>
        <Knopf laedt={anlegen.isPending} disabled={isPending || echte.length === 0} onClick={() => anlegen.mutate()}>
          <Zap className="h-4 w-4" />
          Angebot anlegen
        </Knopf>
      </DialogAktionen>
    </Dialog>
  )
}
