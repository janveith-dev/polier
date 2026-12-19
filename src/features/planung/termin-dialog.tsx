import { useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { endOfDay, format, parseISO, startOfDay } from 'date-fns'
import { ExternalLink, MapPin, Phone, Trash2, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { Angabe, Avatar, Meldung } from '#/components/ui/bausteine'
import { Bestaetigen, Dialog, DialogAktionen } from '#/components/ui/dialog'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { auftraegeAuswahlAbfrage } from '#/features/auftraege/auswahl'
import { buchungZuTerminAbfrage, useTerminMails } from '#/features/buchung/abfragen'
import { absageHinweis } from '#/features/buchung/absage'
import { fahrzeugeAbfrage } from '#/features/fahrzeuge/abfragen'
import { name, type Mitarbeiter } from '#/features/mitarbeiter/abfragen'
import { cn } from '#/lib/cn'
import { anschrift, datum, datumZeit, initialen, isoDatum, lokalDatumZeit } from '#/lib/format'
import { TERMIN_ARTEN, istAbwesenheit } from '#/lib/status'
import type { Enums } from '#/lib/supabase'
import { istFrei } from './abwesenheit'
import {
  einsatzort,
  erinnerungsQuellenAbfrage,
  fahrzeugBelegungAbfrage,
  kartenLink,
  kundeVon,
  terminErinnerungenAbfrage,
  useTerminLoeschen,
  useTerminSpeichern,
  type PlanTermin,
} from './abfragen'
import { ERINNERUNGEN, adresseTaugt, erinnerungLabel, erinnerungsAdresse, erinnerungsPlan } from './erinnerung'

export interface TerminVorgabe {
  tag: Date
  mitarbeiterId?: string
  /** Vorbelegte Art, z. B. Urlaub. Ohne Angabe ein Einsatz. */
  art?: Enums['termin_art']
}

interface Werte {
  art: Enums['termin_art']
  auftrag_id: string
  titel: string
  ganztaegig: boolean
  beginn: string
  ende: string
  beginnTag: string
  endeTag: string
  mitarbeiterIds: string[]
  fahrzeug_id: string
  ort: string
  notiz: string
  /** Stunden vor dem Termin, zu denen der Kunde eine Erinnerung bekommt. Leer: keine. */
  erinnerung: string
}

function startwerte(termin: PlanTermin | undefined, vorgabe: TerminVorgabe | undefined): Werte {
  if (termin) {
    return {
      art: termin.art,
      auftrag_id: termin.auftrag_id ?? '',
      titel: termin.titel,
      ganztaegig: termin.ganztaegig,
      beginn: lokalDatumZeit(termin.beginn),
      ende: lokalDatumZeit(termin.ende),
      beginnTag: isoDatum(parseISO(termin.beginn)),
      endeTag: isoDatum(parseISO(termin.ende)),
      mitarbeiterIds: termin.termin_mitarbeiter.map((z) => z.mitarbeiter_id),
      fahrzeug_id: termin.fahrzeug_id ?? '',
      ort: termin.ort ?? '',
      notiz: termin.notiz ?? '',
      erinnerung: termin.erinnerung_stunden ? String(termin.erinnerung_stunden) : '',
    }
  }
  const tag = isoDatum(vorgabe?.tag ?? new Date())
  const art = vorgabe?.art ?? 'einsatz'
  return {
    art,
    auftrag_id: '',
    // Urlaub und Krankheit gehen über ganze Tage und heißen, wie sie heißen.
    titel: istFrei(art) ? TERMIN_ARTEN[art] : '',
    ganztaegig: istFrei(art),
    beginn: `${tag}T07:00`,
    ende: `${tag}T16:00`,
    beginnTag: tag,
    endeTag: tag,
    mitarbeiterIds: vorgabe?.mitarbeiterId ? [vorgabe.mitarbeiterId] : [],
    fahrzeug_id: '',
    ort: '',
    notiz: '',
    erinnerung: '',
  }
}

interface TerminDialogProps {
  offen: boolean
  onOffen: (offen: boolean) => void
  termin?: PlanTermin
  vorgabe?: TerminVorgabe
  mitarbeiter: Mitarbeiter[]
}

/** Termin anlegen oder bearbeiten (Büro). */
export function TerminDialog({ offen, onOffen, termin, vorgabe, mitarbeiter }: TerminDialogProps) {
  return (
    <Dialog offen={offen} onOffen={onOffen} titel={termin ? 'Termin bearbeiten' : vorgabe?.art && istFrei(vorgabe.art) ? 'Urlaub oder Krankheit eintragen' : 'Neuer Termin'}>
      {offen && <TerminFormular key={termin?.id ?? 'neu'} termin={termin} vorgabe={vorgabe} mitarbeiter={mitarbeiter} onFertig={() => onOffen(false)} />}
    </Dialog>
  )
}

function TerminFormular({ termin, vorgabe, mitarbeiter, onFertig }: { termin?: PlanTermin; vorgabe?: TerminVorgabe; mitarbeiter: Mitarbeiter[]; onFertig: () => void }) {
  const { data: auftraege = [] } = useQuery(auftraegeAuswahlAbfrage)
  const { data: fahrzeuge = [] } = useQuery(fahrzeugeAbfrage)
  const speichern = useTerminSpeichern()
  const loeschen = useTerminLoeschen()
  // Hängt eine Online-Buchung am Termin, sagt das Löschen sie ab.
  const { data: buchung = null } = useQuery({ ...buchungZuTerminAbfrage(termin?.id ?? ''), enabled: Boolean(termin) })
  const terminMails = useTerminMails()
  const [werte, setWerte] = useState<Werte>(() => startwerte(termin, vorgabe))
  const [fehler, setFehler] = useState<string | null>(null)
  const [rueckfrage, setRueckfrage] = useState(false)
  // Titel und Ort folgen dem gewählten Auftrag, solange niemand sie von Hand geändert hat.
  const [titelVonHand, setTitelVonHand] = useState(Boolean(termin))
  const [ortVonHand, setOrtVonHand] = useState(Boolean(termin?.ort))
  const [ganztaegigVonHand, setGanztaegigVonHand] = useState(Boolean(termin))

  /** Urlaub oder Krankheit: ganze Tage, kein Auftrag, kein Fahrzeug, kein Ort. */
  const frei = istFrei(werte.art)
  const abwesend = istAbwesenheit(werte.art)

  const setze = <K extends keyof Werte>(feld: K, wert: Werte[K]) => setWerte((alt) => ({ ...alt, [feld]: wert }))

  // Zeitraum wie beim Speichern, für die Frage, ob das Fahrzeug schon vergeben ist.
  const von = werte.ganztaegig ? startOfDay(parseISO(werte.beginnTag)) : new Date(werte.beginn)
  const bis = werte.ganztaegig ? endOfDay(parseISO(werte.endeTag || werte.beginnTag)) : new Date(werte.ende)
  const zeitGueltig = !Number.isNaN(von.getTime()) && !Number.isNaN(bis.getTime()) && bis >= von
  const { data: belegt = [] } = useQuery({
    ...fahrzeugBelegungAbfrage(werte.fahrzeug_id, zeitGueltig ? von.toISOString() : '', zeitGueltig ? bis.toISOString() : '', termin?.id),
    enabled: werte.fahrzeug_id !== '' && zeitGueltig,
  })
  // Was in Wartung oder ausgemustert ist, lässt sich nicht neu einplanen.
  const fahrzeugWahl = fahrzeuge.filter((f) => f.status === 'verfuegbar' || f.id === werte.fahrzeug_id)

  // Wer zugeteilt ist, bleibt wählbar, auch wenn er inzwischen inaktiv ist.
  const waehlbar = mitarbeiter.filter((m) => m.aktiv || werte.mitarbeiterIds.includes(m.id))

  // Der Kunde kommt vom Auftrag. Fällt der Auftrag weg, fällt auch der daraus
  // abgeleitete Kunde weg; ein Kundenbezug ohne Auftrag bleibt stehen.
  // Urlaub und Krankheit hängen an keinem Auftrag, keinem Kunden und keinem Fahrzeug.
  const auftrag = frei ? undefined : auftraege.find((a) => a.id === werte.auftrag_id)
  let kundeId = termin?.kunde_id ?? null
  if (auftrag) kundeId = auftrag.kunde_id
  else if (!werte.auftrag_id && termin?.auftrag_id) kundeId = null
  if (frei) kundeId = null

  // Erinnerung an den Kunden: nicht bei Abwesenheiten, und bei online gebuchten
  // Terminen regelt sie die Buchungsseite.
  const erinnerbar = !abwesend && !buchung
  const anfrageId = termin?.anfrage_id ?? null
  const { data: quellen } = useQuery({ ...erinnerungsQuellenAbfrage(kundeId, anfrageId), enabled: erinnerbar && (kundeId !== null || anfrageId !== null) })
  const { data: erinnerungen = [] } = useQuery({ ...terminErinnerungenAbfrage(termin?.id ?? ''), enabled: Boolean(termin) && erinnerbar })
  const empfaenger = kundeId === null && anfrageId === null ? null : quellen ? erinnerungsAdresse(quellen) : undefined
  // Für die Erinnerung zählt nur der Beginn. Verschickt ist sie, wenn es zu genau dieser Zeit schon eine gab.
  const beginnGueltig = !Number.isNaN(von.getTime())
  const verschickt = beginnGueltig ? erinnerungen.find((m) => m.status === 'gesendet' && new Date(m.termin_beginn ?? '').getTime() === von.getTime()) : undefined

  function auftragGewaehlt(id: string) {
    const auftrag = auftraege.find((a) => a.id === id)
    setWerte((alt) => ({
      ...alt,
      auftrag_id: id,
      titel: auftrag && !titelVonHand ? auftrag.titel : alt.titel,
      ort: auftrag?.kunden && !ortVonHand ? anschrift(auftrag.kunden) : alt.ort,
    }))
  }

  function artGewaehlt(art: Enums['termin_art']) {
    setWerte((alt) => {
      const neu = { ...alt, art }
      // Der Titel folgt der Art, solange er vorbelegt oder leer ist.
      const vorbelegt = alt.titel.trim() === '' || (istFrei(alt.art) && alt.titel === TERMIN_ARTEN[alt.art])
      if (istFrei(art)) {
        if (!titelVonHand || vorbelegt) neu.titel = TERMIN_ARTEN[art]
        if (!ganztaegigVonHand) neu.ganztaegig = true
        neu.auftrag_id = ''
        neu.fahrzeug_id = ''
        neu.ort = ''
      } else if (istFrei(alt.art)) {
        if (vorbelegt) neu.titel = ''
        if (!ganztaegigVonHand) neu.ganztaegig = false
      }
      return neu
    })
    // Der Ort ist mit dem Wechsel geleert: Danach folgt er wieder dem gewählten Auftrag.
    if (istFrei(art)) setOrtVonHand(false)
  }

  function umschalten(id: string) {
    setWerte((alt) => ({
      ...alt,
      mitarbeiterIds: alt.mitarbeiterIds.includes(id) ? alt.mitarbeiterIds.filter((m) => m !== id) : [...alt.mitarbeiterIds, id],
    }))
  }

  /** Was mit der Erinnerung geschieht, in ein bis zwei Sätzen unter dem Feld. */
  function erinnerungsHinweis(): string | undefined {
    if (terminMails.laedt) return undefined
    if (!terminMails.moeglich) return 'Polier verschickt hier noch nicht von selbst. Bis dahin geht keine Erinnerung hinaus.'
    if (terminMails.adresseFehlt) return 'Es fehlt die E-Mail-Adresse deines Betriebs (Einstellungen, Betrieb). Ohne sie verschickt Polier nichts, weil Antworten sonst ins Leere gingen.'
    const stunden = Number(werte.erinnerung)
    if (!stunden) return 'Polier schreibt dem Kunden vor dem Termin von selbst. In der Mail stehen Tag und Uhrzeit, nicht aber Titel, Ort und Notiz.'
    if (empfaenger === undefined) return undefined
    if (empfaenger === null) {
      return kundeId === null && anfrageId === null
        ? 'Der Termin hat keinen Kunden. Wähl einen Auftrag, sonst geht keine Erinnerung hinaus.'
        : 'Beim Kunden ist keine E-Mail-Adresse hinterlegt. Ohne sie geht keine Erinnerung hinaus.'
    }
    if (!adresseTaugt(empfaenger)) return `„${empfaenger}“ ist keine gültige E-Mail-Adresse. So geht keine Erinnerung hinaus.`
    if (!beginnGueltig) return undefined
    if (verschickt) return `Verschickt am ${datumZeit(verschickt.gesendet_am)} an ${verschickt.an}.`
    const plan = erinnerungsPlan(von, werte.ganztaegig, stunden)
    if (plan.art === 'zu_spaet') return 'Dafür ist es zu spät: Später als eine Stunde vor dem Termin verschickt Polier keine Erinnerung mehr.'
    const wann = plan.art === 'gleich' ? 'in den nächsten Minuten' : `am ${datumZeit(plan.zeit)}`
    return `Geht ${wann} an ${empfaenger}. In der Mail stehen Tag und Uhrzeit, nicht aber Titel, Ort und Notiz.`
  }

  async function senden(e: FormEvent) {
    e.preventDefault()
    setFehler(null)
    if (!werte.titel.trim()) {
      setFehler('Der Termin braucht einen Titel.')
      return
    }
    const beginn = werte.ganztaegig ? startOfDay(parseISO(werte.beginnTag)) : new Date(werte.beginn)
    const ende = werte.ganztaegig ? endOfDay(parseISO(werte.endeTag || werte.beginnTag)) : new Date(werte.ende)
    if (Number.isNaN(beginn.getTime()) || Number.isNaN(ende.getTime())) {
      setFehler('Beginn und Ende fehlen.')
      return
    }
    if (ende < beginn) {
      setFehler('Das Ende liegt vor dem Beginn.')
      return
    }
    // An einem online gebuchten Termin bleibt stehen, was dort steht: Das Feld ist dann nicht zu sehen.
    const erinnerung = abwesend ? null : buchung ? (termin?.erinnerung_stunden ?? null) : Number(werte.erinnerung) || null
    try {
      await speichern.mutateAsync({
        id: termin?.id,
        werte: {
          art: werte.art,
          titel: werte.titel.trim(),
          auftrag_id: frei ? null : werte.auftrag_id || null,
          kunde_id: kundeId,
          beginn: beginn.toISOString(),
          ende: ende.toISOString(),
          ganztaegig: werte.ganztaegig,
          fahrzeug_id: frei ? null : werte.fahrzeug_id || null,
          ort: frei ? null : werte.ort.trim() || null,
          notiz: werte.notiz.trim() || null,
          erinnerung_stunden: erinnerung,
        },
        mitarbeiterIds: werte.mitarbeiterIds,
      })
      toast.success(termin ? 'Termin gespeichert' : 'Termin angelegt')
      onFertig()
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    }
  }

  return (
    <form onSubmit={senden} noValidate>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <Feld label="Art" className={frei ? 'sm:col-span-2' : undefined} hinweis={frei ? 'Ganze Tage, ohne Auftrag und Fahrzeug. Zählt nicht zur Auslastung.' : undefined}>
          {(id) => (
            <Auswahl id={id} value={werte.art} onChange={(e) => artGewaehlt(e.target.value as Enums['termin_art'])}>
              {Object.entries(TERMIN_ARTEN).map(([wert, label]) => (
                <option key={wert} value={wert}>
                  {label}
                </option>
              ))}
            </Auswahl>
          )}
        </Feld>
        {!frei && (
          <Feld label="Auftrag">
            {(id) => (
              <Auswahl id={id} value={werte.auftrag_id} onChange={(e) => auftragGewaehlt(e.target.value)}>
                <option value="">Ohne Auftrag</option>
                {/* Ein inzwischen abgerechneter Auftrag steht nicht mehr in der Auswahl, bleibt am Termin aber erhalten. */}
                {termin?.auftraege && !auftraege.some((a) => a.id === termin.auftraege?.id) && (
                  <option value={termin.auftraege.id}>
                    {termin.auftraege.nummer} · {termin.auftraege.titel}
                  </option>
                )}
                {auftraege.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nummer} · {a.titel}
                    {a.kunden ? ` · ${a.kunden.anzeigename}` : ''}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        )}
        <Feld label="Titel" pflicht className="sm:col-span-2">
          {(id) => (
            <Eingabe
              id={id}
              value={werte.titel}
              placeholder={abwesend ? 'z. B. Urlaub, Berufsschule' : 'z. B. Wohnzimmer streichen'}
              onChange={(e) => {
                setTitelVonHand(true)
                setze('titel', e.target.value)
              }}
            />
          )}
        </Feld>

        <label className="flex items-center gap-2.5 py-1 sm:col-span-2">
          <input
            type="checkbox"
            className="h-4 w-4 accent-signal"
            checked={werte.ganztaegig}
            onChange={(e) => {
              setGanztaegigVonHand(true)
              setze('ganztaegig', e.target.checked)
            }}
          />
          <span className="font-semibold">Ganztägig</span>
        </label>
        {werte.ganztaegig ? (
          <>
            <Feld label="Von">
              {(id) => (
                <Eingabe
                  id={id}
                  type="date"
                  value={werte.beginnTag}
                  onChange={(e) => setWerte((alt) => ({ ...alt, beginnTag: e.target.value, endeTag: alt.endeTag < e.target.value ? e.target.value : alt.endeTag }))}
                />
              )}
            </Feld>
            <Feld label="Bis">{(id) => <Eingabe id={id} type="date" min={werte.beginnTag} value={werte.endeTag} onChange={(e) => setze('endeTag', e.target.value)} />}</Feld>
          </>
        ) : (
          <>
            <Feld label="Beginn">
              {(id) => (
                <Eingabe
                  id={id}
                  type="datetime-local"
                  value={werte.beginn}
                  onChange={(e) => {
                    const neu = e.target.value
                    // Das Ende wandert mit, wenn der Beginn auf einen anderen Tag springt.
                    setWerte((alt) => ({
                      ...alt,
                      beginn: neu,
                      beginnTag: neu.slice(0, 10) || alt.beginnTag,
                      ende: neu && alt.ende.slice(0, 10) < neu.slice(0, 10) ? `${neu.slice(0, 10)}T${alt.ende.slice(11) || '16:00'}` : alt.ende,
                      endeTag: neu && alt.endeTag < neu.slice(0, 10) ? neu.slice(0, 10) : alt.endeTag,
                    }))
                  }}
                />
              )}
            </Feld>
            <Feld label="Ende">
              {(id) => (
                <Eingabe
                  id={id}
                  type="datetime-local"
                  value={werte.ende}
                  onChange={(e) => setWerte((alt) => ({ ...alt, ende: e.target.value, endeTag: e.target.value.slice(0, 10) || alt.endeTag }))}
                />
              )}
            </Feld>
          </>
        )}

        <fieldset className="sm:col-span-2">
          <legend className="mb-1 text-sm font-semibold">{abwesend ? 'Wer fehlt?' : 'Wer ist dabei?'}</legend>
          {waehlbar.length === 0 ? (
            <p className="text-sm text-grau">Noch keine Mitarbeiter angelegt.</p>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {waehlbar.map((m) => {
                const gewaehlt = werte.mitarbeiterIds.includes(m.id)
                return (
                  <label
                    key={m.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-knopf border px-2.5 py-1.5 transition-colors',
                      gewaehlt ? 'border-signal bg-signal-tint' : 'border-linie hover:bg-beton',
                    )}
                  >
                    <input type="checkbox" className="h-4 w-4 accent-signal" checked={gewaehlt} onChange={() => umschalten(m.id)} />
                    <Avatar kuerzel={initialen(m.vorname, m.nachname)} farbe={m.farbe} className="h-6 w-6 text-[10px]" />
                    <span className="truncate">{name(m)}</span>
                  </label>
                )
              })}
            </div>
          )}
        </fieldset>

        {!frei && fahrzeugWahl.length > 0 && (
          <Feld label="Fahrzeug oder Gerät" className="sm:col-span-2">
            {(id) => (
              <Auswahl id={id} value={werte.fahrzeug_id} onChange={(e) => setze('fahrzeug_id', e.target.value)}>
                <option value="">Keins</option>
                {fahrzeugWahl.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                    {f.kennzeichen ? ` · ${f.kennzeichen}` : ''}
                    {f.status !== 'verfuegbar' ? ' (nicht verfügbar)' : ''}
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        )}
        {!frei && werte.fahrzeug_id !== '' && belegt.length > 0 && (
          <Meldung className="sm:col-span-2">
            Schon eingeplant in dieser Zeit: {belegt.map((b) => `„${b.titel}“ (${datumZeit(b.beginn)})`).join(', ')}. Speichern geht trotzdem.
          </Meldung>
        )}

        {!frei && (
          <Feld label="Ort" className="sm:col-span-2" hinweis="Leer lassen, wenn es die Anschrift des Kunden ist.">
            {(id) => (
              <Eingabe
                id={id}
                value={werte.ort}
                onChange={(e) => {
                  setOrtVonHand(true)
                  setze('ort', e.target.value)
                }}
              />
            )}
          </Feld>
        )}
        <Feld label="Notiz" className="sm:col-span-2">
          {(id) => (
            <Textfeld id={id} rows={2} value={werte.notiz} placeholder={abwesend ? 'z. B. Vertretung, wieder da ab …' : 'Schlüssel, Material, Zugang …'} onChange={(e) => setze('notiz', e.target.value)} />
          )}
        </Feld>

        {erinnerbar && (
          <Feld label="Erinnerung an den Kunden" className="sm:col-span-2" hinweis={erinnerungsHinweis()}>
            {(id) => (
              <Auswahl id={id} value={werte.erinnerung} disabled={werte.erinnerung === '' && !terminMails.laedt && (!terminMails.moeglich || terminMails.adresseFehlt)} onChange={(e) => setze('erinnerung', e.target.value)}>
                <option value="">Keine</option>
                {ERINNERUNGEN.map((e) => (
                  <option key={e.stunden} value={e.stunden}>
                    {e.label} per E-Mail
                  </option>
                ))}
              </Auswahl>
            )}
          </Feld>
        )}
        {!abwesend && buchung && (
          <p className="text-sm text-grau sm:col-span-2">Der Termin wurde online gebucht. Ob der Kunde vorher eine Erinnerung bekommt, stellst du bei den Online-Terminen ein.</p>
        )}
      </div>

      {fehler && (
        <Meldung variante="fehler" className="mt-4">
          {fehler}
        </Meldung>
      )}
      <DialogAktionen>
        {termin && (
          <Knopf variante="gefahr" className="sm:mr-auto" onClick={() => setRueckfrage(true)}>
            <Trash2 className="h-4 w-4" />
            Löschen
          </Knopf>
        )}
        <Knopf variante="sekundaer" onClick={onFertig}>
          Abbrechen
        </Knopf>
        <Knopf type="submit" laedt={speichern.isPending}>
          Speichern
        </Knopf>
      </DialogAktionen>

      <Bestaetigen
        offen={rueckfrage}
        onOffen={setRueckfrage}
        titel="Termin löschen?"
        text={`„${termin?.titel}“ verschwindet von der Plantafel, auch bei allen zugeteilten Kollegen.${buchung ? ` Der Termin wurde online gebucht, die Buchung ist damit abgesagt. ${absageHinweis(terminMails.an, buchung)}` : ''}`}
        aktion="Löschen"
        gefahr
        laedt={loeschen.isPending}
        onBestaetigt={() =>
          termin &&
          loeschen.mutate(termin.id, {
            onSuccess: () => {
              toast.success('Termin gelöscht')
              setRueckfrage(false)
              onFertig()
            },
            onError: (e) => toast.error(e.message),
          })
        }
      />
    </form>
  )
}

/** Termin nur ansehen (Monteure, Lesemodus). */
export function TerminAnsicht({ termin, onOffen, mitarbeiter }: { termin: PlanTermin | null; onOffen: (offen: boolean) => void; mitarbeiter: Mitarbeiter[] }) {
  const ort = termin ? einsatzort(termin) : ''
  const kunde = termin ? kundeVon(termin) : null
  const telefon = kunde?.mobil ?? kunde?.telefon
  const dabei = termin ? mitarbeiter.filter((m) => termin.termin_mitarbeiter.some((z) => z.mitarbeiter_id === m.id)) : []
  // „Urlaub“ heißt meist auch so: Dann steht die Art nicht noch einmal darunter.
  const art = termin && termin.titel.trim() !== TERMIN_ARTEN[termin.art] ? TERMIN_ARTEN[termin.art] : undefined
  return (
    <Dialog offen={termin !== null} onOffen={onOffen} titel={termin?.titel ?? 'Termin'} beschreibung={art} breite="schmal">
      {termin && (
        <div className="flex flex-col gap-4">
          <Angabe label="Wann">
            {termin.ganztaegig
              ? datum(termin.beginn) === datum(termin.ende)
                ? `${datum(termin.beginn)}, ganztägig`
                : `${datum(termin.beginn)} bis ${datum(termin.ende)}, ganztägig`
              : `${datumZeit(termin.beginn)} bis ${datum(termin.beginn) === datum(termin.ende) ? format(parseISO(termin.ende), 'HH:mm') : datumZeit(termin.ende)}`}
          </Angabe>
          {kunde && <Angabe label="Kunde">{kunde.anzeigename}</Angabe>}
          {ort && (
            <Angabe label="Einsatzort">
              <a href={kartenLink(ort)} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-2 font-semibold hover:text-signal-hover">
                <MapPin className="mt-1 h-4 w-4 shrink-0 text-grau" strokeWidth={1.7} />
                {ort}
              </a>
            </Angabe>
          )}
          {telefon && (
            <Angabe label="Telefon">
              <a href={`tel:${telefon}`} className="zahl inline-flex items-center gap-2 font-semibold hover:text-signal-hover">
                <Phone className="h-4 w-4 text-grau" strokeWidth={1.7} />
                {telefon}
              </a>
            </Angabe>
          )}
          <Angabe label={istAbwesenheit(termin.art) ? 'Wer fehlt' : 'Wer ist dabei'}>{dabei.length > 0 ? dabei.map((m) => name(m)).join(', ') : 'Noch niemand zugeteilt'}</Angabe>
          {termin.fahrzeuge && (
            <Angabe label="Fahrzeug oder Gerät">
              <span className="inline-flex items-center gap-2">
                <Truck className="h-4 w-4 text-grau" strokeWidth={1.7} />
                {termin.fahrzeuge.name}
                {termin.fahrzeuge.kennzeichen && <span className="zahl text-grau">{termin.fahrzeuge.kennzeichen}</span>}
              </span>
            </Angabe>
          )}
          {termin.notiz && (
            <Angabe label="Notiz">
              <span className="whitespace-pre-wrap">{termin.notiz}</span>
            </Angabe>
          )}
          {erinnerungLabel(termin.erinnerung_stunden) && <Angabe label="Erinnerung an den Kunden">{erinnerungLabel(termin.erinnerung_stunden)} per E-Mail</Angabe>}
          {termin.auftraege && (
            <Link
              to="/auftraege/$auftragId"
              params={{ auftragId: termin.auftraege.id }}
              className="inline-flex items-center gap-2 font-semibold text-signal-hover hover:underline"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={1.7} />
              Auftrag {termin.auftraege.nummer} öffnen
            </Link>
          )}
        </div>
      )}
    </Dialog>
  )
}
