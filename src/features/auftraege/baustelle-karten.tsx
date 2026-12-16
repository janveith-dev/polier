import { useEffect, useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { addYears, parseISO } from 'date-fns'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '#/lib/cn'
import { Angabe, Avatar, Badge, Karte, KartenKopf } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Formular, type FeldDef } from '#/components/formular'
import { Dateien } from '#/features/dateien/dateien'
import { name } from '#/features/mitarbeiter/abfragen'
import { auftragPositionenAbfrage } from '#/features/zeiten/abfragen'
import { usePuffer } from '#/features/zeiten/puffer-speicher'
import { ZEIT_STATUS, istStundenEinheit, zeitStatus } from '#/features/zeiten/freigabe'
import { datum, datumKurz, dauer, initialen, isoDatum, relativ, tageBis, uhrzeit } from '#/lib/format'
import { menge } from '#/lib/geld'
import { wartendeTagebuch } from '#/lib/puffer'
import { istBuero, useKontext } from '#/lib/kontext'
import { TERMIN_ARTEN } from '#/lib/status'
import {
  auftragTermineAbfrage,
  auftragZeitenAbfrage,
  bautagebuchAbfrage,
  maengelAbfrage,
  useAuftragAendern,
  useBautagebuchLoeschen,
  useBautagebuchSpeichern,
  useMangelLoeschen,
  useMangelSpeichern,
  type AuftragDetail,
  type Bautagebucheintrag,
  type Mangel,
} from './abfragen'

const HEUTE = () => isoDatum()

// --- Abnahme und Gewährleistung ---------------------------------------------

const GRUNDLAGEN = {
  bgb: { label: 'BGB', lang: 'BGB § 634a, fünf Jahre', jahre: 5 },
  vob: { label: 'VOB/B', lang: 'VOB/B § 13, vier Jahre', jahre: 4 },
} as const

function gewaehrleistungEnde(abnahme: string, grundlage: keyof typeof GRUNDLAGEN): string {
  return isoDatum(addYears(parseISO(abnahme), GRUNDLAGEN[grundlage].jahre))
}

export function AbnahmeKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { mitarbeiter, abo } = useKontext()
  const darfSchreiben = istBuero(mitarbeiter.rolle) && abo.schreibbar
  const [offen, setOffen] = useState(false)
  const rest = tageBis(auftrag.gewaehrleistung_ende)

  return (
    <Karte>
      <KartenKopf
        titel="Abnahme und Gewährleistung"
        aktion={
          darfSchreiben && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setOffen(true)}>
              {auftrag.abnahme_am ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {auftrag.abnahme_am ? 'Ändern' : 'Abnahme'}
            </Knopf>
          )
        }
      />
      {auftrag.abnahme_am ? (
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 p-5">
          <Angabe label="Abgenommen am">
            <span className="zahl">{datum(auftrag.abnahme_am)}</span>
          </Angabe>
          <Angabe label="Grundlage">{GRUNDLAGEN[auftrag.gewaehrleistung_grundlage].lang}</Angabe>
          <Angabe label="Gewährleistung bis">
            <span className="zahl">{datum(auftrag.gewaehrleistung_ende)}</span>
          </Angabe>
          <Angabe label="Rest">
            {rest !== null &&
              (rest >= 0 ? (
                <Badge variante={rest <= 90 ? 'hinweis' : 'erfolg'}>
                  noch {rest.toLocaleString('de-DE')} {rest === 1 ? 'Tag' : 'Tage'}
                </Badge>
              ) : (
                <Badge>abgelaufen {relativ(auftrag.gewaehrleistung_ende)}</Badge>
              ))}
          </Angabe>
        </div>
      ) : (
        <p className="px-5 py-6 text-grau">Noch nicht abgenommen. Mit der Abnahme beginnt die Gewährleistung.</p>
      )}
      <AbnahmeDialog offen={offen} onOffen={setOffen} auftrag={auftrag} />
    </Karte>
  )
}

