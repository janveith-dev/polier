import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mail, MoreHorizontal, Pencil, Phone, Plus, Trash2, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Menue, MenuePunkt } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { useKontext } from '#/lib/kontext'
import { anschrift } from '#/lib/format'
import { lieferantenAbfrage, useLieferantLoeschen, useLieferantSpeichern, type Lieferant } from './abfragen'

type Werte = {
  name: string
  kundennummer: string | null
  ansprechpartner: string | null
  telefon: string | null
  email: string | null
  strasse: string | null
  plz: string | null
  ort: string | null
  notiz: string | null
  aktiv: boolean
}

const FELDER: FeldDef<Werte>[] = [
  { name: 'name', label: 'Name', pflicht: true, spalten: 2, platzhalter: 'z. B. Farben Großhandel Süd' },
  { name: 'kundennummer', label: 'Deine Kundennummer', hinweis: 'Steht in der Bestellung an den Lieferanten.' },
  { name: 'ansprechpartner', label: 'Ansprechpartner' },
  { name: 'telefon', label: 'Telefon', art: 'tel' },
  { name: 'email', label: 'E-Mail', art: 'email', hinweis: 'Für Bestellungen per E-Mail.' },
  { name: 'strasse', label: 'Straße', spalten: 2 },
  { name: 'plz', label: 'PLZ' },
  { name: 'ort', label: 'Ort' },
  { name: 'notiz', label: 'Notiz', art: 'mehrzeilig', platzhalter: 'Lieferzeiten, Mindestbestellwert, Abholzeiten …' },
  { name: 'aktiv', label: 'Aktiv', art: 'haken', hinweis: 'Inaktive Lieferanten bleiben erhalten, stehen aber nicht mehr zur Auswahl.', spalten: 2 },
]

export function LieferantDialog({
  offen,
  onOffen,
  lieferant,
  onGespeichert,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  lieferant?: Lieferant
  onGespeichert?: (l: Lieferant) => void
}) {
  const speichern = useLieferantSpeichern()
  const start: Werte = {
    name: lieferant?.name ?? '',
    kundennummer: lieferant?.kundennummer ?? null,
    ansprechpartner: lieferant?.ansprechpartner ?? null,
    telefon: lieferant?.telefon ?? null,
    email: lieferant?.email ?? null,
    strasse: lieferant?.strasse ?? null,
    plz: lieferant?.plz ?? null,
    ort: lieferant?.ort ?? null,
    notiz: lieferant?.notiz ?? null,
    aktiv: lieferant?.aktiv ?? true,
  }
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={lieferant ? 'Lieferant bearbeiten' : 'Neuer Lieferant'}>
      <Formular
        key={lieferant?.id ?? 'neu'}
        felder={FELDER}
        start={start}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        onAbsenden={async (werte) => {
          const gespeichert = await speichern.mutateAsync({ id: lieferant?.id, werte })
          toast.success(lieferant ? 'Lieferant gespeichert' : 'Lieferant angelegt')
          onGespeichert?.(gespeichert)
          onOffen(false)
        }}
      />
    </Dialog>
  )
}

export function LieferantenReiter() {
  const { abo } = useKontext()
  const { data: lieferanten = [], isPending } = useQuery(lieferantenAbfrage)
  const loeschen = useLieferantLoeschen()
  const [dialog, setDialog] = useState<{ offen: boolean; lieferant?: Lieferant }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<Lieferant | null>(null)

  return (
    <>
      {abo.schreibbar && (
        <div className="mb-4 flex justify-end">
          <Knopf onClick={() => setDialog({ offen: true })}>
            <Plus className="h-4 w-4" />
            Neuer Lieferant
          </Knopf>
        </div>
      )}
      <Karte>
        {isPending ? (
          <Laden />
        ) : lieferanten.length === 0 ? (
          <Leer
            icon={Truck}
            titel="Noch kein Lieferant"
            text="Leg deine Großhändler an. Dann weiß Polier, bei wem welcher Artikel bestellt wird."
            aktion={abo.schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Lieferant anlegen</Knopf>}
          />
        ) : (
          <ul className="divide-y divide-linie">
            {lieferanten.map((l) => (
              <li key={l.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="break-words">{l.name}</span>
                    {!l.aktiv && <Badge>inaktiv</Badge>}
                  </p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-grau">
                    {l.kundennummer && (
                      <span>
                        Kd.-Nr. <span className="zahl">{l.kundennummer}</span>
                      </span>
                    )}
                    {l.ansprechpartner && <span>{l.ansprechpartner}</span>}
                    {anschrift(l) && <span>{anschrift(l)}</span>}
                  </p>
                  {(l.telefon || l.email) && (
                    <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {l.telefon && (
                        <a href={`tel:${l.telefon.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 font-semibold text-stahl hover:underline">
                          <Phone className="h-3.5 w-3.5" />
                          {l.telefon}
                        </a>
                      )}
                      {l.email && (
                        <a href={`mailto:${l.email}`} className="inline-flex items-center gap-1.5 font-semibold text-stahl hover:underline">
                          <Mail className="h-3.5 w-3.5" />
                          {l.email}
                        </a>
                      )}
                    </p>
                  )}
                  {l.notiz && <p className="mt-1 whitespace-pre-wrap text-sm">{l.notiz}</p>}
                </div>
                {abo.schreibbar && (
                  <Menue
                    ausloeser={
                      <Knopf variante="still" groesse="klein" className="-mr-2" aria-label={`Aktionen für ${l.name}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Knopf>
                    }
                  >
                    <MenuePunkt icon={Pencil} onSelect={() => setDialog({ offen: true, lieferant: l })}>
                      Bearbeiten
                    </MenuePunkt>
                    <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(l)}>
                      Löschen
                    </MenuePunkt>
                  </Menue>
                )}
              </li>
            ))}
          </ul>
        )}
      </Karte>

      <LieferantDialog offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} lieferant={dialog.lieferant} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Lieferant löschen?"
        text={`„${zuLoeschen?.name}“ wird gelöscht. Im Katalog verlieren seine Artikel die Zuordnung.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Lieferant gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => {
              toast.error(e.message, { duration: 8000 })
              setZuLoeschen(null)
            },
          })
        }
      />
    </>
  )
}
