import { useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Check, ListChecks, MoreHorizontal, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, Badge, Karte, Laden, Leer, Menue, MenuePunkt, Reiter, Seitenkopf } from '#/components/ui/bausteine'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen } from '#/components/ui/dialog'
import { AUFGABEN_ARTEN, aufgabenAbfrage, useAufgabeErledigen, useAufgabeLoeschen, type AufgabeZeile, type AufgabenArt } from '#/features/aufgaben/abfragen'
import { AufgabeDialog } from '#/features/aufgaben/aufgabe-dialog'
import { NachrichtDialog, type NachrichtBezug } from '#/features/nachrichten/nachricht-dialog'
import { cn } from '#/lib/cn'
import { datum, initialen, isoDatum, relativ } from '#/lib/format'
import { nurBuero, useKontext } from '#/lib/kontext'

export const Route = createFileRoute('/_app/aufgaben')({
  beforeLoad: nurBuero,
  loader: ({ context }) => context.queryClient.ensureQueryData(aufgabenAbfrage(false)),
  component: Aufgaben,
})

type Ansicht = 'offen' | 'erledigt'

/** Wozu die Nachricht aus einer Aufgabe gehört: Rechnung vor Angebot vor Wartung vor Anfrage, sonst nur der Kunde. */
function nachrichtZu(a: AufgabeZeile): NachrichtBezug | null {
  if (!a.kunde_id) return null
  const basis = { kundeId: a.kunde_id, verlauf: { anfrage_id: a.anfrage_id, angebot_id: a.angebot_id, auftrag_id: a.auftrag_id, rechnung_id: a.rechnung_id } }
  if (a.rechnungen) {
    const r = a.rechnungen
    return { ...basis, anlass: 'rechnung', nummer: r.nummer, titel: r.titel, betragCents: (r.forderung_cents ?? 0) - r.bezahlt_cents, datum: r.faellig_am }
  }
  if (a.angebote) return { ...basis, anlass: 'angebot', nummer: a.angebote.nummer, titel: a.angebote.titel, betragCents: a.angebote.brutto_cents, datum: a.angebote.gueltig_bis }
  if (a.wartungsvertraege) return { ...basis, anlass: 'wartung', titel: a.wartungsvertraege.bezeichnung, datum: a.wartungsvertraege.naechste_faelligkeit }
  if (a.anfragen && !a.auftraege) return { ...basis, anlass: 'anfrage', titel: a.anfragen.titel }
  return { ...basis, anlass: null, nummer: a.auftraege?.nummer, titel: a.auftraege?.titel }
}

