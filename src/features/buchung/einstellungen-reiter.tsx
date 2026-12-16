import { useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { Karte, KartenKopf, Meldung } from '#/components/ui/bausteine'
import { Auswahl, Eingabe, Feld, Textfeld } from '#/components/ui/eingabe'
import { Knopf } from '#/components/ui/knopf'
import { kopieren } from '#/lib/kopieren'
import { useKontext } from '#/lib/kontext'
import { buchungsAdresse, useBuchungsseiteSpeichern, type Buchungsseite, type Terminart } from './abfragen'
import { WochenplanEditor } from './wochenplan-editor'
import { kurznameGueltig, planLeer, wochenplanLesen, wochenplanPruefen, wochenplanSpeichern } from './wochenplan'

function ganzzahl(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null
}

/** Öffentliche Adresse mit Kopieren und Ansehen. */
export function AdresseZeile({ slug }: { slug: string }) {
  const adresse = buchungsAdresse(slug)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 break-all rounded-knopf bg-beton px-2.5 py-1.5 text-[14px]">{adresse}</code>
      <Knopf
        variante="sekundaer"
        groesse="klein"
        onClick={async () => ((await kopieren(adresse)) ? toast.success('Adresse kopiert') : toast.error('Die Adresse ließ sich nicht kopieren.'))}
      >
        <Copy className="h-4 w-4" />
        Kopieren
      </Knopf>
      <a className="inline-flex h-8 items-center gap-1.5 rounded-knopf px-3 text-sm font-semibold hover:bg-graphit/5" href={adresse} target="_blank" rel="noreferrer">
        <ExternalLink className="h-4 w-4" />
        Ansehen
      </a>
    </div>
  )
}

