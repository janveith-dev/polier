import { useState, type FormEvent } from 'react'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe, Mail, MessageCircle, Phone, Settings2, StickyNote, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { daten, supabase, type Zeile } from '#/lib/supabase'
import { datumZeit } from '#/lib/format'
import { useKontext } from '#/lib/kontext'

// Zeitleiste zu einem Vorgang: Notizen, Anrufe und alles, was Polier selbst
// einträgt (Versand, Portal-Aufrufe, Annahme).

type Bezug = { kunde_id?: string; anfrage_id?: string; angebot_id?: string; auftrag_id?: string; rechnung_id?: string }
type Art = Zeile<'aktivitaeten'>['art']

const ARTEN: Record<string, { label: string; icon: LucideIcon }> = {
  notiz: { label: 'Notiz', icon: StickyNote },
  anruf: { label: 'Anruf', icon: Phone },
  email: { label: 'E-Mail', icon: Mail },
  whatsapp: { label: 'WhatsApp', icon: MessageCircle },
  termin: { label: 'Termin', icon: StickyNote },
  portal: { label: 'Kundenportal', icon: Globe },
  system: { label: 'Polier', icon: Settings2 },
}

const verlaufAbfrage = (bezug: Bezug) =>
  queryOptions({
    queryKey: ['verlauf', bezug],
    queryFn: async () => {
      let abfrage = supabase.from('aktivitaeten').select('*, mitarbeiter(vorname, nachname)').order('erstellt_am', { ascending: false }).limit(50)
      for (const [spalte, wert] of Object.entries(bezug)) {
        if (wert) abfrage = abfrage.eq(spalte as keyof Bezug, wert)
      }
      return daten(await abfrage)
    },
  })

export function Verlauf({ bezug, weitere }: { bezug: Bezug; weitere?: Bezug }) {
  const { abo } = useKontext()
  const queryClient = useQueryClient()
  const { data: eintraege = [] } = useQuery(verlaufAbfrage(bezug))
  const [text, setText] = useState('')
  const [art, setArt] = useState<Art>('notiz')

  const anlegen = useMutation({
    mutationFn: async () => daten(await supabase.from('aktivitaeten').insert({ ...weitere, ...bezug, art, text: text.trim() }).select('id')),
    onSuccess: () => {
      setText('')
      return queryClient.invalidateQueries({ queryKey: ['verlauf'] })
    },
    onError: (e) => toast.error(e.message),
  })

  function absenden(e: FormEvent) {
    e.preventDefault()
    if (text.trim()) anlegen.mutate()
  }

  return (
    <Karte>
      <KartenKopf titel="Verlauf" />
      {abo.schreibbar && (
        <form onSubmit={absenden} className="flex flex-wrap gap-2 border-b border-linie p-4">
          <Auswahl value={art} onChange={(e) => setArt(e.target.value as Art)} className="w-auto" aria-label="Art des Eintrags">
            {(['notiz', 'anruf', 'email', 'whatsapp'] as const).map((a) => (
              <option key={a} value={a}>
                {ARTEN[a].label}
              </option>
            ))}
          </Auswahl>
          <Eingabe value={text} onChange={(e) => setText(e.target.value)} placeholder="Was war los?" className="min-w-40 flex-1" aria-label="Eintrag" />
          <Knopf type="submit" variante="sekundaer" laedt={anlegen.isPending} disabled={!text.trim()}>
            Eintragen
          </Knopf>
        </form>
      )}
      {eintraege.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch keine Einträge.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {eintraege.map((e) => {
            const a = ARTEN[e.art] ?? ARTEN.notiz
            return (
              <li key={e.id} className="flex gap-3 px-5 py-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-beton">
                  <a.icon className="h-3.5 w-3.5 text-grau" strokeWidth={1.7} />
                </span>
                <div className="min-w-0">
                  <p className="whitespace-pre-wrap wrap-anywhere">{e.text}</p>
                  <p className="text-sm text-grau">
                    {a.label} · {datumZeit(e.erstellt_am)}
                    {e.mitarbeiter && ` · ${e.mitarbeiter.vorname} ${e.mitarbeiter.nachname}`}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Karte>
  )
}
