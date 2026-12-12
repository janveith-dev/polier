import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, KartenKopf, Karte, ZeilenLink } from '#/components/ui/bausteine'
import { Feld, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { datum } from '#/lib/format'
import { euro, menge, ustBetrag } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import { RECHNUNG_STATUS, RECHNUNG_TYPEN, istUeberfaellig } from '#/lib/status'
import { auftragAngeboteAbfrage, auftragRechnungenAbfrage, useAuftragAendern, useRechnungErstellen, type AuftragDetail } from '#/features/auftraege/abfragen'
import { gutschriftStatus } from './rechenlogik'

// Rechnungskarte am Auftrag (nur Büro): Rechnung, Teilrechnung, Abschlag, Schlussrechnung
// und der Sicherheitseinbehalt, den neue Rechnungen übernehmen.

const ZEILE = 'flex flex-col gap-1 px-5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3'
const ZEILE_ANGABEN = 'flex flex-wrap items-center gap-x-3 gap-y-1'

function auftragswert(angebote: { status: string; netto_cents: number }[]): number {
  return angebote.filter((a) => a.status === 'angenommen').reduce((s, a) => s + a.netto_cents, 0)
}

export function RechnungenKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const { data: rechnungen = [] } = useQuery(auftragRechnungenAbfrage(auftrag.id))
  const { data: angebote = [] } = useQuery(auftragAngeboteAbfrage(auftrag.id))
  const erstellen = useRechnungErstellen(auftrag.id)
  const [abschlag, setAbschlag] = useState(false)
  const [einbehaltOffen, setEinbehaltOffen] = useState(false)
  const wert = auftragswert(angebote)
  const abschlaege = rechnungen.filter((r) => r.typ === 'abschlag' && r.status !== 'storniert')
  const darfErstellen = abo.schreibbar && auftrag.status !== 'storniert'

  const anlegen = (typ: 'rechnung' | 'schluss' | 'teil') =>
    erstellen.mutate(
      { typ },
      {
        onSuccess: (id) => navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: id } }),
        // Die Datenbank meldet auch, wenn alles abgerechnet ist.
        onError: (err) => toast.error(err.message, { duration: 9000 }),
      },
    )

  return (
    <Karte>
      <KartenKopf
        titel="Rechnungen"
        aktion={
          darfErstellen && (
            <div className="flex flex-wrap justify-end gap-2">
              <Knopf
                variante="sekundaer"
                groesse="klein"
                onClick={() => setAbschlag(true)}
                disabled={wert <= 0}
                title={wert <= 0 ? 'Ein Abschlag braucht ein angenommenes Angebot.' : undefined}
              >
                <Plus className="h-4 w-4" />
                Abschlag
              </Knopf>
              <Knopf variante="sekundaer" groesse="klein" laedt={erstellen.isPending && !abschlag} onClick={() => anlegen('teil')}>
                <Plus className="h-4 w-4" />
                Teilrechnung
              </Knopf>
              <Knopf groesse="klein" laedt={erstellen.isPending && !abschlag} onClick={() => anlegen(abschlaege.length > 0 ? 'schluss' : 'rechnung')}>
                <Plus className="h-4 w-4" />
                {abschlaege.length > 0 ? 'Schlussrechnung' : 'Rechnung'}
              </Knopf>
            </div>
          )
        }
      />
      {rechnungen.length === 0 ? (
        <p className="px-5 py-6 text-grau">
          Noch keine Rechnung. {wert > 0 ? 'Die Positionen kommen aus den angenommenen Angeboten.' : 'Ohne Angebot trägst du die Positionen in der Rechnung ein.'}
        </p>
      ) : (
        <ul className="divide-y divide-linie">
          {rechnungen.map((r) => (
            <li key={r.id} className={ZEILE}>
              <ZeilenLink to="/rechnungen/$rechnungId" params={{ rechnungId: r.id }} className="min-w-0 break-words sm:flex-1 sm:truncate">
                <span className="zahl font-normal text-grau">{r.nummer ?? 'Entwurf'}</span> {r.titel}
              </ZeilenLink>
              <span className={ZEILE_ANGABEN}>
                <span className="text-sm text-grau">
                  {RECHNUNG_TYPEN[r.typ]} · {datum(r.datum)}
                </span>
                {istUeberfaellig(r) ? (
                  <Badge variante="fehler">Überfällig</Badge>
                ) : (
                  <Badge variante={(gutschriftStatus(r) ?? RECHNUNG_STATUS[r.status]).variante}>{(gutschriftStatus(r) ?? RECHNUNG_STATUS[r.status]).label}</Badge>
                )}
                <span className="zahl ml-auto sm:order-first sm:ml-0">{euro(r.status === 'entwurf' ? r.brutto_cents : r.forderung_cents)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-linie px-5 py-3 text-sm">
        <span>
          <span className="font-semibold">Sicherheitseinbehalt</span>{' '}
          <span className="zahl">{menge(auftrag.einbehalt_prozent)} %</span>
          <span className="block text-grau">
            {auftrag.einbehalt_prozent > 0 ? 'Rechnungen und Schlussrechnungen halten diesen Anteil zurück.' : 'Kein Einbehalt vereinbart.'}
          </span>
        </span>
        {darfErstellen && (
          <Knopf variante="still" groesse="klein" onClick={() => setEinbehaltOffen(true)}>
            <Pencil className="h-4 w-4" />
            Ändern
          </Knopf>
        )}
      </div>
      {rechnungen.some((r) => r.status !== 'storniert' && r.status !== 'entwurf') && darfErstellen && (
        <p className="border-t border-linie px-5 py-3 text-sm text-grau">Neue Rechnungen enthalten nur, was noch nicht abgerechnet ist. Ist alles abgerechnet, meldet Polier das beim Erstellen.</p>
      )}
      <EinbehaltDialog offen={einbehaltOffen} onOffen={setEinbehaltOffen} auftrag={auftrag} />

      <AbschlagDialog
        offen={abschlag}
        onOffen={setAbschlag}
        auftragswert={wert}
        nummer={abschlaege.length + 1}
        laedt={erstellen.isPending}
        onErstellen={(prozent) =>
          erstellen.mutate(
            { typ: 'abschlag', prozent },
            {
              onSuccess: (id) => {
                setAbschlag(false)
                return navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: id } })
              },
              onError: (err) => toast.error(err.message),
            },
          )
        }
      />
    </Karte>
  )
}

function AbschlagDialog({
  offen,
  onOffen,
  auftragswert: wert,
  nummer,
  laedt,
  onErstellen,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  auftragswert: number
  nummer: number
  laedt: boolean
  onErstellen: (prozent: number) => void
}) {
  const [prozent, setProzent] = useState<number | null>(30)
  useEffect(() => {
    if (offen) setProzent(30)
  }, [offen])
  const gueltig = prozent !== null && prozent > 0 && prozent <= 100
  // Dieselbe exakte Rundung wie in der Datenbank: round(netto × Prozent / 100).
  // ustBetrag rechnet genau diesen Anteil, ohne Gleitkommafehler.
  const betrag = gueltig ? ustBetrag(wert, prozent) : 0

  function absenden(e: FormEvent) {
    e.preventDefault()
    if (gueltig) onErstellen(prozent)
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel={`${nummer}. Abschlagsrechnung`} beschreibung={`Auftragswert ${euro(wert)} netto`} breite="schmal">
      <form onSubmit={absenden} className="flex flex-col gap-4">
        <Feld label="Anteil der Auftragssumme in Prozent" fehler={prozent !== null && !gueltig ? 'Zwischen 0 und 100.' : undefined}>
          {(id) => <MengeEingabe id={id} wert={prozent} onWert={setProzent} autoFocus />}
        </Feld>
        <div className="flex flex-wrap gap-2">
          {[20, 30, 50].map((p) => (
            <Knopf key={p} variante={prozent === p ? 'primaer' : 'sekundaer'} groesse="klein" onClick={() => setProzent(p)}>
              {p} %
            </Knopf>
          ))}
        </div>
        <div className="rounded-kachel border border-linie bg-beton px-4 py-3">
          <div className="eyebrow">Abschlag netto</div>
          <div className="zahl text-[22px] font-medium leading-tight">{euro(betrag)}</div>
          <p className="mt-0.5 text-sm text-grau">
            {gueltig ? `${menge(prozent)} % von ${euro(wert)}, zuzüglich Umsatzsteuer.` : 'Gib einen Prozentsatz ein.'} Die Rechnung entsteht als Entwurf.
          </p>
        </div>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={laedt} disabled={!gueltig}>
            Abschlag erstellen
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

function EinbehaltDialog({ offen, onOffen, auftrag }: { offen: boolean; onOffen: (o: boolean) => void; auftrag: AuftragDetail }) {
  const aendern = useAuftragAendern(auftrag.id)
  const [prozent, setProzent] = useState<number | null>(auftrag.einbehalt_prozent)
  useEffect(() => {
    if (offen) setProzent(auftrag.einbehalt_prozent)
  }, [offen, auftrag.einbehalt_prozent])
  const gueltig = prozent !== null && prozent >= 0 && prozent <= 20

  function absenden(e: FormEvent) {
    e.preventDefault()
    if (!gueltig) return
    aendern.mutate(
      { einbehalt_prozent: prozent },
      {
        onSuccess: () => {
          toast.success('Einbehalt gespeichert')
          onOffen(false)
        },
        onError: (err) => toast.error(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Sicherheitseinbehalt" beschreibung="Anteil, den der Kunde bis zum Ende der Gewährleistung zurückhält." breite="schmal">
      <form onSubmit={absenden} className="flex flex-col gap-4">
        <Feld label="Einbehalt in Prozent" hinweis="0 bis 20. Gilt für neue Rechnungen und Schlussrechnungen, nicht für Teilrechnungen und Abschläge." fehler={!gueltig ? 'Zwischen 0 und 20.' : undefined}>
          {(id) => <MengeEingabe id={id} wert={prozent} onWert={setProzent} autoFocus />}
        </Feld>
        <p className="text-sm text-grau">Fällig wird der Einbehalt am Ende der Gewährleistung, sobald die Abnahme eingetragen ist. In der Rechnung kannst du das Datum ändern.</p>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={aendern.isPending} disabled={!gueltig}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}
