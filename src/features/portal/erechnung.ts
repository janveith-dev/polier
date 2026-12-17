// E-Rechnung im Kundenportal: Der Kunde lädt die XRechnung zu seiner Rechnung
// selbst herunter. Gebaut wird sie im Browser aus den Daten, die die Seite
// ohnehin zeigt, und mit derselben Abbildung wie in der App.

import type { BelegPartei } from '#/features/belege/beleg-blatt'
import { erechnungDaten, type ERechnungQuelle } from '#/features/rechnungen/abfragen'
import { erechnungPruefen, type ERechnungDaten, type ERechnungPosition } from '#/features/rechnungen/erechnung'
import type { Json } from '#/lib/datenbank.typen'

/** Die Rechnung, wie `portal_ansicht` sie liefert, soweit die E-Rechnung sie braucht. */
export interface PortalRechnungDaten {
  betrieb: BelegPartei
  kunde: object | null
  rechnung: Pick<ERechnungQuelle, 'typ' | 'datum' | 'faellig_am' | 'leistung_von' | 'leistung_bis' | 'titel' | 'reverse_charge' | 'abschlaege_netto_cents' | 'abschlaege_ust_cents'> & {
    nummer: string | null
    leitweg_id?: string | null
    bestellreferenz?: string | null
    skonto_prozent?: number | null
    skonto_tage?: number | null
    einbehalt_cents?: number | null
    einbehalt_faellig_am?: string | null
    bezug?: { nummer: string | null; datum: string } | null
  }
  positionen: readonly (Omit<ERechnungPosition, 'id' | 'eltern_id'> & { nr?: number | null; eltern_nr?: number | null })[]
}

/**
 * Baut die Daten der E-Rechnung aus der Ansicht des Kundenportals. Die
 * Positionen tragen dort statt ihrer Kennung eine laufende Nummer; für die
 * Zuordnung der Unterpositionen reicht das.
 */
export function portalERechnung(a: PortalRechnungDaten): ERechnungDaten {
  const r = a.rechnung
  return erechnungDaten(
    {
      ...r,
      leitweg_id: r.leitweg_id ?? null,
      bestellreferenz: r.bestellreferenz ?? null,
      skonto_prozent: r.skonto_prozent ?? null,
      skonto_tage: r.skonto_tage ?? null,
      einbehalt_cents: r.einbehalt_cents ?? 0,
      einbehalt_faellig_am: r.einbehalt_faellig_am ?? null,
      absender: a.betrieb as unknown as Json,
      empfaenger: a.kunde as unknown as Json,
    },
    a.positionen.map(({ nr, eltern_nr, ...p }) => ({ ...p, id: nr != null ? String(nr) : undefined, eltern_id: eltern_nr != null ? String(eltern_nr) : null })),
    // Ohne eingetragenen Inhaber steht der Betrieb selbst als Ansprechpartner.
    a.betrieb.name ?? '',
  )
}

/**
 * Die E-Rechnung zum Herunterladen, oder null, wenn ihr eine Pflichtangabe
 * fehlt. Der Kunde kann daran nichts ändern, also bekommt er dann keinen Knopf.
 */
export function portalERechnungBereit(a: PortalRechnungDaten): ERechnungDaten | null {
  if (!a.rechnung.nummer) return null
  const daten = portalERechnung(a)
  return erechnungPruefen(daten).length === 0 ? daten : null
}
