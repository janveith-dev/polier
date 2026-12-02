import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Laden } from '#/components/ui/bausteine'
import { Bestaetigen } from '#/components/ui/dialog'
import { Knopf } from '#/components/ui/knopf'
import { euro, menge } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import { EINSATZ_STATUS, einsaetzeVonAuftragAbfrage, einsaetzeVonSubAbfrage, useEinsatzLoeschen, type EinsatzMitBezug } from './abfragen'
import { EinsatzDialog } from './dialoge'

function Zahlenpaar({ label, soll, ist, einheit }: { label: string; soll: string; ist: string; einheit?: string }) {
  return (
    <div className="min-w-0">
      <div className="eyebrow">{label}</div>
      <div className="zahl text-sm">
        <span className="text-grau">{soll}</span> <span className="text-grau-hell">/</span> <span className="font-semibold">{ist}</span>
        {einheit && <span className="text-grau"> {einheit}</span>}
      </div>
    </div>
  )
}

interface Kern {
  titel: string
  leerText: string
  einsaetze: EinsatzMitBezug[] | undefined
  /** Welcher Bezug steht in der ersten Zeile: der Auftrag oder der Subunternehmer. */
  zeigeAuftrag: boolean
  subId?: string
  auftragId?: string
}

function EinsaetzeKern({ titel, leerText, einsaetze, zeigeAuftrag, subId, auftragId }: Kern) {
  const { abo } = useKontext()
  const schreibbar = abo.schreibbar
  const loeschen = useEinsatzLoeschen()
  const [dialog, setDialog] = useState<{ offen: boolean; einsatz?: EinsatzMitBezug }>({ offen: false })
  const [zuLoeschen, setZuLoeschen] = useState<EinsatzMitBezug | null>(null)

  return (
    <Karte>
      <KartenKopf
        titel={titel}
        aktion={
          schreibbar && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              Einsatz
            </Knopf>
          )
        }
      />
      {!einsaetze ? (
        <Laden className="py-8" />
      ) : einsaetze.length === 0 ? (
        <p className="px-5 py-6 text-grau">{leerText}</p>
      ) : (
        <ul className="divide-y divide-linie">
          {einsaetze.map((e) => (
            <li key={e.id} className="px-4 py-3 sm:px-5">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">
                    {zeigeAuftrag
                      ? e.auftraege && (
                          <Link to="/auftraege/$auftragId" params={{ auftragId: e.auftrag_id }} className="hover:text-signal-hover">
                            <span className="zahl font-normal text-grau">{e.auftraege.nummer}</span> {e.auftraege.titel}
                          </Link>
                        )
                      : e.subunternehmer && (
                          <Link to="/subunternehmer/$subId" params={{ subId: e.subunternehmer_id }} className="hover:text-signal-hover">
                            {e.subunternehmer.name}
                          </Link>
                        )}
                  </p>
                  <p className="break-words text-grau">{e.bezeichnung}</p>
                </div>
                <Badge variante={EINSATZ_STATUS[e.status as keyof typeof EINSATZ_STATUS]?.variante ?? 'neutral'}>
                  {EINSATZ_STATUS[e.status as keyof typeof EINSATZ_STATUS]?.label ?? e.status}
                </Badge>
                {schreibbar && (
                  <div className="-mr-2 flex shrink-0 gap-0.5">
                    <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, einsatz: e })} aria-label={`${e.bezeichnung} bearbeiten`}>
                      <Pencil className="h-4 w-4" />
                    </Knopf>
                    <Knopf variante="still" groesse="klein" onClick={() => setZuLoeschen(e)} aria-label={`${e.bezeichnung} löschen`}>
                      <Trash2 className="h-4 w-4" />
                    </Knopf>
                  </div>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
                <Zahlenpaar label="Euro, Soll / Ist" soll={euro(e.soll_cents)} ist={euro(e.ist_cents)} />
                {(e.stunden_soll != null || e.stunden_ist != null) && (
                  <Zahlenpaar label="Stunden, Soll / Ist" soll={e.stunden_soll != null ? menge(e.stunden_soll) : '–'} ist={e.stunden_ist != null ? menge(e.stunden_ist) : '–'} einheit="h" />
                )}
              </div>
              {e.notiz && <p className="mt-1.5 whitespace-pre-wrap text-sm text-grau">{e.notiz}</p>}
            </li>
          ))}
        </ul>
      )}
      <EinsatzDialog offen={dialog.offen} onOffen={(offen) => setDialog((alt) => ({ ...alt, offen }))} subId={subId} auftragId={auftragId} einsatz={dialog.einsatz} />
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(offen) => !offen && setZuLoeschen(null)}
        titel="Einsatz löschen?"
        text={`„${zuLoeschen?.bezeichnung}“ wird gelöscht. Der Subunternehmer und der Auftrag bleiben bestehen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Einsatz gelöscht')
              setZuLoeschen(null)
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </Karte>
  )
}

/** Einsätze eines Subunternehmers, für seine Detailseite. */
export function EinsaetzeKarteSub({ subId }: { subId: string }) {
  const { data } = useQuery(einsaetzeVonSubAbfrage(subId))
  return <EinsaetzeKern titel="Einsätze" leerText="Noch kein Einsatz. Leg einen an, sobald er auf einem Auftrag arbeitet." einsaetze={data} zeigeAuftrag subId={subId} />
}

/** Karte für die Auftragsseite: die Einsätze von Subunternehmern auf diesem Auftrag. */
export function SubunternehmerEinsaetzeKarte({ auftragId }: { auftragId: string }) {
  const { data } = useQuery(einsaetzeVonAuftragAbfrage(auftragId))
  return (
    <EinsaetzeKern
      titel="Subunternehmer"
      leerText="Noch kein Subunternehmer auf diesem Auftrag."
      einsaetze={data}
      zeigeAuftrag={false}
      auftragId={auftragId}
    />
  )
}

