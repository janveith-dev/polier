import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Eingabe, Feld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { buchungenAbfrage, buchungsseiteAbfrage, terminartenAbfrage, useBuchungsseiteSpeichern } from '#/features/buchung/abfragen'
import { BuchungenReiter } from '#/features/buchung/buchungen-reiter'
import { AdresseZeile, EinstellungenReiter } from '#/features/buchung/einstellungen-reiter'
import { TerminartenReiter } from '#/features/buchung/terminarten-reiter'
import { kurznameGueltig, kurznameVorschlag } from '#/features/buchung/wochenplan'
import { nurBuero, useKontext } from '#/lib/kontext'

type OnlineReiter = 'buchungen' | 'terminarten' | 'einstellungen'
const REITER: OnlineReiter[] = ['buchungen', 'terminarten', 'einstellungen']

export const Route = createFileRoute('/_app/online-termine')({
  beforeLoad: nurBuero,
  validateSearch: (s: Record<string, unknown>): { reiter?: OnlineReiter } => ({
    reiter: REITER.includes(s.reiter as OnlineReiter) ? (s.reiter as OnlineReiter) : undefined,
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(buchungsseiteAbfrage),
  component: OnlineTermine,
})

function OnlineTermine() {
  const { reiter = 'buchungen' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { abo } = useKontext()
  const seite = useQuery(buchungsseiteAbfrage)
  const arten = useQuery({ ...terminartenAbfrage, enabled: Boolean(seite.data) })
  const buchungen = useQuery({ ...buchungenAbfrage, enabled: Boolean(seite.data) })
  const [einrichten, setEinrichten] = useState(false)

  if (seite.isPending) return <Laden />

  const kopf = (
    <Seitenkopf
      titel="Online-Termine"
      untertitel="Kunden buchen Besichtigungen selbst, ohne Konto. Der Termin landet in der Plantafel."
      badge={seite.data && (seite.data.aktiv ? <Badge variante="erfolg">Eingeschaltet</Badge> : <Badge>Ausgeschaltet</Badge>)}
    />
  )

  if (!seite.data) {
    return (
      <>
        {kopf}
        <Karte>
          <Leer
            icon={CalendarClock}
            titel="Die Buchungsseite ist noch nicht eingerichtet"
            text="Du legst einen Kurznamen fest, Terminarten und einen Wochenplan. Dann gibst du Kunden die Adresse, per Mail, auf der Website oder im Google-Profil."
            aktion={abo.schreibbar && <Knopf onClick={() => setEinrichten(true)}>Einrichten</Knopf>}
          />
        </Karte>
        <EinrichtenDialog offen={einrichten} onOffen={setEinrichten} onFertig={() => void navigate({ search: { reiter: 'terminarten' }, replace: true })} />
      </>
    )
  }

  const terminarten = arten.data ?? []
  const kommend = (buchungen.data ?? []).filter((b) => b.status === 'gebucht' && new Date(b.ende).getTime() >= Date.now()).length

  return (
    <>
      {kopf}
      <div className="mb-4 -mt-2">
        <AdresseZeile slug={seite.data.slug} />
      </div>
      <Reiter
        className="mb-5"
        aktiv={reiter}
        onWechsel={(wert) => void navigate({ search: { reiter: wert }, replace: true })}
        werte={[
          { wert: 'buchungen', label: 'Buchungen', anzahl: kommend },
          { wert: 'terminarten', label: 'Terminarten', anzahl: terminarten.length },
          { wert: 'einstellungen', label: 'Einstellungen' },
        ]}
      />
      {reiter === 'buchungen' && (buchungen.isPending ? <Laden /> : <BuchungenReiter buchungen={buchungen.data ?? []} />)}
      {reiter === 'terminarten' && (arten.isPending ? <Laden /> : <TerminartenReiter terminarten={terminarten} />)}
      {reiter === 'einstellungen' && (arten.isPending ? <Laden /> : <EinstellungenReiter key={seite.data.aktualisiert_am} seite={seite.data} terminarten={terminarten} />)}
    </>
  )
}

function EinrichtenDialog({ offen, onOffen, onFertig }: { offen: boolean; onOffen: (o: boolean) => void; onFertig: () => void }) {
  const { betrieb } = useKontext()
  const speichern = useBuchungsseiteSpeichern()
  const [slug, setSlug] = useState(() => kurznameVorschlag(betrieb.name))
  const [fehler, setFehler] = useState<string | null>(null)

  function absenden(e: React.FormEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!kurznameGueltig(slug)) {
      setFehler('Nur Kleinbuchstaben, Ziffern und Bindestriche, 3 bis 48 Zeichen. Am Anfang und Ende kein Bindestrich.')
      return
    }
    setFehler(null)
    speichern.mutate(
      { neu: true, werte: { slug } },
      {
        onSuccess: () => {
          toast.success('Buchungsseite angelegt. Sie ist noch ausgeschaltet.')
          onOffen(false)
          onFertig()
        },
        onError: (err) => setFehler(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Buchungsseite einrichten" beschreibung="Der Kurzname steht in der Adresse, die Kunden bekommen." breite="schmal">
      <form onSubmit={absenden} noValidate className="flex flex-col gap-3.5">
        <Feld label="Kurzname" pflicht hinweis={`Deine Adresse wird ${window.location.origin}/termin/${slug || '…'}`}>
          {(id) => <Eingabe id={id} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} autoComplete="off" spellCheck={false} maxLength={48} />}
        </Feld>
        {fehler && <Meldung variante="fehler">{fehler}</Meldung>}
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={speichern.isPending}>
            Einrichten
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
