import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Leer, Menue, MenuePunkt, MenueTrenner } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Formular, type FeldDef } from '#/components/formular'
import { mitarbeiterAbfrage, name } from '#/features/mitarbeiter/abfragen'
import { useKontext } from '#/lib/kontext'
import { useTerminartAktiv, useTerminartLoeschen, useTerminartSpeichern, type Terminart } from './abfragen'

const ARTEN = [
  { wert: 'besichtigung', label: 'Besichtigung' },
  { wert: 'wartung', label: 'Wartung' },
  { wert: 'sonstiges', label: 'Sonstiges' },
]

type Werte = {
  bezeichnung: string | null
  beschreibung: string | null
  art: string | null
  dauer_minuten: number | null
  puffer_minuten: number | null
  mitarbeiter_id: string | null
  anfrage_anlegen: boolean
  aktiv: boolean
}

function TerminartDialog({ offen, onOffen, art, anzahl }: { offen: boolean; onOffen: (o: boolean) => void; art?: Terminart; anzahl: number }) {
  const { data: mitarbeiter = [] } = useQuery(mitarbeiterAbfrage)
  const speichern = useTerminartSpeichern()
  const aktive = mitarbeiter.filter((m) => m.aktiv || m.id === art?.mitarbeiter_id)

  const felder: FeldDef<Werte>[] = [
    { name: 'bezeichnung', label: 'Bezeichnung', pflicht: true, spalten: 2, platzhalter: 'Besichtigung vor Ort' },
    { name: 'beschreibung', label: 'Beschreibung', art: 'mehrzeilig', zeilen: 2, hinweis: 'Kunden sehen sie bei der Auswahl, zum Beispiel was sie vorbereiten sollen.' },
    { name: 'art', label: 'Art in der Plantafel', art: 'auswahl', pflicht: true, optionen: ARTEN },
    {
      name: 'mitarbeiter_id',
      label: 'Wer nimmt den Termin wahr',
      art: 'auswahl',
      pflicht: true,
      optionen: aktive.map((m) => ({ wert: m.id, label: name(m) })),
      hinweis: 'Seine Termine in der Plantafel bestimmen, was frei ist.',
    },
    { name: 'dauer_minuten', label: 'Dauer in Minuten', art: 'ganzzahl', pflicht: true },
    { name: 'puffer_minuten', label: 'Puffer in Minuten', art: 'ganzzahl', hinweis: 'Pause vor und nach dem Termin, zum Beispiel für die Fahrt.' },
    { name: 'anfrage_anlegen', label: 'Anfrage in der Pipeline anlegen', art: 'haken', spalten: 2, hinweis: 'Mit jeder Buchung entsteht eine Anfrage im Status „Termin“.' },
    { name: 'aktiv', label: 'Aktiv', art: 'haken', spalten: 2, hinweis: 'Nur aktive Terminarten können Kunden wählen.' },
  ]

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={art ? 'Terminart ändern' : 'Neue Terminart'} breite="normal">
      <Formular<Werte>
        felder={felder}
        start={{
          bezeichnung: art?.bezeichnung ?? null,
          beschreibung: art?.beschreibung ?? null,
          art: art?.art ?? 'besichtigung',
          dauer_minuten: art?.dauer_minuten ?? 60,
          puffer_minuten: art?.puffer_minuten ?? 30,
          mitarbeiter_id: art?.mitarbeiter_id ?? (aktive.length === 1 ? aktive[0].id : null),
          anfrage_anlegen: art?.anfrage_anlegen ?? true,
          aktiv: art?.aktiv ?? true,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (w) => {
          if (w.dauer_minuten === null || w.dauer_minuten < 15 || w.dauer_minuten > 480) throw new Error('Die Dauer liegt zwischen 15 und 480 Minuten.')
          const puffer = w.puffer_minuten ?? 0
          if (puffer < 0 || puffer > 240) throw new Error('Der Puffer liegt zwischen 0 und 240 Minuten.')
          await speichern.mutateAsync({
            id: art?.id,
            werte: {
              bezeichnung: w.bezeichnung!,
              beschreibung: w.beschreibung,
              art: w.art as 'besichtigung' | 'wartung' | 'sonstiges',
              dauer_minuten: w.dauer_minuten,
              puffer_minuten: puffer,
              mitarbeiter_id: w.mitarbeiter_id!,
              anfrage_anlegen: w.anfrage_anlegen,
              aktiv: w.aktiv,
              ...(art ? {} : { sortierung: anzahl }),
            },
          })
          toast.success('Terminart gespeichert')
          onOffen(false)
        }}
      />
    </Dialog>
  )
}

