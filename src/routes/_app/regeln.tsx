import { useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CircleCheckBig } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Meldung, Seitenkopf } from '#/components/ui/bausteine'
import { Eingabe } from '#/components/ui/eingabe'
import { KnopfLink } from '#/components/ui/knopf'
import { useTerminMails } from '#/features/buchung/abfragen'
import { freigabenAbfrage, regelnAbfrage, useRegelSpeichern } from '#/features/regeln/abfragen'
import { REGELN, REGEL_ARTEN, regelStand, tageLesen, type RegelArt, type RegelModus } from '#/features/regeln/regeln'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/regeln')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(regelnAbfrage),
  component: Regeln,
})

function Regeln() {
  const { abo } = useKontext()
  const regeln = useQuery(regelnAbfrage)
  const freigaben = useQuery(freigabenAbfrage)
  const offen = freigaben.data ?? []

  return (
    <>
      <Seitenkopf
        titel="Regeln"
        untertitel="Wann Polier dir etwas vorlegt. Von selbst schreibt Polier nur, wo du es einschaltest."
        aktionen={
          <KnopfLink to="/freigaben" variante="sekundaer">
            <CircleCheckBig className="h-4 w-4" />
            Freigaben{offen.length > 0 ? ` (${offen.length})` : ''}
          </KnopfLink>
        }
      />

      {regeln.error && (
        <Meldung variante="fehler" className="mb-4">
          {regeln.error.message}
        </Meldung>
      )}

      {regeln.isPending ? (
        <Laden className="py-12" />
      ) : (
        <div className="flex flex-col gap-4">
          {REGEL_ARTEN.map((art) => {
            const gespeichert = (regeln.data ?? []).find((r) => r.art === art)
            const stand = regelStand(art, gespeichert)
            return <RegelZeile key={art} art={art} stand={stand} offen={offen.filter((f) => f.art === art).length} schreibbar={abo.schreibbar} />
          })}
        </div>
      )}
    </>
  )
}

function RegelZeile({ art, stand, offen, schreibbar }: { art: RegelArt; stand: { modus: RegelModus; tage: number }; offen: number; schreibbar: boolean }) {
  const info = REGELN[art]
  const speichern = useRegelSpeichern()
  const mails = useTerminMails()
  // Während des Speicherns zeigen die Haken schon den neuen Stand, danach den gespeicherten.
  const modus = speichern.isPending ? speichern.variables.modus : stand.modus
  const an = modus !== 'aus'
  const selbst = modus === 'automatisch'
  // Einschalten lässt sich „von selbst“ nur, wenn Polier hier auch verschicken kann. Ausschalten geht immer.
  const selbstMoeglich = mails.moeglich && !mails.adresseFehlt
  const [tage, setTage] = useState(String(stand.tage))
  // Ändert sich der gespeicherte Abstand (auch durch einen Kollegen), zieht das Feld nach.
  const [basis, setBasis] = useState(stand.tage)
  if (basis !== stand.tage) {
    setBasis(stand.tage)
    setTage(String(stand.tage))
  }
  const gelesen = tageLesen(tage)
  const feldId = `regel-${art}-tage`

  // Wer den Abstand ändert und gleich den Haken setzt, löst zwei Speicherungen aus. Sie laufen nacheinander, damit die zweite gewinnt.
  const kette = useRef<Promise<void>>(Promise.resolve())

  function sichern(modus: RegelModus, abstand: number, meldung: string) {
    kette.current = kette.current.then(async () => {
      try {
        await speichern.mutateAsync({ art, modus, tage: abstand })
        toast.success(meldung)
      } catch (e) {
        // Das Feld geht zurück auf das, was gespeichert ist.
        setTage(String(stand.tage))
        toast.error(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
      }
    })
  }

  function schalten(neu: boolean) {
    sichern(neu ? 'vorschlag' : 'aus', gelesen ?? stand.tage, neu ? `„${info.titel}“ ist eingeschaltet` : `„${info.titel}“ ist aus`)
  }

  function selbstSchalten(neu: boolean) {
    sichern(neu ? 'automatisch' : 'vorschlag', gelesen ?? stand.tage, neu ? 'Polier schreibt jetzt von selbst' : 'Polier legt dir die Ankündigung wieder vor')
  }

  // Der Abstand wird beim Verlassen des Felds gespeichert, und nur, wenn er sich geändert hat.
  function abstandSichern() {
    if (gelesen === null) {
      setTage(String(stand.tage))
      toast.error('Der Abstand ist eine ganze Zahl von 0 bis 365 Tagen.')
      return
    }
    if (gelesen !== stand.tage) sichern(modus, gelesen, `Abstand gespeichert: ${gelesen === 1 ? '1 Tag' : `${gelesen} Tage`}`)
  }

  return (
    <Karte className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3>{info.titel}</h3>
          {selbst ? <Badge variante="erfolg">Schreibt von selbst</Badge> : an ? <Badge variante="erfolg">Schlägt vor</Badge> : <Badge>Aus</Badge>}
          {offen > 0 && <Badge variante="hinweis">{offen} offen</Badge>}
        </div>
        <p className="mt-1 max-w-2xl text-grau">{info.beschreibung}</p>
        {info.automatisch && (
          <div className="mt-3 max-w-2xl">
            <label className="flex items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 accent-signal"
                checked={selbst}
                disabled={!schreibbar || (!selbst && !selbstMoeglich)}
                onChange={(e) => selbstSchalten(e.target.checked)}
              />
              <span>
                <span className="font-semibold">{info.automatisch.schalter}</span>
                <span className="block text-sm text-grau">{info.automatisch.beschreibung}</span>
              </span>
            </label>
            {!mails.laedt && !mails.moeglich && (
              <Meldung variante="hinweis" className="mt-3">
                Polier verschickt hier noch nicht von selbst. Bis dahin bleibt es beim Vorschlag.
              </Meldung>
            )}
            {mails.moeglich && mails.adresseFehlt && (
              <Meldung variante="hinweis" className="mt-3">
                Es fehlt die E-Mail-Adresse deines Betriebs (Einstellungen, Betrieb). Ohne sie verschickt Polier nichts, weil Antworten sonst ins Leere gingen.
              </Meldung>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-end gap-x-5 gap-y-3">
        <div>
          <label htmlFor={feldId} className="mb-1 block text-sm font-semibold">
            {info.abstand}
          </label>
          <Eingabe
            id={feldId}
            inputMode="numeric"
            className="zahl w-24"
            value={tage}
            disabled={!schreibbar || speichern.isPending}
            onChange={(e) => setTage(e.target.value)}
            onBlur={abstandSichern}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </div>
        <label className="flex h-11 items-center gap-2.5">
          <input type="checkbox" className="h-5 w-5 accent-signal" checked={an} disabled={!schreibbar} onChange={(e) => schalten(e.target.checked)} />
          <span className="font-semibold">Vorschlagen</span>
        </label>
      </div>
    </Karte>
  )
}
