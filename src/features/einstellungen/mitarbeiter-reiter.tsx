import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, Badge, Karte, KartenKopf, Laden, Leer, Meldung, type BadgeVariante } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { Formular, type FeldDef } from '#/components/formular'
import { mitarbeiterAbfrage, name, type Mitarbeiter } from '#/features/mitarbeiter/abfragen'
import { cn } from '#/lib/cn'
import { MITARBEITER_FARBEN, textfarbeAuf } from '#/lib/design-farbwerte'
import { initialen } from '#/lib/format'
import { ROLLEN_NAMEN, useKontext, type Rolle } from '#/lib/kontext'
import { useMitarbeiterLoeschen, useMitarbeiterSpeichern } from './abfragen'
import { TARIF, preis } from './preise'

const FARBNAMEN = ['Stahl', 'Signal', 'Maß', 'Erfolg', 'Fehler', 'Grau', 'Graphit', 'Violett'] as const

type Werte = {
  vorname: string
  nachname: string | null
  email: string | null
  telefon: string | null
  rolle: Rolle
  stundensatz_cents: number | null
  aktiv: boolean
}

const FELDER: FeldDef<Werte>[] = [
  { name: 'vorname', label: 'Vorname', pflicht: true },
  { name: 'nachname', label: 'Nachname' },
  { name: 'email', label: 'E-Mail', art: 'email', hinweis: 'Mit dieser Adresse registriert sich die Person selbst.' },
  { name: 'telefon', label: 'Telefon', art: 'tel' },
  {
    name: 'rolle',
    label: 'Rolle',
    art: 'auswahl',
    pflicht: true,
    optionen: (Object.keys(ROLLEN_NAMEN) as Rolle[]).map((r) => ({ wert: r, label: ROLLEN_NAMEN[r] })),
    hinweis: 'Inhaber sehen alles. Büro sieht kein Abo und keine Einstellungen. Monteure sehen keine Preise.',
  },
  { name: 'stundensatz_cents', label: 'Stundensatz netto', art: 'betrag', platzhalter: 'wie im Betrieb', hinweis: 'Leer lassen, wenn der Satz des Betriebs gilt.' },
  { name: 'aktiv', label: 'Aktiv', art: 'haken', spalten: 2, hinweis: 'Inaktive Mitarbeiter haben keinen Zugriff mehr und werden nicht mehr eingeplant.' },
]

function status(m: Mitarbeiter): { label: string; variante: BadgeVariante } {
  if (!m.aktiv) return { label: 'Inaktiv', variante: 'neutral' }
  if (m.user_id) return { label: 'Hat Konto', variante: 'erfolg' }
  if (m.email) return { label: 'Eingeladen', variante: 'stahl' }
  return { label: 'Ohne Konto', variante: 'neutral' }
}

