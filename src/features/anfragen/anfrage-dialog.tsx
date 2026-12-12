import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, BetragEingabe, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Meldung } from '#/components/ui/bausteine'
import { KundeWahl } from '#/features/kunden/kunde-wahl'
import { mitarbeiterAbfrage } from '#/features/mitarbeiter/abfragen'
import { ANFRAGE_QUELLEN } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { useAnfrageSpeichern, type Anfrage } from './abfragen'
import { STUFEN_CHANCE, chanceLesen } from './chance'

interface Werte {
  titel: string
  kunde_id: string | null
  kontakt_name: string
  kontakt_telefon: string
  kontakt_email: string
  ort: string
  beschreibung: string
  quelle: Enums['anfrage_quelle']
  wert_cents: number | null
  wahrscheinlichkeit: string
  zustaendig_id: string | null
}

const leerZuNull = (text: string) => (text.trim() === '' ? null : text.trim())

function Maske({ anfrage, onFertig, onAbbrechen }: { anfrage?: Anfrage; onFertig: (a: Anfrage) => void; onAbbrechen: () => void }) {
  const speichern = useAnfrageSpeichern()
  const { data: mitarbeiter = [] } = useQuery(mitarbeiterAbfrage)
  const [werte, setWerte] = useState<Werte>({
    titel: anfrage?.titel ?? '',
    kunde_id: anfrage?.kunde_id ?? null,
    kontakt_name: anfrage?.kontakt_name ?? '',
    kontakt_telefon: anfrage?.kontakt_telefon ?? '',
    kontakt_email: anfrage?.kontakt_email ?? '',
    ort: anfrage?.ort ?? '',
    beschreibung: anfrage?.beschreibung ?? '',
    quelle: anfrage?.quelle ?? 'sonstiges',
    wert_cents: anfrage?.wert_cents ?? null,
    wahrscheinlichkeit: anfrage?.wahrscheinlichkeit != null ? String(anfrage.wahrscheinlichkeit) : '',
    zustaendig_id: anfrage?.zustaendig_id ?? null,
  })
  const [fehler, setFehler] = useState<string | null>(null)
  const stufe = anfrage?.status ?? 'anfrage'
  const offen = stufe !== 'gewonnen' && stufe !== 'verloren'
  const setze = <K extends keyof Werte>(name: K, wert: Werte[K]) => setWerte((alt) => ({ ...alt, [name]: wert }))

  async function absenden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    if (werte.titel.trim() === '') {
      setFehler('Gib der Anfrage einen Titel, zum Beispiel „Wohnung streichen“.')
      return
    }
    if (!werte.kunde_id && !werte.kontakt_name.trim() && !werte.kontakt_telefon.trim() && !werte.kontakt_email.trim()) {
      setFehler('Wähle einen Kunden oder trag einen Kontakt ein. Sonst weiß später keiner, wen er anrufen soll.')
      return
    }
    const wahrscheinlichkeit = chanceLesen(werte.wahrscheinlichkeit)
    if (wahrscheinlichkeit === undefined) {
      setFehler('Die Wahrscheinlichkeit ist eine ganze Zahl von 0 bis 100. Oder lass das Feld leer.')
      return
    }
    try {
      const gespeichert = await speichern.mutateAsync({
        id: anfrage?.id,
        werte: {
          titel: werte.titel.trim(),
          kunde_id: werte.kunde_id,
          kontakt_name: leerZuNull(werte.kontakt_name),
          kontakt_telefon: leerZuNull(werte.kontakt_telefon),
          kontakt_email: leerZuNull(werte.kontakt_email),
          ort: leerZuNull(werte.ort),
          beschreibung: leerZuNull(werte.beschreibung),
          quelle: werte.quelle,
          wert_cents: werte.wert_cents,
          wahrscheinlichkeit,
          zustaendig_id: werte.zustaendig_id,
        },
      })
      toast.success(anfrage ? 'Anfrage gespeichert' : 'Anfrage angelegt')
      onFertig(gespeichert)
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <form onSubmit={absenden} noValidate>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <Feld label="Worum geht es?" pflicht className="sm:col-span-2">
          {(id) => <Eingabe id={id} autoFocus placeholder="z. B. Wohnzimmer und Flur streichen" value={werte.titel} onChange={(e) => setze('titel', e.target.value)} />}
        </Feld>
        <Feld label="Kunde" className="sm:col-span-2" hinweis={werte.kunde_id ? undefined : 'Noch kein Kunde? Dann reicht erst einmal der Kontakt unten.'}>
          {(id) => <KundeWahl id={id} wert={werte.kunde_id} onWert={(k) => setze('kunde_id', k)} />}
        </Feld>
        {!werte.kunde_id && (
          <>
            <Feld label="Name" className="sm:col-span-2">
              {(id) => <Eingabe id={id} autoComplete="off" placeholder="Wer hat angefragt?" value={werte.kontakt_name} onChange={(e) => setze('kontakt_name', e.target.value)} />}
            </Feld>
            <Feld label="Telefon">
              {(id) => <Eingabe id={id} type="tel" autoComplete="off" value={werte.kontakt_telefon} onChange={(e) => setze('kontakt_telefon', e.target.value)} />}
            </Feld>
            <Feld label="E-Mail">
              {(id) => <Eingabe id={id} type="email" autoComplete="off" value={werte.kontakt_email} onChange={(e) => setze('kontakt_email', e.target.value)} />}
            </Feld>
          </>
        )}
        <Feld label="Ort">{(id) => <Eingabe id={id} placeholder="Wo ist die Baustelle?" value={werte.ort} onChange={(e) => setze('ort', e.target.value)} />}</Feld>
        <Feld label="Gekommen über">
          {(id) => (
            <Auswahl id={id} value={werte.quelle} onChange={(e) => setze('quelle', e.target.value as Werte['quelle'])}>
              {Object.entries(ANFRAGE_QUELLEN).map(([wert, label]) => (
                <option key={wert} value={wert}>
                  {label}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <Feld label="Geschätzter Wert netto" hinweis="Grob reicht. Mit dem Angebot wird daraus die Angebotssumme.">
          {(id) => <BetragEingabe id={id} wert={werte.wert_cents} onWert={(w) => setze('wert_cents', w)} placeholder="0,00" />}
        </Feld>
        {offen && (
          <Feld label="Wahrscheinlichkeit in %" hinweis={`Leer: Richtwert der Stufe (${STUFEN_CHANCE[stufe]} %).`}>
            {(id) => (
              <Eingabe
                id={id}
                inputMode="numeric"
                autoComplete="off"
                placeholder={String(STUFEN_CHANCE[stufe])}
                value={werte.wahrscheinlichkeit}
                onChange={(e) => setze('wahrscheinlichkeit', e.target.value)}
              />
            )}
          </Feld>
        )}
        <Feld label="Zuständig" className={offen ? 'sm:col-span-2' : undefined}>
          {(id) => (
            <Auswahl id={id} value={werte.zustaendig_id ?? ''} onChange={(e) => setze('zustaendig_id', e.target.value || null)}>
              <option value="">Noch niemand</option>
              {mitarbeiter
                .filter((m) => m.aktiv || m.id === werte.zustaendig_id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.vorname} {m.nachname}
                  </option>
                ))}
            </Auswahl>
          )}
        </Feld>
        <Feld label="Beschreibung" className="sm:col-span-2">
          {(id) => (
            <Textfeld id={id} rows={4} placeholder="Was will der Kunde? Was wurde am Telefon besprochen?" value={werte.beschreibung} onChange={(e) => setze('beschreibung', e.target.value)} />
          )}
        </Feld>
      </div>
      {fehler && (
        <Meldung variante="fehler" className="mt-4">
          {fehler}
        </Meldung>
      )}
      <DialogAktionen>
        <Knopf variante="sekundaer" onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={speichern.isPending}>
          Speichern
        </Knopf>
      </DialogAktionen>
    </form>
  )
}

export function AnfrageDialog({ offen, onOffen, anfrage, onGespeichert }: { offen: boolean; onOffen: (o: boolean) => void; anfrage?: Anfrage; onGespeichert?: (a: Anfrage) => void }) {
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={anfrage ? 'Anfrage bearbeiten' : 'Neue Anfrage'}>
      {/* Der Schlüssel setzt die Maske zurück, wenn der Dialog für einen anderen Datensatz aufgeht. */}
      <Maske
        key={`${anfrage?.id ?? 'neu'}-${anfrage?.aktualisiert_am ?? ''}`}
        anfrage={anfrage}
        onAbbrechen={() => onOffen(false)}
        onFertig={(a) => {
          onOffen(false)
          onGespeichert?.(a)
        }}
      />
    </Dialog>
  )
}
