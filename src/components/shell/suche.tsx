import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Dialog as Radix } from 'radix-ui'
import { FileText, HardHat, Receipt, Search, Users, type LucideIcon } from 'lucide-react'
import { supabase } from '#/lib/supabase'
import { istBuero, useKontext } from '#/lib/kontext'
import { euro } from '#/lib/geld'

interface Treffer {
  schluessel: string
  icon: LucideIcon
  titel: string
  zusatz: string
  oeffnen: () => void
}

/** PostgREST-Filterwert: Zeichen mit Sonderbedeutung im or()-Ausdruck entfernen. */
function sauber(begriff: string): string {
  return begriff.replace(/[%,()*\\]/g, ' ').trim()
}

/** Globale Suche über Kunden, Angebote, Aufträge und Rechnungen (⌘K). */
export function Suche({ offen, onOffen }: { offen: boolean; onOffen: (offen: boolean) => void }) {
  const [eingabe, setEingabe] = useState('')
  const [begriff, setBegriff] = useState('')
  const navigate = useNavigate()
  const buero = istBuero(useKontext().mitarbeiter.rolle)

  useEffect(() => {
    const t = setTimeout(() => setBegriff(sauber(eingabe)), 180)
    return () => clearTimeout(t)
  }, [eingabe])
  useEffect(() => {
    if (!offen) setEingabe('')
  }, [offen])

  const { data: treffer = [], isFetching } = useQuery({
    queryKey: ['suche', begriff, buero],
    enabled: offen && begriff.length >= 2,
    queryFn: async (): Promise<Treffer[]> => {
      const muster = `%${begriff}%`
      const gehe = (fn: () => Promise<void>) => () => {
        onOffen(false)
        void fn()
      }
      const [kunden, auftraege, angebote, rechnungen] = await Promise.all([
        supabase.from('kunden').select('id, anzeigename, nummer, ort').or(`anzeigename.ilike.${muster},nummer.ilike.${muster},ort.ilike.${muster},email.ilike.${muster}`).is('archiviert_am', null).limit(6),
        supabase.from('auftraege').select('id, nummer, titel, kunden(anzeigename)').or(`titel.ilike.${muster},nummer.ilike.${muster}`).limit(6),
        buero
          ? supabase.from('angebote').select('id, nummer, titel, brutto_cents, kunden(anzeigename)').or(`titel.ilike.${muster},nummer.ilike.${muster}`).limit(6)
          : Promise.resolve({ data: [] as never[] }),
        buero
          ? supabase.from('rechnungen').select('id, nummer, titel, brutto_cents, kunden(anzeigename)').or(`titel.ilike.${muster},nummer.ilike.${muster}`).limit(6)
          : Promise.resolve({ data: [] as never[] }),
      ])
      return [
        ...(kunden.data ?? []).map((k) => ({
          schluessel: `k-${k.id}`,
          icon: Users,
          titel: k.anzeigename ?? 'Unbenannt',
          zusatz: [k.nummer, k.ort].filter(Boolean).join(' · '),
          oeffnen: gehe(() => navigate({ to: '/kunden/$kundeId', params: { kundeId: k.id } })),
        })),
        ...(angebote.data ?? []).map((a) => ({
          schluessel: `a-${a.id}`,
          icon: FileText,
          titel: `${a.nummer} · ${a.titel}`,
          zusatz: `${a.kunden?.anzeigename ?? ''} · ${euro(a.brutto_cents)}`,
          oeffnen: gehe(() => navigate({ to: '/angebote/$angebotId', params: { angebotId: a.id } })),
        })),
        ...(auftraege.data ?? []).map((a) => ({
          schluessel: `au-${a.id}`,
          icon: HardHat,
          titel: `${a.nummer} · ${a.titel}`,
          zusatz: a.kunden?.anzeigename ?? '',
          oeffnen: gehe(() => navigate({ to: '/auftraege/$auftragId', params: { auftragId: a.id } })),
        })),
        ...(rechnungen.data ?? []).map((r) => ({
          schluessel: `r-${r.id}`,
          icon: Receipt,
          titel: `${r.nummer ?? 'Entwurf'} · ${r.titel}`,
          zusatz: `${r.kunden?.anzeigename ?? ''} · ${euro(r.brutto_cents)}`,
          oeffnen: gehe(() => navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: r.id } })),
        })),
      ]
    },
  })

  return (
    <Radix.Root open={offen} onOpenChange={onOffen}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-graphit/50" />
        <Radix.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-karte bg-white shadow-karte-hover focus:outline-none">
          <Radix.Title className="sr-only">Suche</Radix.Title>
          <Radix.Description className="sr-only">Kunden, Angebote, Aufträge und Rechnungen durchsuchen</Radix.Description>
          <div className="flex items-center gap-3 border-b border-linie px-4">
            <Search className="h-5 w-5 text-grau" strokeWidth={1.7} />
            <input
              autoFocus
              value={eingabe}
              onChange={(e) => setEingabe(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && treffer[0]) treffer[0].oeffnen()
              }}
              placeholder="Name, Nummer oder Ort"
              className="h-14 flex-1 bg-transparent text-[17px] outline-none placeholder:text-grau-hell"
            />
          </div>
          <div className="max-h-[50vh] overflow-y-auto p-2">
            {begriff.length < 2 ? (
              <p className="px-3 py-6 text-center text-grau">Tippe mindestens zwei Zeichen.</p>
            ) : treffer.length === 0 ? (
              <p className="px-3 py-6 text-center text-grau">{isFetching ? 'Suche …' : `Nichts gefunden für „${begriff}“.`}</p>
            ) : (
              treffer.map((t) => (
                <button key={t.schluessel} onClick={t.oeffnen} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-beton">
                  <t.icon className="h-[18px] w-[18px] shrink-0 text-grau" strokeWidth={1.7} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{t.titel}</span>
                    <span className="block truncate text-sm text-grau">{t.zusatz}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}