function Farbwahl({ wert, onWert }: { wert: string; onWert: (farbe: string) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">Farbe auf der Plantafel</legend>
      <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup">
        {MITARBEITER_FARBEN.map((farbe, i) => {
          const gewaehlt = wert.toUpperCase() === farbe.toUpperCase()
          return (
            <button
              key={farbe}
              type="button"
              role="radio"
              aria-checked={gewaehlt}
              aria-label={FARBNAMEN[i]}
              title={FARBNAMEN[i]}
              onClick={() => onWert(farbe)}
              className={cn('flex h-9 w-9 items-center justify-center rounded-full transition-transform', gewaehlt && 'ring-2 ring-graphit ring-offset-2')}
              style={{ backgroundColor: farbe, color: textfarbeAuf(farbe) }}
            >
              {gewaehlt && <Check className="h-4 w-4" strokeWidth={2.5} />}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function MitarbeiterDialog({
  offen,
  onOffen,
  person,
  naechsteFarbe,
}: {
  offen: boolean
  onOffen: (offen: boolean) => void
  person?: Mitarbeiter
  naechsteFarbe: string
}) {
  const speichern = useMitarbeiterSpeichern()
  const [farbe, setFarbe] = useState(person?.farbe ?? naechsteFarbe)
  return (
    <Dialog
      offen={offen}
      onOffen={onOffen}
      titel={person ? 'Mitarbeiter bearbeiten' : 'Neuer Mitarbeiter'}
      beschreibung={person ? undefined : 'Mit E-Mail ist das zugleich die Einladung in deinen Betrieb.'}
    >
      <Formular
        felder={FELDER}
        start={{
          vorname: person?.vorname ?? '',
          nachname: person?.nachname ?? null,
          email: person?.email ?? null,
          telefon: person?.telefon ?? null,
          rolle: person?.rolle ?? 'monteur',
          stundensatz_cents: person?.stundensatz_cents ?? null,
          aktiv: person?.aktiv ?? true,
        }}
        absenden="Speichern"
        onAbbrechen={() => onOffen(false)}
        zusatz={<Farbwahl wert={farbe} onWert={setFarbe} />}
        onAbsenden={async (werte) => {
          if (werte.stundensatz_cents !== null && werte.stundensatz_cents < 0) throw new Error('Der Stundensatz darf nicht negativ sein.')
          await speichern.mutateAsync({
            id: person?.id,
            werte: { ...werte, nachname: werte.nachname ?? '', email: werte.email?.toLowerCase() ?? null, farbe },
          })
          toast.success(person ? 'Mitarbeiter gespeichert' : 'Mitarbeiter angelegt')
          onOffen(false)
        }}
      />
    </Dialog>
  )
}

export function MitarbeiterReiter() {
  const { mitarbeiter: ich, abo } = useKontext()
  const { data: liste, isPending } = useQuery(mitarbeiterAbfrage)
  const loeschen = useMitarbeiterLoeschen()
  const [dialog, setDialog] = useState<{ offen: boolean; person?: Mitarbeiter; schluessel: number }>({ offen: false, schluessel: 0 })
  const [zuLoeschen, setZuLoeschen] = useState<Mitarbeiter | null>(null)

  const alle = liste ?? []
  const mitKonto = alle.filter((m) => m.aktiv && m.user_id).length
  const zusatz = Math.max(0, mitKonto - abo.plaetze)
  const naechsteFarbe = MITARBEITER_FARBEN[alle.length % MITARBEITER_FARBEN.length]
  const oeffnen = (person?: Mitarbeiter) => setDialog((alt) => ({ offen: true, person, schluessel: alt.schluessel + 1 }))

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <Meldung variante="stahl" className="flex gap-3">
        <UserPlus className="mt-0.5 h-5 w-5 shrink-0 text-stahl" strokeWidth={1.7} />
        <span>
          <strong>So kommt jemand dazu:</strong> Leg die Person mit ihrer E-Mail an. Sobald sie sich mit genau dieser Adresse bei Polier registriert, landet sie
          automatisch in deinem Betrieb. Monteure ohne Konto kannst du trotzdem einplanen.
        </span>
      </Meldung>

      <Karte>
        <KartenKopf
          titel="Mitarbeiter"
          aktion={
            abo.schreibbar && (
              <Knopf groesse="klein" onClick={() => oeffnen()}>
                <Plus className="h-4 w-4" />
                Mitarbeiter
              </Knopf>
            )
          }
        />
        {isPending ? (
          <Laden />
        ) : alle.length === 0 ? (
          <Leer icon={UserPlus} titel="Noch niemand da" text="Leg deine Kollegen an, damit du sie einplanen kannst." />
        ) : (
          <ul className="divide-y divide-linie">
            {alle.map((m) => {
              const s = status(m)
              return (
                <li key={m.id} className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3', !m.aktiv && 'opacity-60')}>
                  <Avatar kuerzel={initialen(m.vorname, m.nachname)} farbe={m.farbe} />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate font-semibold">
                      {name(m)}
                      {m.id === ich.id && <span className="font-normal text-grau"> (du)</span>}
                    </p>
                    <p className="truncate text-sm text-grau">{m.email ?? 'Keine E-Mail hinterlegt'}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge>{ROLLEN_NAMEN[m.rolle]}</Badge>
                    <Badge variante={s.variante}>{s.label}</Badge>
                  </div>
                  <div className="ml-auto flex gap-1">
                    <Knopf variante="still" groesse="klein" onClick={() => oeffnen(m)} aria-label={`${name(m)} bearbeiten`}>
                      <Pencil className="h-4 w-4" />
                    </Knopf>
                    {m.id !== ich.id && (
                      <Knopf variante="still" groesse="klein" onClick={() => setZuLoeschen(m)} aria-label={`${name(m)} löschen`}>
                        <Trash2 className="h-4 w-4" />
                      </Knopf>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Karte>

      <Karte className="p-5">
        <h3>Plätze</h3>
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-3">
          <div>
            <dt className="eyebrow">Nutzer mit Konto</dt>
            <dd className="zahl mt-0.5 text-[22px] font-medium">{mitKonto}</dd>
          </div>
          <div>
            <dt className="eyebrow">Im Tarif enthalten</dt>
            <dd className="zahl mt-0.5 text-[22px] font-medium">{abo.plaetze}</dd>
          </div>
          <div>
            <dt className="eyebrow">Zusatzplätze</dt>
            <dd className="zahl mt-0.5 text-[22px] font-medium">{zusatz}</dd>
          </div>
        </dl>
        <p className="mt-3 text-grau">
          Ein Nutzer ist im Tarif enthalten. Jeder weitere aktive Nutzer mit Konto kostet {preis(TARIF.platzMonat)} netto / Monat.
          {zusatz > 0 &&
            (abo.status === 'test'
              ? ` Im Test ist das kostenlos. Mit Abo wären es ${preis(zusatz * TARIF.platzMonat)} netto / Monat zusätzlich.`
              : ` Aktuell sind das ${preis(zusatz * TARIF.platzMonat)} netto / Monat zusätzlich.`)}{' '}
          Mitarbeiter ohne Konto zählen nicht.
        </p>
      </Karte>

      <MitarbeiterDialog
        key={dialog.schluessel}
        offen={dialog.offen}
        onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))}
        person={dialog.person}
        naechsteFarbe={naechsteFarbe}
      />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel={`${zuLoeschen ? name(zuLoeschen) : 'Mitarbeiter'} löschen?`}
        text="Mit der Person verschwinden auch ihre erfassten Zeiten und ihre Einträge auf der Plantafel. Wenn du die Zeiten behalten willst, setz sie stattdessen auf inaktiv."
        aktion="Endgültig löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Mitarbeiter gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => {
              toast.error(e.message)
              setZuLoeschen(null)
            },
          })
        }
      />
    </div>
  )
}
