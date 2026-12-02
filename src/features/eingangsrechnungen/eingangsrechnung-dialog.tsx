import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { Paperclip } from 'lucide-react'
import { toast } from 'sonner'
import { Meldung } from '#/components/ui/bausteine'
import { Auswahl, BetragEingabe, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { Dateien } from '#/features/dateien/dateien'
import { bestellungenAbfrage, lieferantenAbfrage } from '#/features/einkauf/abfragen'
import { useKontext } from '#/lib/kontext'
import { isoDatum } from '#/lib/format'
import { euro } from '#/lib/geld'
import { LEISTUNGSARTEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { useEingangsrechnungSpeichern, type Eingangsrechnung } from './abfragen'
import { KATEGORIEN, ausBrutto, ausNetto, type Kategorie } from './rechnen'

const FREI = '__frei'

interface Vorgaben {
  auftrag_id?: string
  bestellung_id?: string
  lieferant_id?: string
}

/** Eingangsrechnung erfassen oder ändern. `vorgaben` belegt neue Rechnungen vor (z. B. von der Auftragsseite). */
export function EingangsrechnungDialog({
  rechnung,
  vorgaben,
  onZu,
}: {
  rechnung?: Eingangsrechnung
  vorgaben?: Vorgaben
  onZu: () => void
}) {
  const { betrieb } = useKontext()
  const speichern = useEingangsrechnungSpeichern(betrieb.id)
  const { data: lieferanten = [] } = useQuery(lieferantenAbfrage)
  const { data: auftraege = [] } = useQuery(auftraegeAuswahlAbfrage)
  const { data: bestellungen = [] } = useQuery(bestellungenAbfrage)

  const startLieferant = rechnung ? (rechnung.lieferant_id ?? FREI) : (vorgaben?.lieferant_id ?? '')
  const [lieferant, setLieferant] = useState(startLieferant)
  const [name, setName] = useState(rechnung && !rechnung.lieferant_id ? rechnung.lieferant_name : '')
  const [nummer, setNummer] = useState(rechnung?.nummer ?? '')
  const [datum, setDatum] = useState(rechnung?.rechnungsdatum ?? isoDatum())
  const [faellig, setFaellig] = useState(rechnung ? (rechnung.faellig_am ?? '') : isoDatum(addDays(new Date(), 14)))
  const [satz, setSatz] = useState(String(rechnung?.ust_satz ?? (betrieb.kleinunternehmer ? 19 : 19)))
  const [netto, setNetto] = useState<number | null>(rechnung?.netto_cents ?? null)
  const [ust, setUst] = useState<number | null>(rechnung?.ust_cents ?? null)
  const [brutto, setBrutto] = useState<number | null>(rechnung?.brutto_cents ?? null)
  const [auftrag, setAuftrag] = useState(rechnung?.auftrag_id ?? vorgaben?.auftrag_id ?? '')
  const [bestellung, setBestellung] = useState(rechnung?.bestellung_id ?? vorgaben?.bestellung_id ?? '')
  const [kostenart, setKostenart] = useState<Enums['leistungsart']>(rechnung?.kostenart ?? 'material')
  const [kategorie, setKategorie] = useState<Kategorie>((rechnung?.kategorie as Kategorie | undefined) ?? 'material')
  const [notiz, setNotiz] = useState(rechnung?.notiz ?? '')
  const [beleg, setBeleg] = useState<File | null>(null)
  const [meldung, setMeldung] = useState<string | null>(null)
  const dateiwahl = useRef<HTMLInputElement>(null)

  const waehlbar = lieferanten.filter((l) => l.aktiv || l.id === rechnung?.lieferant_id)
  const lieferantId = lieferant && lieferant !== FREI ? lieferant : null
  // Bestellungen dieses Lieferanten; mit Auftrag nur die des Auftrags.
  const passende = bestellungen.filter(
    (b) => b.status !== 'storniert' && (!lieferantId || b.lieferant_id === lieferantId) && (!auftrag || b.auftrag_id === auftrag || b.id === bestellung),
  )

  function nettoGeaendert(wert: number | null) {
    setNetto(wert)
    if (wert !== null) {
      const b = ausNetto(wert, Number(satz))
      setUst(b.ust_cents)
      setBrutto(b.brutto_cents)
    }
  }
  function bruttoGeaendert(wert: number | null) {
    setBrutto(wert)
    if (wert !== null) {
      const b = ausBrutto(wert, Number(satz))
      setNetto(b.netto_cents)
      setUst(b.ust_cents)
    }
  }
  function ustGeaendert(wert: number | null) {
    setUst(wert)
    if (wert !== null && netto !== null) setBrutto(netto + wert)
  }
  function satzGeaendert(wert: string) {
    setSatz(wert)
    if (netto !== null) {
      const b = ausNetto(netto, Number(wert))
      setUst(b.ust_cents)
      setBrutto(b.brutto_cents)
    }
  }
  function bestellungGewaehlt(id: string) {
    setBestellung(id)
    const b = bestellungen.find((x) => x.id === id)
    if (!b) return
    if (!lieferantId) setLieferant(b.lieferant_id)
    if (b.auftrag_id && !auftrag) setAuftrag(b.auftrag_id)
  }

  const vollstaendig = (lieferantId !== null || name.trim() !== '') && netto !== null && ust !== null && brutto !== null && datum !== ''

  async function senden() {
    if (!vollstaendig) return
    setMeldung(null)
    try {
      await speichern.mutateAsync({
        id: rechnung?.id,
        beleg,
        werte: {
          lieferant_id: lieferantId,
          // Bei gewähltem Lieferanten trägt die Datenbank den Namen ein.
          lieferant_name: lieferantId ? '' : name.trim(),
          nummer: nummer.trim() || null,
          rechnungsdatum: datum,
          faellig_am: faellig || null,
          netto_cents: netto,
          ust_satz: Number(satz),
          ust_cents: ust,
          brutto_cents: brutto,
          auftrag_id: auftrag || null,
          bestellung_id: bestellung || null,
          kostenart,
          kategorie: auftrag ? 'material' : kategorie,
          notiz: notiz.trim() || null,
        },
      })
      toast.success(rechnung ? 'Rechnung gespeichert' : 'Rechnung erfasst')
      onZu()
    } catch (fehler) {
      setMeldung(fehler instanceof Error ? fehler.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel={rechnung ? 'Eingangsrechnung bearbeiten' : 'Eingangsrechnung erfassen'} breite="breit">
      <form
        className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          void senden()
        }}
      >
        <Feld label="Lieferant" pflicht className={lieferant === FREI ? '' : 'sm:col-span-2'}>
          {(id) => (
            <Auswahl id={id} value={lieferant} onChange={(e) => setLieferant(e.target.value)} required>
              <option value="">Bitte wählen</option>
              {waehlbar.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
              <option value={FREI}>Anderer (Name eintragen)</option>
            </Auswahl>
          )}
        </Feld>
        {lieferant === FREI && (
          <Feld label="Name" pflicht>
            {(id) => <Eingabe id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Tankstelle, Baumarkt" required />}
          </Feld>
        )}
        <Feld label="Rechnungsnummer">{(id) => <Eingabe id={id} value={nummer} onChange={(e) => setNummer(e.target.value)} />}</Feld>
        <div className="grid grid-cols-2 gap-3">
          <Feld label="Rechnungsdatum" pflicht>
            {(id) => <Eingabe id={id} type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />}
          </Feld>
          <Feld label="Fällig am">{(id) => <Eingabe id={id} type="date" value={faellig} onChange={(e) => setFaellig(e.target.value)} />}</Feld>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
          <Feld label="Netto" pflicht>
            {(id) => <BetragEingabe id={id} wert={netto} onWert={nettoGeaendert} placeholder="0,00" />}
          </Feld>
          <Feld label="Steuersatz">
            {(id) => (
              <Auswahl id={id} value={satz} onChange={(e) => satzGeaendert(e.target.value)}>
                <option value="19">19 %</option>
                <option value="7">7 %</option>
                <option value="0">0 %</option>
              </Auswahl>
            )}
          </Feld>
          <Feld label="Umsatzsteuer">{(id) => <BetragEingabe id={id} wert={ust} onWert={ustGeaendert} placeholder="0,00" />}</Feld>
          <Feld label="Brutto" pflicht>
            {(id) => <BetragEingabe id={id} wert={brutto} onWert={bruttoGeaendert} placeholder="0,00" />}
          </Feld>
        </div>
        <p className="-mt-2 text-sm text-grau sm:col-span-2">
          Trag Netto oder Brutto ein, der Rest rechnet sich. Bei gemischten Steuersätzen überschreibst du die Umsatzsteuer. Gutschriften mit Minus.
        </p>

        <Feld label="Auftrag" hinweis={auftrag ? 'Zählt in der Nachkalkulation des Auftrags.' : 'Ohne Auftrag sind es Betriebskosten.'}>
          {(id) => (
            <Auswahl id={id} value={auftrag} onChange={(e) => setAuftrag(e.target.value)}>
              <option value="">Kein Auftrag</option>
              {auftraege.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nummer} · {a.titel}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        {auftrag ? (
          <Feld label="Kostenart">
            {(id) => (
              <Auswahl id={id} value={kostenart} onChange={(e) => setKostenart(e.target.value as Enums['leistungsart'])}>
                {Object.entries(LEISTUNGSARTEN).map(([wert, label]) => (
                  <option key={wert} value={wert}>
                    {label}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        ) : (
          <Feld label="Kategorie">
            {(id) => (
              <Auswahl id={id} value={kategorie} onChange={(e) => setKategorie(e.target.value as Kategorie)}>
                {Object.entries(KATEGORIEN).map(([wert, label]) => (
                  <option key={wert} value={wert}>
                    {label}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        )}
        {passende.length > 0 && (
          <Feld
            label="Gehört zur Bestellung"
            className="sm:col-span-2"
            hinweis="Ist die Rechnung zur Bestellung da, zählt in der Nachkalkulation die Rechnung statt des Wareneingangs."
          >
            {(id) => (
              <Auswahl id={id} value={bestellung} onChange={(e) => bestellungGewaehlt(e.target.value)}>
                <option value="">Keine Bestellung</option>
                {passende.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nummer} · {b.lieferanten?.name}
                    {b.auftraege ? ` · ${b.auftraege.nummer}` : ' · Lager'}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        )}
        <Feld label="Notiz" className="sm:col-span-2">
          {(id) => <Textfeld id={id} rows={2} value={notiz} onChange={(e) => setNotiz(e.target.value)} />}
        </Feld>

        <div className="sm:col-span-2">
          <p className="mb-1.5 text-sm font-semibold">Beleg</p>
          {rechnung ? (
            <Dateien bezug="eingangsrechnung" bezugId={rechnung.id} />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <input ref={dateiwahl} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setBeleg(e.target.files?.[0] ?? null)} />
              <Knopf variante="sekundaer" onClick={() => dateiwahl.current?.click()}>
                <Paperclip className="h-4 w-4" />
                {beleg ? 'Andere Datei' : 'PDF oder Foto anhängen'}
              </Knopf>
              {beleg && <span className="min-w-0 truncate text-sm text-grau">{beleg.name}</span>}
            </div>
          )}
        </div>

        {meldung && (
          <Meldung variante="fehler" className="sm:col-span-2">
            {meldung}
          </Meldung>
        )}
        <div className="sm:col-span-2">
          <DialogAktionen>
            <span className="mr-auto hidden self-center text-grau sm:block">{brutto !== null && <>Zu zahlen: <span className="zahl font-semibold text-graphit">{euro(brutto)}</span></>}</span>
            <Knopf variante="sekundaer" onClick={onZu}>
              Abbrechen
            </Knopf>
            <Knopf type="submit" laedt={speichern.isPending} disabled={!vollstaendig}>
              Speichern
            </Knopf>
          </DialogAktionen>
        </div>
      </form>
    </Dialog>
  )
}
