import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { CalendarX2, Mail, MoreHorizontal, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Leer, Menue, MenuePunkt, Tabelle, Td, Th } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { datum } from '#/lib/format'
import { useKontext } from '#/lib/kontext'
import { useBuchungAbsagen, useTerminMails, type Buchung } from './abfragen'
import { absageHinweis } from './absage'
import { berlinTag, berlinUhr } from './zeiten'

function Zeit({ b }: { b: Buchung }) {
  return (
    <span className="whitespace-nowrap">
      <span className="zahl font-semibold">{datum(berlinTag(b.beginn))}</span> <span className="zahl text-grau">{berlinUhr(b.beginn)}–{berlinUhr(b.ende)}</span>
    </span>
  )
}

export function BuchungenReiter({ buchungen }: { buchungen: Buchung[] }) {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const absagen = useBuchungAbsagen()
  const mails = useTerminMails()
  const [zuAbsagen, setZuAbsagen] = useState<Buchung | null>(null)

  const { kommend, vorbei } = useMemo(() => {
    const jetzt = Date.now()
    const istKommend = (b: Buchung) => b.status === 'gebucht' && new Date(b.ende).getTime() >= jetzt
    return {
      kommend: buchungen.filter(istKommend).sort((a, b) => a.beginn.localeCompare(b.beginn)),
      vorbei: buchungen.filter((b) => !istKommend(b)).sort((a, b) => b.beginn.localeCompare(a.beginn)),
    }
  }, [buchungen])

  const kontakt = (b: Buchung) => (
    <span className="flex flex-col gap-0.5 text-sm">
      {b.email && (
        <a href={`mailto:${b.email}`} className="inline-flex items-center gap-1.5 break-all hover:text-signal-hover">
          <Mail className="h-3.5 w-3.5 shrink-0 text-grau" strokeWidth={1.7} />
          {b.email}
        </a>
      )}
      {b.telefon && (
        <a href={`tel:${b.telefon.replace(/[^+\d]/g, '')}`} className="zahl inline-flex items-center gap-1.5 hover:text-signal-hover">
          <Phone className="h-3.5 w-3.5 shrink-0 text-grau" strokeWidth={1.7} />
          {b.telefon}
        </a>
      )}
    </span>
  )
  const ort = (b: Buchung) => [b.strasse, [b.plz, b.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const status = (b: Buchung) =>
    b.status === 'storniert' ? <Badge>Abgesagt</Badge> : new Date(b.ende).getTime() < Date.now() ? <Badge variante="neutral">Vorbei</Badge> : <Badge variante="erfolg">Gebucht</Badge>
  const aktionen = (b: Buchung) => (
    <span className="flex items-center justify-end gap-1">
      {b.anfrage_id && (
        <Link to="/pipeline/$anfrageId" params={{ anfrageId: b.anfrage_id }} className="text-sm font-semibold hover:text-signal-hover">
          Anfrage
        </Link>
      )}
      {schreibbar && b.status === 'gebucht' && new Date(b.ende).getTime() >= Date.now() && (
        <Menue
          ausloeser={
            <Knopf variante="still" groesse="klein" aria-label={`Aktionen für den Termin von ${b.name}`}>
              <MoreHorizontal className="h-4 w-4" />
            </Knopf>
          }
        >
          <MenuePunkt icon={CalendarX2} gefahr onSelect={() => setZuAbsagen(b)}>
            Termin absagen
          </MenuePunkt>
        </Menue>
      )}
    </span>
  )

  const liste = (zeilen: Buchung[], abgesetzt: boolean) => (
    <>
      <div className="hidden md:block">
        <Tabelle>
          <thead>
            <tr>
              <Th>Termin</Th>
              <Th>Kunde</Th>
              <Th>Kontakt</Th>
              <Th>Ort und Nachricht</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {zeilen.map((b) => (
              <tr key={b.id} className={abgesetzt || b.status === 'storniert' ? 'text-grau' : 'hover:bg-beton/60'}>
                <Td className="align-top">
                  <Zeit b={b} />
                  <p className="text-sm text-grau">{b.bezeichnung}</p>
                </Td>
                <Td className="max-w-[180px] align-top font-semibold">{b.name}</Td>
                <Td className="align-top">{kontakt(b)}</Td>
                <Td className="max-w-[300px] align-top text-sm">
                  {ort(b) && <p>{ort(b)}</p>}
                  {b.nachricht && <p className="whitespace-pre-wrap break-words text-grau">{b.nachricht}</p>}
                </Td>
                <Td className="align-top">{status(b)}</Td>
                <Td className="align-top">{aktionen(b)}</Td>
              </tr>
            ))}
          </tbody>
        </Tabelle>
      </div>
      <ul className="divide-y divide-linie md:hidden">
        {zeilen.map((b) => (
          <li key={b.id} className={abgesetzt || b.status === 'storniert' ? 'px-4 py-3 text-grau' : 'px-4 py-3'}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Zeit b={b} />
                <p className="break-words font-semibold text-graphit">{b.name}</p>
                <p className="text-sm">{b.bezeichnung}</p>
              </div>
              {aktionen(b)}
            </div>
            <div className="mt-1.5">{kontakt(b)}</div>
            {ort(b) && <p className="mt-1 text-sm">{ort(b)}</p>}
            {b.nachricht && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{b.nachricht}</p>}
            <div className="mt-1.5">{status(b)}</div>
          </li>
        ))}
      </ul>
    </>
  )

  return (
    <>
      <Karte>
        {buchungen.length === 0 ? (
          <Leer icon={CalendarX2} titel="Noch keine Buchung" text="Sobald ein Kunde über die Buchungsseite einen Termin wählt, steht er hier und in der Plantafel." />
        ) : (
          <>
            <h2 className="border-b border-linie px-4 py-3 text-[17px]">Kommende Termine</h2>
            {kommend.length === 0 ? <p className="px-5 py-6 text-grau">Keine kommenden Termine.</p> : liste(kommend, false)}
            {vorbei.length > 0 && (
              <div className="mt-2 border-t-4 border-beton">
                <h2 className="border-b border-linie px-4 py-3 text-[17px] text-grau">Vergangene und abgesagte</h2>
                {liste(vorbei, true)}
              </div>
            )}
          </>
        )}
      </Karte>
      <Bestaetigen
        offen={zuAbsagen !== null}
        onOffen={(offen) => !offen && setZuAbsagen(null)}
        titel="Termin absagen?"
        text={`Der Termin von ${zuAbsagen?.name} wird aus der Plantafel gelöscht und wieder buchbar. ${absageHinweis(mails.an, zuAbsagen)}`}
        aktion="Absagen"
        gefahr
        laedt={absagen.isPending}
        onBestaetigt={() =>
          zuAbsagen &&
          absagen.mutate(zuAbsagen.id, {
            onSuccess: () => {
              toast.success('Termin abgesagt')
              setZuAbsagen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
