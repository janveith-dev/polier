import { useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plus, ShoppingCart } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, Laden, Leer, Reiter, Tabelle, Td, Th, ZeilenLink } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { useKontext } from '#/lib/kontext'
import { datum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { bestellungenAbfrage, lieferantenAbfrage, useBestellungAnlegen, type BestellungZeile } from './abfragen'
import { BESTELL_STATUS, bestellwert, type BestellStatus } from './rechnen'
import { LieferantDialog } from './lieferanten-reiter'

export function BestellStatusBadge({ status }: { status: string }) {
  const s = BESTELL_STATUS[status as BestellStatus] ?? { label: status, badge: 'neutral' as const }
  return <Badge variante={s.badge}>{s.label}</Badge>
}

export function BestellungDialog({
  offen,
  onOffen,
  auftragId,
}: {
  offen: boolean
  onOffen: (o: boolean) => void
  /** Vorbelegter Auftrag, wenn die Bestellung von der Auftragsseite aus entsteht. */
  auftragId?: string
}) {
  const navigate = useNavigate()
  const anlegen = useBestellungAnlegen()
  const { data: lieferanten = [] } = useQuery({ ...lieferantenAbfrage, enabled: offen })
  const { data: auftraege = [] } = useQuery({ ...auftraegeAuswahlAbfrage, enabled: offen })
  const [lieferant, setLieferant] = useState('')
  const [auftrag, setAuftrag] = useState(auftragId ?? '')
  const [liefertermin, setLiefertermin] = useState('')
  const [notiz, setNotiz] = useState('')
  const [neuerLieferant, setNeuerLieferant] = useState(false)
  const aktive = lieferanten.filter((l) => l.aktiv)

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Neue Bestellung">
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!lieferant) return
          anlegen.mutate(
            { lieferant_id: lieferant, auftrag_id: auftrag || null, liefertermin: liefertermin || null, notiz: notiz.trim() || null },
            {
              onSuccess: (b) => {
                onOffen(false)
                void navigate({ to: '/bestellungen/$bestellungId', params: { bestellungId: b.id } })
              },
              onError: (fehler) => toast.error(fehler.message),
            },
          )
        }}
      >
        <Feld label="Lieferant" pflicht>
          {(id) => (
            <div className="flex gap-2">
              <Auswahl id={id} value={lieferant} onChange={(e) => setLieferant(e.target.value)} required>
                <option value="">Lieferant wählen</option>
                {aktive.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Auswahl>
              <Knopf variante="sekundaer" groesse="icon" className="shrink-0" onClick={() => setNeuerLieferant(true)} aria-label="Neuen Lieferanten anlegen">
                <Plus className="h-4 w-4" />
              </Knopf>
            </div>
          )}
        </Feld>
        <Feld
          label="Für Auftrag"
          hinweis={auftrag ? 'Die Ware zählt beim Wareneingang als Materialkosten des Auftrags.' : 'Ohne Auftrag geht die Ware beim Wareneingang ins Lager.'}
        >
          {(id) => (
            <Auswahl id={id} value={auftrag} onChange={(e) => setAuftrag(e.target.value)}>
              <option value="">Kein Auftrag (Lager)</option>
              {auftraege.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nummer} · {a.titel}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <Feld label="Gewünschter Liefertermin">{(id) => <Eingabe id={id} type="date" value={liefertermin} onChange={(e) => setLiefertermin(e.target.value)} />}</Feld>
        <Feld label="Notiz">{(id) => <Textfeld id={id} rows={2} value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="z. B. Lieferung direkt auf die Baustelle" />}</Feld>
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={anlegen.isPending} disabled={!lieferant}>
            Anlegen
          </Knopf>
        </DialogAktionen>
      </form>
      <LieferantDialog offen={neuerLieferant} onOffen={setNeuerLieferant} onGespeichert={(l) => setLieferant(l.id)} />
    </Dialog>
  )
}

type Filter = 'offen' | 'geliefert' | 'alle'

export function BestellungenReiter() {
  const { abo } = useKontext()
  const { data: bestellungen = [], isPending } = useQuery(bestellungenAbfrage)
  const [filter, setFilter] = useState<Filter>('offen')
  const [neu, setNeu] = useState(false)

  const gruppen = useMemo(
    () =>
      ({
        offen: bestellungen.filter((b) => b.status === 'entwurf' || b.status === 'bestellt' || b.status === 'teilgeliefert'),
        geliefert: bestellungen.filter((b) => b.status === 'geliefert'),
        alle: bestellungen,
      }) satisfies Record<Filter, BestellungZeile[]>,
    [bestellungen],
  )
  const liste = gruppen[filter]
  const ziel = (b: BestellungZeile) => (b.auftraege ? `${b.auftraege.nummer} · ${b.auftraege.titel}` : 'Lager')

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Reiter
          aktiv={filter}
          onWechsel={setFilter}
          werte={[
            { wert: 'offen', label: 'Offen', anzahl: gruppen.offen.length },
            { wert: 'geliefert', label: 'Geliefert' },
            { wert: 'alle', label: 'Alle' },
          ]}
        />
        {abo.schreibbar && (
          <Knopf onClick={() => setNeu(true)}>
            <Plus className="h-4 w-4" />
            Neue Bestellung
          </Knopf>
        )}
      </div>

      <Karte>
        {isPending ? (
          <Laden />
        ) : bestellungen.length === 0 ? (
          <Leer
            icon={ShoppingCart}
            titel="Noch keine Bestellung"
            text="Bestell Material für einen Auftrag oder fürs Lager. Beim Wareneingang bucht Polier die Kosten auf den Auftrag oder den Bestand ins Lager."
            aktion={abo.schreibbar && <Knopf onClick={() => setNeu(true)}>Bestellung anlegen</Knopf>}
          />
        ) : liste.length === 0 ? (
          <p className="px-5 py-8 text-center text-grau">{filter === 'offen' ? 'Nichts offen. Alles geliefert.' : 'Keine Bestellungen in dieser Ansicht.'}</p>
        ) : (
          <>
            <div className="hidden md:block">
              <Tabelle>
                <thead>
                  <tr>
                    <Th>Nummer</Th>
                    <Th>Lieferant</Th>
                    <Th>Für</Th>
                    <Th>Status</Th>
                    <Th>Bestellt</Th>
                    <Th>Liefertermin</Th>
                    <Th rechts>Wert netto</Th>
                  </tr>
                </thead>
                <tbody>
                  {liste.map((b) => (
                    <tr key={b.id} className="hover:bg-beton/60">
                      <Td>
                        <ZeilenLink to="/bestellungen/$bestellungId" params={{ bestellungId: b.id }} className="zahl">
                          {b.nummer}
                        </ZeilenLink>
                      </Td>
                      <Td>{b.lieferanten?.name}</Td>
                      <Td className="max-w-[260px] truncate text-grau">{ziel(b)}</Td>
                      <Td>
                        <BestellStatusBadge status={b.status} />
                      </Td>
                      <Td className="text-grau">{datum(b.bestellt_am)}</Td>
                      <Td className="text-grau">{datum(b.liefertermin)}</Td>
                      <Td zahl>{euro(bestellwert(b.bestell_positionen))}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tabelle>
            </div>
            <ul className="divide-y divide-linie md:hidden">
              {liste.map((b) => (
                <li key={b.id}>
                  <Link to="/bestellungen/$bestellungId" params={{ bestellungId: b.id }} className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{b.lieferanten?.name}</p>
                      <p className="truncate text-sm text-grau">
                        <span className="zahl">{b.nummer}</span> · {ziel(b)}
                      </p>
                      <p className="mt-1">
                        <BestellStatusBadge status={b.status} />
                      </p>
                    </div>
                    <span className="zahl shrink-0 font-semibold">{euro(bestellwert(b.bestell_positionen))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Karte>

      <BestellungDialog offen={neu} onOffen={setNeu} />
    </>
  )
}