function Aufgaben() {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const [ansicht, setAnsicht] = useState<Ansicht>('offen')
  const offene = useQuery(aufgabenAbfrage(false))
  const erledigte = useQuery({ ...aufgabenAbfrage(true), enabled: ansicht === 'erledigt' })
  const erledigen = useAufgabeErledigen()
  const loeschen = useAufgabeLoeschen()
  const [dialog, setDialog] = useState<{ offen: boolean; aufgabe?: AufgabeZeile }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<AufgabeZeile | null>(null)
  const [nachricht, setNachricht] = useState<NachrichtBezug | null>(null)

  const heute = isoDatum()
  const liste = offene.data ?? []
  const gruppen = [
    { titel: 'Überfällig', ton: 'fehler' as const, aufgaben: liste.filter((a) => a.faellig_am < heute) },
    { titel: 'Heute', ton: 'signal' as const, aufgaben: liste.filter((a) => a.faellig_am === heute) },
    { titel: 'Demnächst', ton: 'neutral' as const, aufgaben: liste.filter((a) => a.faellig_am > heute) },
  ].filter((g) => g.aufgaben.length > 0)
  const faellig = liste.filter((a) => a.faellig_am <= heute).length

  function abhaken(aufgabe: AufgabeZeile, erledigt: boolean) {
    erledigen.mutate(
      { id: aufgabe.id, erledigt },
      {
        onSuccess: () => toast.success(erledigt ? 'Erledigt' : 'Wieder offen'),
        onError: (e) => toast.error(e.message),
      },
    )
  }

  const zeile = (a: AufgabeZeile, erledigt: boolean) => (
    <li key={a.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <button
        type="button"
        role="checkbox"
        aria-checked={erledigt}
        aria-label={erledigt ? `${a.titel} wieder öffnen` : `${a.titel} erledigen`}
        disabled={!schreibbar || erledigen.isPending}
        onClick={() => abhaken(a, !erledigt)}
        className={cn(
          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 transition-colors disabled:cursor-not-allowed',
          erledigt ? 'border-erfolg bg-erfolg text-white' : 'border-linie-stark bg-white text-transparent hover:border-erfolg hover:text-erfolg/50',
        )}
      >
        <Check className="h-4 w-4" strokeWidth={3} />
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn('break-words font-semibold', erledigt && 'text-grau line-through')}>{a.titel}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-grau">
          <span>{AUFGABEN_ARTEN[a.art as AufgabenArt] ?? a.art}</span>
          <span aria-hidden>·</span>
          {erledigt ? (
            <span>erledigt am {datum(a.erledigt_am)}</span>
          ) : (
            <span className={cn(a.faellig_am < heute && 'font-semibold text-fehler')}>
              fällig {datum(a.faellig_am)} ({relativ(a.faellig_am)})
            </span>
          )}
        </p>
        {(a.kunden || a.angebote || a.anfragen || a.auftraege || a.rechnungen || a.wartungsvertraege) && (
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm">
            {a.angebote && a.angebot_id && (
              <Link to="/angebote/$angebotId" params={{ angebotId: a.angebot_id }} className="font-semibold text-stahl hover:underline">
                Angebot <span className="zahl">{a.angebote.nummer}</span>
              </Link>
            )}
            {a.anfragen && a.anfrage_id && (
              <Link to="/pipeline/$anfrageId" params={{ anfrageId: a.anfrage_id }} className="font-semibold text-stahl hover:underline">
                Anfrage: {a.anfragen.titel}
              </Link>
            )}
            {a.auftraege && a.auftrag_id && (
              <Link to="/auftraege/$auftragId" params={{ auftragId: a.auftrag_id }} className="font-semibold text-stahl hover:underline">
                Auftrag <span className="zahl">{a.auftraege.nummer}</span>
              </Link>
            )}
            {a.rechnungen && a.rechnung_id && (
              <Link to="/rechnungen/$rechnungId" params={{ rechnungId: a.rechnung_id }} className="font-semibold text-stahl hover:underline">
                Rechnung <span className="zahl">{a.rechnungen.nummer ?? '(Entwurf)'}</span>
              </Link>
            )}
            {a.wartungsvertraege && a.wartungsvertrag_id && (
              <Link to="/wartung" className="font-semibold text-stahl hover:underline">
                Wartung: {a.wartungsvertraege.bezeichnung}
              </Link>
            )}
            {a.kunden && a.kunde_id && (
              <Link to="/kunden/$kundeId" params={{ kundeId: a.kunde_id }} className="font-semibold text-stahl hover:underline">
                {a.kunden.anzeigename}
              </Link>
            )}
          </p>
        )}
        {a.notiz && <p className="mt-1 whitespace-pre-wrap text-sm">{a.notiz}</p>}
      </div>
      {a.mitarbeiter && (
        <Avatar kuerzel={initialen(a.mitarbeiter.vorname, a.mitarbeiter.nachname)} farbe={a.mitarbeiter.farbe} className="mt-0.5 h-7 w-7 text-[11px]" />
      )}
      {schreibbar && (
        <Menue
          ausloeser={
            <Knopf variante="still" groesse="klein" className="-mr-2" aria-label={`Aktionen für ${a.titel}`}>
              <MoreHorizontal className="h-4 w-4" />
            </Knopf>
          }
        >
          {!erledigt && a.kunde_id && (
            <MenuePunkt icon={Send} onSelect={() => setNachricht(nachrichtZu(a))}>
              Nachricht schreiben
            </MenuePunkt>
          )}
          <MenuePunkt icon={Pencil} onSelect={() => setDialog({ offen: true, aufgabe: a })}>
            Bearbeiten
          </MenuePunkt>
          <MenuePunkt icon={Trash2} gefahr onSelect={() => setZuLoeschen(a)}>
            Löschen
          </MenuePunkt>
        </Menue>
      )}
    </li>
  )

  return (
    <>
      <Seitenkopf
        titel="Nachfassen"
        untertitel={
          offene.data
            ? liste.length === 0
              ? 'Nichts offen.'
              : `${liste.length} offen${faellig > 0 ? `, davon ${faellig} fällig` : ''}`
            : undefined
        }
        aktionen={
          schreibbar && (
            <Knopf onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              Neue Aufgabe
            </Knopf>
          )
        }
      />

      <Reiter
        className="mb-4"
        werte={[
          { wert: 'offen', label: 'Offen', anzahl: offene.data?.length },
          { wert: 'erledigt', label: 'Erledigt' },
        ]}
        aktiv={ansicht}
        onWechsel={setAnsicht}
      />

      {ansicht === 'offen' ? (
        offene.isPending ? (
          <Laden />
        ) : gruppen.length === 0 ? (
          <Karte>
            <Leer
              icon={ListChecks}
              titel="Alles nachgefasst"
              text="Hier landet, wo du dranbleiben willst. Versendest du ein Angebot, legt Polier das Nachfassen von selbst an."
              aktion={schreibbar && <Knopf onClick={() => setDialog({ offen: true })}>Aufgabe anlegen</Knopf>}
            />
          </Karte>
        ) : (
          <div className="flex flex-col gap-5">
            {gruppen.map((g) => (
              <Karte key={g.titel}>
                <div className="flex items-center gap-2.5 border-b border-linie px-4 py-3 sm:px-5">
                  <h3>{g.titel}</h3>
                  <Badge variante={g.ton}>{g.aufgaben.length}</Badge>
                </div>
                <ul className="divide-y divide-linie">{g.aufgaben.map((a) => zeile(a, false))}</ul>
              </Karte>
            ))}
          </div>
        )
      ) : erledigte.isPending ? (
        <Laden />
      ) : (erledigte.data ?? []).length === 0 ? (
        <Karte>
          <Leer icon={Check} titel="Noch nichts erledigt" text="Abgehakte Aufgaben stehen hier, die letzten hundert." />
        </Karte>
      ) : (
        <Karte>
          <ul className="divide-y divide-linie">{(erledigte.data ?? []).map((a) => zeile(a, true))}</ul>
        </Karte>
      )}

      <AufgabeDialog offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} aufgabe={dialog.aufgabe} />
      <NachrichtDialog bezug={nachricht} onZu={() => setNachricht(null)} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Aufgabe löschen?"
        text={`„${zuLoeschen?.titel}“ wird gelöscht.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Aufgabe gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </>
  )
}
