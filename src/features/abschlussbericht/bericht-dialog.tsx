import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { Laden, Meldung } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { MAX_FOTOS, fotoKandidatenAbfrage, fotosLesen, useBerichtSpeichern, type Abschlussbericht } from './abfragen'

const HERKUNFT: Record<string, string> = { auftrag: 'Auftrag', bautagebuch: 'Bautagebuch', mangel: 'Mangel' }

/** Bericht schreiben oder ändern: Texte, was der Kunde sieht, Fotos aus den Bildern des Auftrags. */
export function BerichtDialog({ auftragId, bericht, offen, onOffen }: { auftragId: string; bericht: Abschlussbericht | null; offen: boolean; onOffen: (o: boolean) => void }) {
  const kandidaten = useQuery({ ...fotoKandidatenAbfrage(auftragId), enabled: offen })
  const speichern = useBerichtSpeichern(auftragId)
  const [zusammenfassung, setZusammenfassung] = useState(bericht?.zusammenfassung ?? '')
  const [hinweise, setHinweise] = useState(bericht?.hinweise ?? '')
  const [leistungen, setLeistungen] = useState(bericht?.leistungen_zeigen ?? true)
  const [tagebuch, setTagebuch] = useState(bericht?.bautagebuch_zeigen ?? false)
  const [gewaehlt, setGewaehlt] = useState<{ datei_id: string; titel: string }[]>(() => fotosLesen(bericht?.fotos).map((f) => ({ datei_id: f.datei_id, titel: f.titel })))
  const [meldung, setMeldung] = useState<string | null>(null)

  const liste = kandidaten.data ?? []
  const bekannt = new Set(liste.map((k) => k.id))
  // Fotos, deren Datei es nicht mehr gibt, fallen beim Speichern weg.
  const aktiv = kandidaten.data ? gewaehlt.filter((g) => bekannt.has(g.datei_id)) : gewaehlt
  const index = (id: string) => aktiv.findIndex((g) => g.datei_id === id)

  function umschalten(id: string, name: string) {
    setGewaehlt((alt) => {
      if (alt.some((g) => g.datei_id === id)) return alt.filter((g) => g.datei_id !== id)
      if (alt.length >= MAX_FOTOS) return alt
      return [...alt, { datei_id: id, titel: name.replace(/\.[^.]+$/, '').slice(0, 60) }]
    })
  }

  function absenden(e: React.FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    setMeldung(null)
    speichern.mutate(
      {
        zusammenfassung: zusammenfassung.trim() || null,
        hinweise: hinweise.trim() || null,
        leistungen_zeigen: leistungen,
        bautagebuch_zeigen: tagebuch,
        fotos: aktiv.map((g) => ({ datei_id: g.datei_id, titel: g.titel.trim() })),
      },
      {
        onSuccess: () => {
          toast.success('Bericht gespeichert')
          onOffen(false)
        },
        onError: (err) => setMeldung(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Abschlussbericht" beschreibung="Das bekommt der Kunde per Link zu sehen, mit „Sie“ angesprochen und ohne Preise." breite="breit">
      <form onSubmit={absenden} noValidate className="flex flex-col gap-4">
        <Feld label="Zusammenfassung" hinweis="Was wurde gemacht? Zwei, drei Sätze reichen.">
          {(id) => <Textfeld id={id} rows={5} maxLength={8000} value={zusammenfassung} onChange={(e) => setZusammenfassung(e.target.value)} />}
        </Feld>
        <Feld label="Hinweise für den Kunden" hinweis="Pflege, Trocknungszeiten, Garantie, was als Nächstes kommt.">
          {(id) => <Textfeld id={id} rows={3} maxLength={8000} value={hinweise} onChange={(e) => setHinweise(e.target.value)} />}
        </Feld>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">Was der Kunde zusätzlich sieht</legend>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={leistungen} onChange={(e) => setLeistungen(e.target.checked)} />
            <span>
              <span className="font-semibold">Leistungen zeigen</span>
              <span className="block text-sm text-grau">Die Positionen der angenommenen Angebote, mit Menge und Einheit, ohne Preise.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={tagebuch} onChange={(e) => setTagebuch(e.target.checked)} />
            <span>
              <span className="font-semibold">Bautagebuch zeigen</span>
              <span className="block text-sm text-grau">Alle Einträge des Auftrags mit Datum, Wetter und Text.</span>
            </span>
          </label>
          {tagebuch && (
            <Meldung variante="hinweis">
              <strong>Der Kunde liest dann jeden Eintrag im Bautagebuch dieses Auftrags</strong>, auch interne Vermerke. Sieh sie vorher durch.
            </Meldung>
          )}
        </fieldset>

        <div>
          <p className="text-sm font-semibold">
            Fotos <span className="zahl font-normal text-grau">({aktiv.length} von {MAX_FOTOS})</span>
          </p>
          <p className="mb-2 text-sm text-grau">Bilder vom Auftrag, aus dem Bautagebuch und von den Mängeln. Tippe auf ein Foto, um es aufzunehmen.</p>
          {kandidaten.isPending ? (
            <Laden className="py-6" />
          ) : liste.length === 0 ? (
            <p className="rounded-kachel bg-beton px-4 py-3 text-grau">Zu diesem Auftrag gibt es noch keine Bilder. Lade sie unten am Auftrag unter „Dateien“ hoch oder im Bautagebuch.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {liste.map((k) => {
                const i = index(k.id)
                const an = i >= 0
                return (
                  <li key={k.id}>
                    <button
                      type="button"
                      aria-pressed={an}
                      aria-label={`${k.name}, ${HERKUNFT[k.bezug] ?? k.bezug}${an ? `, Foto ${i + 1}` : ''}`}
                      onClick={() => umschalten(k.id, k.name)}
                      className={cn(
                        'relative block aspect-square w-full overflow-hidden rounded-knopf border-2 bg-beton',
                        an ? 'border-signal' : 'border-transparent hover:border-linie-stark',
                      )}
                    >
                      {k.vorschau && <img src={k.vorschau} alt="" loading="lazy" className="h-full w-full object-cover" />}
                      {an && (
                        <span className="absolute right-1 top-1 inline-flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full bg-signal px-1.5 text-xs font-semibold text-white">
                          <Check className="h-3 w-3" strokeWidth={3} />
                          <span className="zahl">{i + 1}</span>
                        </span>
                      )}
                      <span className="absolute inset-x-0 bottom-0 bg-graphit/60 px-1.5 py-0.5 text-left text-[11px] text-white">{HERKUNFT[k.bezug] ?? k.bezug}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {aktiv.length > 0 && (
            <div className="mt-3 flex flex-col gap-2">
              <p className="text-sm font-semibold">Bildunterschriften</p>
              {aktiv.map((g, i) => (
                <div key={g.datei_id} className="flex items-center gap-2">
                  <span className="zahl w-6 text-right text-sm text-grau">{i + 1}</span>
                  <Eingabe
                    aria-label={`Unterschrift Foto ${i + 1}`}
                    maxLength={200}
                    placeholder="Ohne Unterschrift"
                    value={g.titel}
                    onChange={(e) => setGewaehlt((alt) => alt.map((a) => (a.datei_id === g.datei_id ? { ...a, titel: e.target.value } : a)))}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {meldung && <Meldung variante="fehler">{meldung}</Meldung>}
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={speichern.isPending}>
            Bericht speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
