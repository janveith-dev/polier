import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, ZeilenLink } from '#/components/ui/bausteine'
import { Feld, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Formular } from '#/components/formular'
import { datum } from '#/lib/format'
import { euro, menge, ustBetrag } from '#/lib/geld'
import { useKontext } from '#/lib/kontext'
import { ANGEBOT_STATUS, RECHNUNG_STATUS, RECHNUNG_TYPEN, istUeberfaellig } from '#/lib/status'
import { auftragAngeboteAbfrage, auftragRechnungenAbfrage, useNachtragAnlegen, useRechnungErstellen, type AuftragDetail } from './abfragen'

// Nur für Büro-Rollen. Monteure bekommen diese Karten nicht zu sehen, und die
// Datenbank liefert ihnen für Angebote und Rechnungen ohnehin nichts.

// Zeile eines Belegs: auf dem Handy Titel oben und Angaben darunter (Betrag
// rechts), ab Tablet alles in einer Zeile mit dem Betrag vor den Badges.
const ZEILE = 'flex flex-col gap-1 px-5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3'
const ZEILE_ANGABEN = 'flex flex-wrap items-center gap-x-3 gap-y-1'

/** Auftragswert: Nettosumme der angenommenen Angebote und Nachträge. */
function auftragswert(angebote: { status: string; netto_cents: number }[]): number {
  return angebote.filter((a) => a.status === 'angenommen').reduce((s, a) => s + a.netto_cents, 0)
}

export function AngeboteKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const { data: angebote = [] } = useQuery(auftragAngeboteAbfrage(auftrag.id))
  const anlegen = useNachtragAnlegen(auftrag)
  const [offen, setOffen] = useState(false)
  const wert = auftragswert(angebote)
  const kannNachtrag = abo.schreibbar && auftrag.status !== 'storniert'

  return (
    <Karte>
      <KartenKopf
        titel="Angebote und Nachträge"
        aktion={
          kannNachtrag && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setOffen(true)}>
              <Plus className="h-4 w-4" />
              Nachtrag
            </Knopf>
          )
        }
      />
      {angebote.length === 0 ? (
        <p className="px-5 py-6 text-grau">Dieser Auftrag ist ohne Angebot entstanden. Kommt etwas dazu, leg einen Nachtrag an.</p>
      ) : (
        <>
          <ul className="divide-y divide-linie">
            {angebote.map((a) => (
              <li key={a.id} className={ZEILE}>
                <ZeilenLink to="/angebote/$angebotId" params={{ angebotId: a.id }} className="min-w-0 break-words sm:flex-1 sm:truncate">
                  <span className="zahl font-normal text-grau">{a.nummer}</span> {a.titel}
                </ZeilenLink>
                <span className={ZEILE_ANGABEN}>
                  {a.typ === 'nachtrag' && <Badge variante="signal">Nachtrag</Badge>}
                  <Badge variante={ANGEBOT_STATUS[a.status].variante}>{ANGEBOT_STATUS[a.status].label}</Badge>
                  <span className="zahl ml-auto sm:order-first sm:ml-0">{euro(a.netto_cents)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline justify-between gap-3 border-t border-linie-stark px-5 py-3">
            <span className="font-semibold">Auftragswert netto</span>
            <span className="zahl text-lg font-medium">{euro(wert)}</span>
          </div>
        </>
      )}

      <Dialog offen={offen} onOffen={setOffen} titel="Nachtrag anlegen" beschreibung="Zusatzleistung zu diesem Auftrag. Du trägst gleich die Positionen ein." breite="schmal">
        <Formular
          key={String(offen)}
          felder={[{ name: 'titel', label: 'Titel', pflicht: true, platzhalter: 'z. B. Zusätzlich Küche streichen', spalten: 2 }]}
          start={{ titel: '' }}
          absenden="Nachtrag anlegen"
          onAbbrechen={() => setOffen(false)}
          onAbsenden={async ({ titel }) => {
            const nachtrag = await anlegen.mutateAsync(titel)
            setOffen(false)
            await navigate({ to: '/angebote/$angebotId', params: { angebotId: nachtrag.id } })
          }}
        />
      </Dialog>
    </Karte>
  )
}

export function RechnungenKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { abo } = useKontext()
  const navigate = useNavigate()
  const { data: rechnungen = [] } = useQuery(auftragRechnungenAbfrage(auftrag.id))
  const { data: angebote = [] } = useQuery(auftragAngeboteAbfrage(auftrag.id))
  const erstellen = useRechnungErstellen(auftrag.id)
  const [abschlag, setAbschlag] = useState(false)
  const wert = auftragswert(angebote)
  const abschlaege = rechnungen.filter((r) => r.typ === 'abschlag' && r.status !== 'storniert')
  const abgerechnet = rechnungen.some((r) => (r.typ === 'rechnung' || r.typ === 'schluss') && r.status !== 'storniert')
  const darfErstellen = abo.schreibbar && auftrag.status !== 'storniert'

  const anlegen = (typ: 'rechnung' | 'schluss') =>
    erstellen.mutate(
      { typ },
      {
        onSuccess: (id) => navigate({ to: '/rechnungen/$rechnungId', params: { rechnungId: id } }),
        onError: (err) => toast.error(err.message),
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
                {istUeberfaellig(r) ? <Badge variante="fehler">Überfällig</Badge> : <Badge variante={RECHNUNG_STATUS[r.status].variante}>{RECHNUNG_STATUS[r.status].label}</Badge>}
                <span className="zahl ml-auto sm:order-first sm:ml-0">{euro(r.forderung_cents)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {abgerechnet && darfErstellen && (
        <p className="border-t border-linie px-5 py-3 text-sm text-grau">
          Für diesen Auftrag gibt es schon eine Rechnung. Eine weitere enthält wieder alle Positionen der Angebote.
        </p>
      )}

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