export function EinstellungenReiter({ seite, terminarten }: { seite: Buchungsseite; terminarten: Terminart[] }) {
  const { abo } = useKontext()
  const speichern = useBuchungsseiteSpeichern()
  const gesperrt = !abo.schreibbar
  const [slug, setSlug] = useState(seite.slug)
  const [aktiv, setAktiv] = useState(seite.aktiv)
  const [begruessung, setBegruessung] = useState(seite.begruessung ?? '')
  const [vorlauf, setVorlauf] = useState(String(seite.vorlauf_stunden))
  const [horizont, setHorizont] = useState(String(seite.horizont_tage))
  const [raster, setRaster] = useState(String(seite.raster_minuten))
  const [plan, setPlan] = useState(() => wochenplanLesen(seite.zeiten))
  const [fehler, setFehler] = useState<Record<string, string>>({})
  const [meldung, setMeldung] = useState<string | null>(null)

  const aktiveArten = terminarten.filter((t) => t.aktiv).length

  function absenden(e: React.FormEvent) {
    e.preventDefault()
    const neu: Record<string, string> = {}
    if (!kurznameGueltig(slug)) neu.slug = 'Nur Kleinbuchstaben, Ziffern und Bindestriche, 3 bis 48 Zeichen. Am Anfang und Ende kein Bindestrich.'
    const v = ganzzahl(vorlauf)
    if (v === null || v > 336) neu.vorlauf = 'Eine Zahl von 0 bis 336 Stunden.'
    const h = ganzzahl(horizont)
    if (h === null || h < 1 || h > 90) neu.horizont = 'Eine Zahl von 1 bis 90 Tagen.'
    if (Object.keys(wochenplanPruefen(plan)).length > 0) neu.plan = 'Im Wochenplan stimmt etwas nicht.'
    setFehler(neu)
    setMeldung(null)
    if (Object.keys(neu).length > 0) return
    // Mit dem neuen Stand baut sich dieser Reiter neu auf. Die Rückmeldung darf daran nicht hängen.
    void speichern
      .mutateAsync({
        neu: false,
        werte: {
          slug,
          aktiv,
          begruessung: begruessung.trim() === '' ? null : begruessung.trim(),
          vorlauf_stunden: v!,
          horizont_tage: h!,
          raster_minuten: Number(raster),
          zeiten: wochenplanSpeichern(plan),
        },
      })
      .then(
        () => toast.success('Einstellungen gespeichert'),
        (err: Error) => setMeldung(err.message),
      )
  }

  return (
    <form onSubmit={absenden} noValidate className="flex flex-col gap-5">
      <Karte>
        <KartenKopf titel="Adresse und Schalter" />
        <div className="flex flex-col gap-4 p-5">
          <Feld label="Kurzname" fehler={fehler.slug} hinweis="Er steht in der Adresse, die du Kunden gibst: Kleinbuchstaben, Ziffern und Bindestriche.">
            {(id) => (
              <div className="flex max-w-xl items-center gap-2">
                <span className="hidden shrink-0 text-grau sm:inline">{window.location.origin}/termin/</span>
                <Eingabe id={id} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} disabled={gesperrt} autoComplete="off" spellCheck={false} maxLength={48} />
              </div>
            )}
          </Feld>
          <AdresseZeile slug={seite.slug} />
          <label className="flex items-start gap-2.5 py-1">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-signal" checked={aktiv} disabled={gesperrt} onChange={(e) => setAktiv(e.target.checked)} />
            <span>
              <span className="font-semibold">Buchungsseite ist eingeschaltet</span>
              <span className="block text-sm text-grau">Ausgeschaltet sehen Kunden einen freundlichen Hinweis statt der Termine.</span>
            </span>
          </label>
          {aktiv && aktiveArten === 0 && <Meldung variante="hinweis">Die Seite ist eingeschaltet, aber es gibt keine aktive Terminart. Lege im Reiter „Terminarten“ mindestens eine an.</Meldung>}
          {aktiv && planLeer(plan) && <Meldung variante="hinweis">Im Wochenplan ist kein Zeitfenster eingetragen. So gibt es nichts zu buchen.</Meldung>}
        </div>
      </Karte>

      <Karte>
        <KartenKopf titel="Was Kunden sehen" />
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <Feld label="Begrüßung" hinweis="Ein, zwei Sätze über der Terminauswahl. Zum Beispiel, was bei der Besichtigung passiert." className="sm:col-span-3">
            {(id) => <Textfeld id={id} rows={3} value={begruessung} maxLength={1000} disabled={gesperrt} onChange={(e) => setBegruessung(e.target.value)} />}
          </Feld>
          <Feld label="Vorlauf in Stunden" hinweis="So früh vorher ist ein Termin noch buchbar." fehler={fehler.vorlauf}>
            {(id) => <Eingabe id={id} inputMode="numeric" value={vorlauf} disabled={gesperrt} onChange={(e) => setVorlauf(e.target.value)} />}
          </Feld>
          <Feld label="Horizont in Tagen" hinweis="So weit im Voraus kann gebucht werden." fehler={fehler.horizont}>
            {(id) => <Eingabe id={id} inputMode="numeric" value={horizont} disabled={gesperrt} onChange={(e) => setHorizont(e.target.value)} />}
          </Feld>
          <Feld label="Raster" hinweis="Alle wie viele Minuten ein Termin beginnen kann.">
            {(id) => (
              <Auswahl id={id} value={raster} disabled={gesperrt} onChange={(e) => setRaster(e.target.value)}>
                <option value="15">15 Minuten</option>
                <option value="30">30 Minuten</option>
                <option value="60">60 Minuten</option>
              </Auswahl>
            )}
          </Feld>
        </div>
      </Karte>

      <Karte>
        <KartenKopf titel="Wochenplan" />
        <div className="flex flex-col gap-3 p-5">
          <p className="text-grau">In diesen Zeiten kann gebucht werden. Frei ist ein Termin nur, wenn die Person, die ihn wahrnimmt, in der Plantafel nichts anderes hat.</p>
          <Meldung variante="hinweis">
            <strong>Feiertage und Urlaub:</strong> Trag sie als Abwesenheit, Urlaub oder Krankheit in der Plantafel ein. Nur dann sind die Tage nicht buchbar. Der Wochenplan kennt keine Feiertage.
          </Meldung>
          <WochenplanEditor plan={plan} onPlan={setPlan} gesperrt={gesperrt} />
          {fehler.plan && <p className="text-sm text-fehler">{fehler.plan}</p>}
        </div>
      </Karte>

      {meldung && <Meldung variante="fehler">{meldung}</Meldung>}
      {!gesperrt && (
        <div>
          <Knopf type="submit" laedt={speichern.isPending}>
            Speichern
          </Knopf>
        </div>
      )}
    </form>
  )
}
