import { useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { PackagePlus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Karte, KartenKopf, Laden, Meldung, ZeilenLink } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, MengeEingabe } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import {
  auftragBestellungenAbfrage,
  bestellvorschlagAbfrage,
  lieferantenAbfrage,
  useBestellungenAusVorschlag,
} from '#/features/einkauf/abfragen'
import { BestellStatusBadge, BestellungDialog } from '#/features/einkauf/bestellungen-reiter'
import { bestellwert, type VorschlagZeile } from '#/features/einkauf/rechnen'
import { name } from '#/features/mitarbeiter/abfragen'
import { datumKurz, isoDatum } from '#/lib/format'
import { euro, menge } from '#/lib/geld'
import { istBuero, useKontext } from '#/lib/kontext'
import { EINHEITEN } from '#/lib/status'
import { katalogNamenAbfrage, materialBuchungenAbfrage, useMaterialBuchen, useMaterialLoeschen, type KatalogName, type MaterialBuchung } from './abfragen'

/** Verbrauch buchen: Artikel aus dem Katalog suchen oder frei eintragen. */
function MaterialDialog({ auftragId, onZu }: { auftragId: string; onZu: () => void }) {
  const { data: katalog = [] } = useQuery(katalogNamenAbfrage)
  const buchen = useMaterialBuchen(auftragId)
  const [suche, setSuche] = useState('')
  const [artikel, setArtikel] = useState<KatalogName | null>(null)
  const [einheit, setEinheit] = useState('Stk')
  const [anzahl, setAnzahl] = useState<number | null>(null)
  const [datum, setDatum] = useState(isoDatum())
  const [ausLager, setAusLager] = useState(false)
  const [notiz, setNotiz] = useState('')
  const [meldung, setMeldung] = useState<string | null>(null)

  const material = useMemo(() => katalog.filter((k) => k.leistungsart === 'material'), [katalog])
  const begriff = suche.trim().toLowerCase()
  const treffer = begriff.length < 2 || artikel ? [] : material.filter((k) => k.kurztext.toLowerCase().includes(begriff) || k.nummer.toLowerCase().includes(begriff)).slice(0, 6)
  const bezeichnung = artikel ? artikel.kurztext : suche.trim()
  const reichtNicht = ausLager && artikel !== null && anzahl !== null && anzahl > artikel.lager_menge

  function waehlen(k: KatalogName) {
    setArtikel(k)
    setSuche(k.kurztext)
    setEinheit(k.einheit)
    setAusLager(k.lager_menge > 0)
  }

  function senden() {
    if (!bezeichnung || anzahl === null || anzahl <= 0) return
    setMeldung(null)
    buchen.mutate(
      {
        katalog_id: artikel?.id ?? null,
        bezeichnung,
        menge: anzahl,
        einheit: einheit.trim() || 'Stk',
        datum,
        aus_lager: artikel !== null && ausLager,
        notiz: notiz.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success('Material gebucht')
          onZu()
        },
        onError: (fehler) => setMeldung(fehler.message),
      },
    )
  }

  return (
    <Dialog offen onOffen={(o) => !o && onZu()} titel="Material buchen" beschreibung="Was auf dieser Baustelle verbraucht wurde." breite="schmal">
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          senden()
        }}
      >
        <Feld label="Artikel" pflicht hinweis={artikel ? undefined : 'Tipp den Namen. Steht der Artikel im Katalog, wähl ihn aus der Liste.'}>
          {(id) => (
            <Eingabe
              id={id}
              value={suche}
              autoComplete="off"
              placeholder="z. B. Dispersionsfarbe weiß"
              onChange={(e) => {
                setSuche(e.target.value)
                if (artikel) {
                  setArtikel(null)
                  setAusLager(false)
                }
              }}
              required
            />
          )}
        </Feld>
        {treffer.length > 0 && (
          <ul className="-mt-2 divide-y divide-linie overflow-hidden rounded-kachel border border-linie">
            {treffer.map((k) => (
              <li key={k.id}>
                <button type="button" className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left hover:bg-beton" onClick={() => waehlen(k)}>
                  <span className="min-w-0 break-words font-semibold">{k.kurztext}</span>
                  <span className="zahl shrink-0 text-sm text-grau">
                    {k.lager_menge > 0 ? `${menge(k.lager_menge)} ${k.einheit} im Lager` : k.einheit}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Feld label="Menge" pflicht>
            {(id) => <MengeEingabe id={id} wert={anzahl} onWert={setAnzahl} placeholder="0" />}
          </Feld>
          <Feld label="Einheit">
            {(id) =>
              artikel ? (
                <Eingabe id={id} value={einheit} disabled />
              ) : (
                <Auswahl id={id} value={einheit} onChange={(e) => setEinheit(e.target.value)}>
                  {EINHEITEN.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </Auswahl>
              )
            }
          </Feld>
        </div>
        <Feld label="Datum" pflicht>
          {(id) => <Eingabe id={id} type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />}
        </Feld>
        {artikel && (
          <label className="flex items-start gap-2.5">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={ausLager} onChange={(e) => setAusLager(e.target.checked)} />
            <span>
              <span className="font-semibold">Aus dem Lager genommen</span>
              <span className="block text-sm text-grau">
                Im Lager: {menge(artikel.lager_menge)} {artikel.einheit}. Der Bestand sinkt um die gebuchte Menge.
              </span>
            </span>
          </label>
        )}
        {reichtNicht && <Meldung>Das ist mehr, als im Lager steht. Gebucht wird trotzdem, der Bestand geht dann ins Minus.</Meldung>}
        <Feld label="Notiz">{(id) => <Eingabe id={id} value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="optional" />}</Feld>
        {meldung && <Meldung variante="fehler">{meldung}</Meldung>}
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={onZu}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={buchen.isPending} disabled={!bezeichnung || anzahl === null || anzahl <= 0}>
            Buchen
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

/** Was laut Angebot noch fehlt, je Zeile mit Lieferant. Legt Bestellentwürfe an. */
function VorschlagDialog({ auftragId, onZu }: { auftragId: string; onZu: () => void }) {
  const navigate = useNavigate()
  const { data: zeilen, isPending } = useQuery({ ...bestellvorschlagAbfrage(auftragId), staleTime: 0 })
  const { data: lieferanten = [] } = useQuery(lieferantenAbfrage)
  const anlegen = useBestellungenAusVorschlag(auftragId)
  const [wahl, setWahl] = useState<Record<string, string>>({})
  const [mengen, setMengen] = useState<Record<string, number | null>>({})
  const aktive = lieferanten.filter((l) => l.aktiv)

  const offen = (zeilen ?? []).filter((z) => z.vorschlag > 0)
  const lieferantVon = (z: VorschlagZeile) => wahl[z.schluessel] ?? z.lieferant_id ?? ''
  const mengeVon = (z: VorschlagZeile) => (z.schluessel in mengen ? mengen[z.schluessel] : z.vorschlag)
  const bereit = offen
    .map((z) => ({ ...z, vorschlag: mengeVon(z) ?? 0, lieferant_id: lieferantVon(z) }))
    .filter((z): z is VorschlagZeile & { lieferant_id: string } => z.vorschlag > 0 && z.lieferant_id !== '')
  const anzahlLieferanten = new Set(bereit.map((z) => z.lieferant_id)).size

  return (
    <Dialog
      offen
      onOffen={(o) => !o && onZu()}
      titel="Bestellvorschlag"
      beschreibung="Material aus dem angenommenen Angebot, abzüglich dessen, was schon bestellt ist oder im Lager liegt."
      breite="breit"
    >
      {isPending ? (
        <Laden />
      ) : (zeilen ?? []).length === 0 ? (
        <p className="py-4 text-grau">Im angenommenen Angebot steht kein Material. Leg die Bestellung von Hand an.</p>
      ) : offen.length === 0 ? (
        <p className="py-4 text-grau">Alles da: Das kalkulierte Material ist bestellt oder liegt im Lager.</p>
      ) : (
        <>
          <ul className="divide-y divide-linie border-y border-linie">
            {offen.map((z) => (
              <li key={z.schluessel} className="grid grid-cols-[1fr_6.5rem] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[1fr_6.5rem_13rem]">
                <span className="min-w-0">
                  <span className="break-words font-semibold">{z.bezeichnung}</span>
                  <span className="block text-sm text-grau">
                    Bedarf {menge(z.bedarf)} {z.einheit}
                    {z.bestellt > 0 && ` · bestellt ${menge(z.bestellt)}`}
                    {z.lager > 0 && ` · im Lager ${menge(z.lager)}`}
                  </span>
                </span>
                <MengeEingabe
                  wert={mengeVon(z)}
                  onWert={(w) => setMengen((alt) => ({ ...alt, [z.schluessel]: w }))}
                  aria-label={`Bestellmenge ${z.bezeichnung} in ${z.einheit}`}
                />
                <Auswahl
                  className="col-span-2 sm:col-span-1"
                  value={lieferantVon(z)}
                  onChange={(e) => setWahl((alt) => ({ ...alt, [z.schluessel]: e.target.value }))}
                  aria-label={`Lieferant für ${z.bezeichnung}`}
                >
                  <option value="">Lieferant wählen</option>
                  {aktive.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Auswahl>
              </li>
            ))}
          </ul>
          {aktive.length === 0 && (
            <Meldung className="mt-3">
              Du hast noch keinen Lieferanten.{' '}
              <Link to="/bestellungen" search={{ reiter: 'lieferanten' }} className="font-semibold text-stahl hover:underline">
                Lieferanten anlegen
              </Link>
            </Meldung>
          )}
          <DialogAktionen>
            <Knopf variante="sekundaer" onClick={onZu}>
              Abbrechen
            </Knopf>
            <Knopf
              laedt={anlegen.isPending}
              disabled={bereit.length === 0}
              onClick={() =>
                anlegen.mutate(bereit, {
                  onSuccess: (angelegt) => {
                    toast.success(angelegt.length === 1 ? 'Bestellentwurf angelegt' : `${angelegt.length} Bestellentwürfe angelegt`)
                    onZu()
                    if (angelegt.length === 1) void navigate({ to: '/bestellungen/$bestellungId', params: { bestellungId: angelegt[0].id } })
                  },
                  onError: (fehler) => toast.error(fehler.message),
                })
              }
            >
              {anzahlLieferanten > 1 ? `${anzahlLieferanten} Entwürfe anlegen` : 'Entwurf anlegen'}
            </Knopf>
          </DialogAktionen>
        </>
      )}
    </Dialog>
  )
}

/** Verbrauchtes Material am Auftrag, für alle Rollen. Bestellungen sieht nur das Büro. */
export function MaterialKarte({ auftragId, auftragStatus }: { auftragId: string; auftragStatus: string }) {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const darfBuchen = abo.schreibbar && auftragStatus !== 'storniert'
  const { data: buchungen = [], isPending } = useQuery(materialBuchungenAbfrage(auftragId))
  const { data: bestellungen = [] } = useQuery({ ...auftragBestellungenAbfrage(auftragId), enabled: buero })
  const loeschen = useMaterialLoeschen()
  const [buchen, setBuchen] = useState(false)
  const [vorschlag, setVorschlag] = useState(false)
  const [bestellen, setBestellen] = useState(false)
  const [zuLoeschen, setZuLoeschen] = useState<MaterialBuchung | null>(null)

  return (
    <Karte>
      <KartenKopf
        titel="Material"
        aktion={
          darfBuchen && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setBuchen(true)}>
              <Plus className="h-4 w-4" />
              Material
            </Knopf>
          )
        }
      />
      {isPending ? (
        <Laden />
      ) : buchungen.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch kein Material gebucht. Trag ein, was auf der Baustelle verbraucht wird.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {buchungen.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="break-words font-semibold">{b.bezeichnung}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-grau">
                  <span>
                    {datumKurz(b.datum)}
                    {b.mitarbeiter && ` · ${name(b.mitarbeiter)}`}
                  </span>
                  {b.aus_lager && <Badge variante="stahl">aus Lager</Badge>}
                  {b.notiz && <span className="min-w-0 break-words">{b.notiz}</span>}
                </span>
              </span>
              <span className="zahl shrink-0 whitespace-nowrap">
                {menge(b.menge)} {b.einheit}
              </span>
              {abo.schreibbar && (buero || b.erstellt_von === mitarbeiter.id) && (
                <Knopf variante="still" groesse="icon" className="-mr-2 shrink-0" aria-label={`${b.bezeichnung} löschen`} onClick={() => setZuLoeschen(b)}>
                  <Trash2 className="h-4 w-4" />
                </Knopf>
              )}
            </li>
          ))}
        </ul>
      )}

      {buero && (
        <div className="border-t border-linie-stark">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-3">
            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-grau-hell">Bestellungen</p>
            {darfBuchen && (
              <div className="flex flex-wrap gap-2">
                <Knopf variante="sekundaer" groesse="klein" onClick={() => setVorschlag(true)}>
                  <PackagePlus className="h-4 w-4" />
                  Bestellvorschlag
                </Knopf>
                <Knopf variante="sekundaer" groesse="klein" onClick={() => setBestellen(true)}>
                  <Plus className="h-4 w-4" />
                  Bestellung
                </Knopf>
              </div>
            )}
          </div>
          {bestellungen.length === 0 ? (
            <p className="px-5 pb-5 pt-2 text-grau">Für diesen Auftrag ist noch nichts bestellt.</p>
          ) : (
            <ul className="mt-2 divide-y divide-linie border-t border-linie">
              {bestellungen.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5">
                  <ZeilenLink to="/bestellungen/$bestellungId" params={{ bestellungId: b.id }} className="min-w-0 flex-1 break-words">
                    <span className="zahl font-normal text-grau">{b.nummer}</span> {b.lieferanten?.name}
                  </ZeilenLink>
                  <BestellStatusBadge status={b.status} />
                  <span className="zahl shrink-0">{euro(bestellwert(b.bestell_positionen))}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {buchen && <MaterialDialog auftragId={auftragId} onZu={() => setBuchen(false)} />}
      {vorschlag && <VorschlagDialog auftragId={auftragId} onZu={() => setVorschlag(false)} />}
      {bestellen && <BestellungDialog offen onOffen={(o) => !o && setBestellen(false)} auftragId={auftragId} />}
      <Bestaetigen
        offen={zuLoeschen !== null}
        onOffen={(o) => !o && setZuLoeschen(null)}
        titel="Materialbuchung löschen?"
        text={
          zuLoeschen?.aus_lager
            ? `${menge(zuLoeschen.menge)} ${zuLoeschen.einheit} „${zuLoeschen.bezeichnung}“ gehen zurück ins Lager.`
            : `„${zuLoeschen?.bezeichnung}“ wird vom Auftrag genommen.`
        }
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          zuLoeschen &&
          loeschen.mutate(zuLoeschen.id, {
            onSuccess: () => {
              toast.success('Buchung gelöscht')
              setZuLoeschen(null)
            },
            onError: (fehler) => toast.error(fehler.message),
          })
        }
      />
    </Karte>
  )
}