function AbnahmeDialog({ offen, onOffen, auftrag }: { offen: boolean; onOffen: (o: boolean) => void; auftrag: AuftragDetail }) {
  const aendern = useAuftragAendern(auftrag.id)
  const [abnahme, setAbnahme] = useState('')
  const [grundlage, setGrundlage] = useState<keyof typeof GRUNDLAGEN>('bgb')
  const [ende, setEnde] = useState('')
  const [vonHand, setVonHand] = useState(false)

  useEffect(() => {
    if (!offen) return
    const a = auftrag.abnahme_am ?? HEUTE()
    setAbnahme(a)
    setGrundlage(auftrag.gewaehrleistung_grundlage)
    const gerechnet = gewaehrleistungEnde(a, auftrag.gewaehrleistung_grundlage)
    setEnde(auftrag.gewaehrleistung_ende ?? gerechnet)
    setVonHand(auftrag.gewaehrleistung_ende !== null && auftrag.gewaehrleistung_ende !== gerechnet)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen])

  // Solange niemand das Ende von Hand gesetzt hat, läuft es mit.
  const gerechnet = abnahme ? gewaehrleistungEnde(abnahme, grundlage) : ''
  const endeWert = vonHand ? ende : gerechnet

  function speichern(e: FormEvent) {
    e.preventDefault()
    aendern.mutate(
      { abnahme_am: abnahme || null, gewaehrleistung_grundlage: grundlage, gewaehrleistung_ende: abnahme ? endeWert || gerechnet : null },
      {
        onSuccess: () => {
          toast.success(abnahme ? 'Abnahme gespeichert' : 'Abnahme entfernt')
          onOffen(false)
        },
        onError: (err) => toast.error(err.message),
      },
    )
  }

  return (
    <Dialog offen={offen} onOffen={onOffen} titel="Abnahme" beschreibung="Mit der Abnahme beginnt die Gewährleistung." breite="schmal">
      <form onSubmit={speichern} className="flex flex-col gap-3.5">
        <Feld label="Abgenommen am" hinweis="Leer lassen, um die Abnahme zu entfernen.">
          {(id) => <Eingabe id={id} type="date" value={abnahme} onChange={(e) => setAbnahme(e.target.value)} />}
        </Feld>
        <Feld label="Grundlage">
          {(id) => (
            <Auswahl id={id} value={grundlage} onChange={(e) => setGrundlage(e.target.value as keyof typeof GRUNDLAGEN)}>
              {(Object.keys(GRUNDLAGEN) as (keyof typeof GRUNDLAGEN)[]).map((g) => (
                <option key={g} value={g}>
                  {GRUNDLAGEN[g].lang}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        <Feld
          label="Gewährleistung bis"
          hinweis={vonHand ? 'Von Hand gesetzt.' : 'Polier rechnet das Ende aus Abnahme und Grundlage. Du kannst es von Hand ändern.'}
        >
          {(id) => (
            <Eingabe
              id={id}
              type="date"
              value={endeWert}
              disabled={!abnahme}
              onChange={(e) => {
                setEnde(e.target.value)
                setVonHand(e.target.value !== '' && e.target.value !== gerechnet)
              }}
            />
          )}
        </Feld>
        {vonHand && abnahme && (
          <button type="button" className="self-start text-sm font-semibold text-signal-hover hover:underline" onClick={() => setVonHand(false)}>
            Wieder berechnen ({datum(gerechnet)})
          </button>
        )}
        <DialogAktionen>
          <Knopf variante="sekundaer" onClick={() => onOffen(false)}>
            Abbrechen
          </Knopf>
          <Knopf type="submit" laedt={aendern.isPending}>
            Speichern
          </Knopf>
        </DialogAktionen>
      </form>
    </Dialog>
  )
}

// --- Termine ------------------------------------------------------------------

export function TermineKarte({ auftragId }: { auftragId: string }) {
  const { data: termine = [] } = useQuery(auftragTermineAbfrage(auftragId))
  const jetzt = new Date().toISOString()
  return (
    <Karte>
      <KartenKopf
        titel="Termine"
        aktion={
          <Link to="/planung" className="text-sm font-semibold text-signal-hover hover:underline">
            Zur Plantafel
          </Link>
        }
      />
      {termine.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch nichts eingeplant. Einsätze legst du auf der Plantafel an.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {termine.map((t) => {
            const leute = t.termin_mitarbeiter.map((tm) => tm.mitarbeiter).filter((m) => m !== null)
            return (
              <li key={t.id} className={cn('px-5 py-3', t.ende < jetzt && 'text-grau')}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-semibold">{t.titel}</span>
                  <span className="text-sm text-grau">{TERMIN_ARTEN[t.art]}</span>
                </div>
                <p className="zahl text-sm">
                  {datumKurz(t.beginn)}
                  {t.ganztaegig ? ' ganztägig' : ` ${uhrzeit(t.beginn)}–${uhrzeit(t.ende)}`}
                  {datumKurz(t.ende) !== datumKurz(t.beginn) && ` bis ${datumKurz(t.ende)}`}
                </p>
                {leute.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {leute.map((m) => (
                      <span key={m.id} className="inline-flex items-center gap-1.5 text-sm">
                        <Avatar kuerzel={initialen(m.vorname, m.nachname)} farbe={m.farbe} className="h-6 w-6 text-[10px]" />
                        {m.vorname}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Karte>
  )
}

// --- Zeiten -------------------------------------------------------------------

export function ZeitenKarte({ auftragId }: { auftragId: string }) {
  const { mitarbeiter } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const { data: zeiten = [] } = useQuery(auftragZeitenAbfrage(auftragId))
  // Die Namen der Positionen kommen aus der Datenbankfunktion: Monteure lesen keine Angebote.
  const { data: positionen = [] } = useQuery(auftragPositionenAbfrage(auftragId))
  const positionName = new Map(positionen.map((p) => [p.id, p.kurztext]))
  // Für das Büro: Positionen, auf die schon gebucht wurde oder die in Stunden geplant sind.
  const jePosition = buero ? positionen.filter((p) => p.stunden_ist > 0 || (istStundenEinheit(p.einheit) && p.leistungsart !== 'material')) : []
  const ohnePosition = zeiten.reduce((s, z) => s + (z.angebot_position_id ? 0 : (z.minuten ?? 0)), 0)
  const [alle, setAlle] = useState(false)

  const jePerson = new Map<string, { name: string; farbe: string; minuten: number }>()
  for (const z of zeiten) {
    const p = jePerson.get(z.mitarbeiter_id) ?? { name: name(z.mitarbeiter), farbe: z.mitarbeiter?.farbe ?? '#2C4A63', minuten: 0 }
    p.minuten += z.minuten ?? 0
    jePerson.set(z.mitarbeiter_id, p)
  }
  const summe = [...jePerson.values()].reduce((s, p) => s + p.minuten, 0)
  const sichtbar = alle ? zeiten : zeiten.slice(0, 6)

  return (
    <Karte>
      <KartenKopf
        titel={buero ? 'Zeiten' : 'Meine Zeiten'}
        aktion={
          <Link to="/zeiterfassung" className="text-sm font-semibold text-signal-hover hover:underline">
            Zeit erfassen
          </Link>
        }
      />
      {zeiten.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch keine Zeiten auf diesem Auftrag.</p>
      ) : (
        <>
          <div className="border-b border-linie px-5 py-4">
            <div className="eyebrow">Gesamt</div>
            <div className="zahl text-[22px] font-medium leading-tight">{dauer(summe)}</div>
            {jePerson.size > 1 && (
              <ul className="mt-2 flex flex-col gap-1">
                {[...jePerson.entries()].map(([id, p]) => (
                  <li key={id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.farbe }} aria-hidden />
                      {p.name}
                    </span>
                    <span className="zahl">{dauer(p.minuten)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ul className="divide-y divide-linie">
            {sichtbar.map((z) => {
              const position = z.angebot_position_id ? positionName.get(z.angebot_position_id) : undefined
              const status = zeitStatus(z.status)
              return (
                <li key={z.id} className="flex items-start justify-between gap-3 px-5 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="zahl">
                      {datumKurz(z.beginn)} {uhrzeit(z.beginn)}–{z.ende ? uhrzeit(z.ende) : ''}
                    </p>
                    <p className="truncate text-grau">{[buero ? name(z.mitarbeiter) : null, z.taetigkeit].filter(Boolean).join(' · ') || '–'}</p>
                    {position && (
                      <p className="truncate text-grau" title={position}>
                        Position: {position}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {z.ende ? <span className="zahl whitespace-nowrap">{dauer(z.minuten)}</span> : <Badge variante="signal">läuft</Badge>}
                    {z.ende && status !== 'offen' && <Badge variante={ZEIT_STATUS[status].variante}>{ZEIT_STATUS[status].label}</Badge>}
                  </div>
                </li>
              )
            })}
          </ul>
          {zeiten.length > 6 && (
            <button className="w-full border-t border-linie px-5 py-2.5 text-sm font-semibold text-grau hover:text-graphit" onClick={() => setAlle(!alle)}>
              {alle ? 'Weniger zeigen' : `Alle ${zeiten.length} Einträge zeigen`}
            </button>
          )}
          {jePosition.length > 0 && (
            <div className="border-t border-linie px-5 py-4" data-testid="stunden-je-position">
              <div className="eyebrow">Stunden je Position</div>
              <ul className="mt-2 flex flex-col gap-2 text-sm">
                {jePosition.map((p) => {
                  const geplant = istStundenEinheit(p.einheit) ? p.menge : null
                  const drueber = geplant !== null && p.stunden_ist > geplant
                  return (
                    <li key={p.id}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 break-words">{p.kurztext}</span>
                        <span className={cn('zahl shrink-0 whitespace-nowrap', drueber && 'font-semibold text-fehler')}>
                          {menge(p.stunden_ist)}
                          {geplant !== null && ` von ${menge(geplant)}`} Std
                        </span>
                      </div>
                      {geplant !== null && geplant > 0 && (
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-linie" aria-hidden>
                          <div className={cn('h-full rounded-full', drueber ? 'bg-fehler' : 'bg-stahl')} style={{ width: `${Math.min(100, (p.stunden_ist / geplant) * 100)}%` }} />
                        </div>
                      )}
                    </li>
                  )
                })}
                {ohnePosition > 0 && (
                  <li className="flex items-baseline justify-between gap-3 text-grau">
                    <span>Ohne Position</span>
                    <span className="zahl shrink-0 whitespace-nowrap">{menge(ohnePosition / 60)} Std</span>
                  </li>
                )}
              </ul>
            </div>
          )}
        </>
      )}
    </Karte>
  )
}

// --- Bautagebuch --------------------------------------------------------------

const WETTER = ['Sonnig', 'Bewölkt', 'Regen', 'Wind', 'Frost', 'Schnee'] as const

type TagebuchWerte = { datum: string; wetter: string | null; text: string }

const TAGEBUCH_FELDER: FeldDef<TagebuchWerte>[] = [
  { name: 'datum', label: 'Datum', art: 'datum', pflicht: true },
  { name: 'wetter', label: 'Wetter', art: 'auswahl', optionen: WETTER.map((w) => ({ wert: w, label: w })) },
  { name: 'text', label: 'Was war los?', art: 'mehrzeilig', pflicht: true, zeilen: 5 },
]

export function BautagebuchKarte({ auftragId }: { auftragId: string }) {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const { data: eintraege = [] } = useQuery(bautagebuchAbfrage(auftragId))
  const speichern = useBautagebuchSpeichern(auftragId)
  const loeschen = useBautagebuchLoeschen()
  // Ohne Netz geschrieben: liegt noch auf diesem Gerät und steht deshalb schon in der Liste.
  const wartend = wartendeTagebuch(usePuffer(mitarbeiter.id), auftragId)
  const [tag, setTag] = useState(HEUTE)
  const [wetter, setWetter] = useState('')
  const [text, setText] = useState('')
  const [bearbeiten, setBearbeiten] = useState<Bautagebucheintrag | null>(null)
  const [weg, setWeg] = useState<Bautagebucheintrag | null>(null)

  const darfAendern = (e: Bautagebucheintrag) => abo.schreibbar && (buero || e.erstellt_von === mitarbeiter.id)

  function eintragen(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || !tag) return
    speichern.mutate(
      { werte: { datum: tag, wetter: wetter || null, text: text.trim() } },
      {
        onSuccess: (wie) => {
          setText('')
          if (wie === 'ok') toast.success('Eintrag gespeichert')
          else toast.success('Eintrag gemerkt. Kein Netz: Polier trägt ihn nach.', { duration: 6000 })
        },
        onError: (err) => toast.error(err.message),
      },
    )
  }

  return (
    <Karte>
      <KartenKopf titel="Bautagebuch" />
      {abo.schreibbar && (
        <form onSubmit={eintragen} className="flex flex-col gap-2 border-b border-linie p-4">
          <div className="flex flex-wrap gap-2">
            <Eingabe type="date" value={tag} max={HEUTE()} onChange={(e) => setTag(e.target.value)} className="w-auto" aria-label="Datum" />
            <Auswahl value={wetter} onChange={(e) => setWetter(e.target.value)} className="w-auto" aria-label="Wetter">
              <option value="">Wetter</option>
              {WETTER.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </Auswahl>
          </div>
          <Textfeld
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="Was wurde gemacht? Was ist aufgefallen? Wer war da?"
            aria-label="Eintrag ins Bautagebuch"
          />
          <Knopf type="submit" variante="sekundaer" className="self-end" laedt={speichern.isPending && !bearbeiten} disabled={!text.trim()}>
            Eintragen
          </Knopf>
        </form>
      )}
      {eintraege.length === 0 && wartend.length === 0 ? (
        <p className="px-5 py-6 text-grau">Noch kein Eintrag. Kurz notieren, was heute auf der Baustelle war: Das hält im Streitfall.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {wartend.map((w) => (
            <li key={w.id} className="bg-hinweis-tint/40 px-5 py-3.5">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                <span className="zahl font-medium text-graphit">{datumKurz(w.werte.datum)}</span>
                {w.werte.wetter && <span>· {w.werte.wetter}</span>}
                <Badge variante="hinweis">wartet auf Netz</Badge>
              </p>
              <p className="mt-0.5 whitespace-pre-wrap break-words">{w.werte.text}</p>
            </li>
          ))}
          {eintraege.map((e) => (
            <li key={e.id} className="flex gap-3 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-grau">
                  <span className="zahl font-medium text-graphit">{datumKurz(e.datum)}</span>
                  {e.wetter && ` · ${e.wetter}`}
                  {e.mitarbeiter && ` · ${name(e.mitarbeiter)}`}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words">{e.text}</p>
                <Dateien bezug="bautagebuch" bezugId={e.id} kompakt className="mt-2" />
              </div>
              {darfAendern(e) && (
                <div className="flex shrink-0 gap-1">
                  <Knopf variante="still" groesse="klein" onClick={() => setBearbeiten(e)} aria-label="Eintrag bearbeiten">
                    <Pencil className="h-4 w-4" />
                  </Knopf>
                  <Knopf variante="still" groesse="klein" onClick={() => setWeg(e)} aria-label="Eintrag löschen">
                    <Trash2 className="h-4 w-4" />
                  </Knopf>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog offen={bearbeiten !== null} onOffen={(o) => !o && setBearbeiten(null)} titel="Eintrag bearbeiten">
        {bearbeiten && (
          <Formular
            key={bearbeiten.id}
            felder={TAGEBUCH_FELDER}
            start={{ datum: bearbeiten.datum, wetter: bearbeiten.wetter, text: bearbeiten.text }}
            absenden="Speichern"
            onAbbrechen={() => setBearbeiten(null)}
            onAbsenden={async (werte) => {
              await speichern.mutateAsync({ id: bearbeiten.id, werte })
              toast.success('Eintrag gespeichert')
              setBearbeiten(null)
            }}
          />
        )}
      </Dialog>
      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Eintrag löschen?"
        text={`Der Eintrag vom ${datum(weg?.datum)} wird gelöscht. Das lässt sich nicht zurücknehmen.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Eintrag gelöscht')
              setWeg(null)
            },
            onError: (err) => toast.error(err.message),
          })
        }
      />
    </Karte>
  )
}

// --- Mängel -------------------------------------------------------------------

type MangelWerte = { titel: string; beschreibung: string | null; frist: string | null }

const MANGEL_FELDER: FeldDef<MangelWerte>[] = [
  { name: 'titel', label: 'Mangel', pflicht: true, platzhalter: 'z. B. Farbnase an der Türzarge', spalten: 2 },
  { name: 'beschreibung', label: 'Beschreibung', art: 'mehrzeilig', platzhalter: 'Wo genau? Was ist zu tun?' },
  { name: 'frist', label: 'Zu beheben bis', art: 'datum' },
]

export function MaengelKarte({ auftragId }: { auftragId: string }) {
  const { mitarbeiter, abo } = useKontext()
  const buero = istBuero(mitarbeiter.rolle)
  const { data: maengel = [] } = useQuery(maengelAbfrage(auftragId))
  const speichern = useMangelSpeichern(auftragId)
  const loeschen = useMangelLoeschen()
  const [dialog, setDialog] = useState<{ offen: boolean; mangel?: Mangel }>({ offen: false })
  const [weg, setWeg] = useState<Mangel | null>(null)
  const heute = HEUTE()
  const offen = maengel.filter((m) => !m.behoben_am).length

  const abhaken = (m: Mangel) =>
    speichern.mutate(
      { id: m.id, werte: { behoben_am: m.behoben_am ? null : heute } },
      { onSuccess: () => toast.success(m.behoben_am ? 'Mangel wieder offen' : 'Mangel behoben'), onError: (err) => toast.error(err.message) },
    )

  return (
    <Karte>
      <KartenKopf
        titel={offen > 0 ? `Mängel · ${offen} offen` : 'Mängel'}
        aktion={
          abo.schreibbar && (
            <Knopf variante="sekundaer" groesse="klein" onClick={() => setDialog({ offen: true })}>
              <Plus className="h-4 w-4" />
              Mangel
            </Knopf>
          )
        }
      />
      {maengel.length === 0 ? (
        <p className="px-5 py-6 text-grau">Kein Mangel erfasst.</p>
      ) : (
        <ul className="divide-y divide-linie">
          {maengel.map((m) => {
            const ueberfaellig = !m.behoben_am && m.frist !== null && m.frist < heute
            return (
              <li key={m.id} className={cn('flex gap-3 px-5 py-3', ueberfaellig && 'bg-fehler-tint/50')}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={Boolean(m.behoben_am)}
                  aria-label={`${m.titel} ${m.behoben_am ? 'wieder öffnen' : 'als behoben markieren'}`}
                  disabled={!abo.schreibbar || speichern.isPending}
                  onClick={() => abhaken(m)}
                  className={cn(
                    'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors',
                    m.behoben_am ? 'border-erfolg bg-erfolg text-white' : 'border-linie-stark bg-white hover:border-erfolg',
                  )}
                >
                  {m.behoben_am && <Check className="h-4 w-4" strokeWidth={2.5} />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={cn('font-semibold break-words', m.behoben_am && 'font-normal text-grau line-through')}>{m.titel}</p>
                  {m.beschreibung && <p className={cn('whitespace-pre-wrap break-words text-sm', m.behoben_am && 'text-grau')}>{m.beschreibung}</p>}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-grau">
                    {m.behoben_am ? (
                      <span>Behoben am {datum(m.behoben_am)}</span>
                    ) : m.frist ? (
                      <>
                        <span>Frist {datum(m.frist)}</span>
                        {ueberfaellig ? <Badge variante="fehler">überfällig {relativ(m.frist)}</Badge> : <span>({relativ(m.frist)})</span>}
                      </>
                    ) : (
                      <span>Ohne Frist</span>
                    )}
                  </p>
                  <Dateien bezug="mangel" bezugId={m.id} kompakt className="mt-2" />
                </div>
                {abo.schreibbar && (buero || m.erstellt_von === mitarbeiter.id) && (
                  <div className="flex shrink-0 gap-1">
                    <Knopf variante="still" groesse="klein" onClick={() => setDialog({ offen: true, mangel: m })} aria-label={`${m.titel} bearbeiten`}>
                      <Pencil className="h-4 w-4" />
                    </Knopf>
                    <Knopf variante="still" groesse="klein" onClick={() => setWeg(m)} aria-label={`${m.titel} löschen`}>
                      <Trash2 className="h-4 w-4" />
                    </Knopf>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Dialog offen={dialog.offen} onOffen={(o) => setDialog((alt) => ({ ...alt, offen: o }))} titel={dialog.mangel ? 'Mangel bearbeiten' : 'Mangel erfassen'}>
        <Formular
          key={dialog.mangel?.id ?? 'neu'}
          felder={MANGEL_FELDER}
          start={{ titel: dialog.mangel?.titel ?? '', beschreibung: dialog.mangel?.beschreibung ?? null, frist: dialog.mangel?.frist ?? null }}
          absenden="Speichern"
          onAbbrechen={() => setDialog((alt) => ({ ...alt, offen: false }))}
          onAbsenden={async (werte) => {
            await speichern.mutateAsync({ id: dialog.mangel?.id, werte })
            toast.success(dialog.mangel ? 'Mangel gespeichert' : 'Mangel erfasst')
            setDialog((alt) => ({ ...alt, offen: false }))
          }}
        />
      </Dialog>
      <Bestaetigen
        offen={weg !== null}
        onOffen={(o) => !o && setWeg(null)}
        titel="Mangel löschen?"
        text={`„${weg?.titel}“ wird gelöscht. Ist der Mangel erledigt, hak ihn lieber ab: Dann bleibt der Nachweis.`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          weg &&
          loeschen.mutate(weg.id, {
            onSuccess: () => {
              toast.success('Mangel gelöscht')
              setWeg(null)
            },
            onError: (err) => toast.error(err.message),
          })
        }
      />
    </Karte>
  )
}