export function TerminartenReiter({ terminarten }: { terminarten: Terminart[] }) {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const { data: mitarbeiter = [] } = useQuery(mitarbeiterAbfrage)
  const loeschen = useTerminartLoeschen()
  const aktivSetzen = useTerminartAktiv()
  const [dialog, setDialog] = useState<{ offen: boolean; art?: Terminart }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<Terminart | null>(null)
  const wer = (id: string) => name(mitarbeiter.find((m) => m.id === id))

  return (
    <>
      <div className="mb-4 flex justify-end">
        {schreibbar && (
          <Knopf onClick={() => setDialog({ offen: true })}>
            <Plus className="h-4 w-4" />
            Neue Terminart
          </Knopf>
        )}
      </div>
      <Karte>
        {terminarten.length === 0 ? (
          <Leer
            icon={CalendarClock}
            titel="Noch keine Terminart"
            text="Eine Terminart ist das, was Kunden buchen, zum Beispiel „Besichtigung vor Ort“ mit 60 Minuten. Ohne Terminart zeigt die Seite nichts an."
            aktion={schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Terminart anlegen</Knopf>}
          />
        ) : (
          <ul className="divide-y divide-linie">
            {terminarten.map((t) => (
              <li key={t.id} className="flex items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="break-words font-semibold">{t.bezeichnung}</span>
                    {!t.aktiv && <Badge>Inaktiv</Badge>}
                    {t.anfrage_anlegen && <Badge variante="stahl">legt Anfrage an</Badge>}
                  </p>
                  {t.beschreibung && <p className="mt-0.5 whitespace-pre-wrap break-words text-grau">{t.beschreibung}</p>}
                  <p className="mt-1 text-sm text-grau">
                    <span className="zahl">{t.dauer_minuten}</span> Minuten, <span className="zahl">{t.puffer_minuten}</span> Minuten Puffer · {wer(t.mitarbeiter_id)}
                  </p>
                </div>
                {schreibbar && (
                  <Menue
                    ausloeser={
                      <Knopf variante="still" groesse="klein" className="-mr-2" aria-label={`Aktionen für ${t.bezeichnung}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Knopf>
                    }
                  >
                    <MenuePunkt icon={Pencil} onSelect={() => setDialog({ offen: true, art: t })}>
                      Ändern
                    </MenuePunkt>
                    <MenuePunkt
                      onSelect={() =>
                        aktivSetzen.mutate({ id: t.id, aktiv: !t.aktiv }, { onSuccess: () => toast.success(t.aktiv ? 'Terminart ist inaktiv' : 'Terminart ist aktiv'), onError: (e) => toast.error(e.message) })
                      }
                    >
                      {t.aktiv ? 'Auf inaktiv setzen' : 'Aktiv setzen'}
                    </MenuePunkt>
                    <MenueTrenner />
                    <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(t)}>
                      Löschen
                    </MenuePunkt>
                  </Menue>
                )}
              </li>
            ))}
          </ul>
        )}
      </Karte>

      <TerminartDialog key={dialog.art?.id ?? 'neu'} offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} art={dialog.art} anzahl={terminarten.length} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Terminart löschen?"
        text={`„${zuLoeschen?.bezeichnung}“ verschwindet von der Buchungsseite. Bereits gebuchte Termine bleiben bestehen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Terminart gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
