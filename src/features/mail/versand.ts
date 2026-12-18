// E-Mails aus Polier verschicken. Die Datenbank merkt die Mail vor und prüft,
// wer was darf; die Serverfunktion „mail-senden“ übergibt sie dem Mailserver.
// Der Client wird hereingereicht, damit sich der Ablauf auch außerhalb des
// Browsers prüfen lässt.

import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '#/lib/datenbank.typen'

type Client = SupabaseClient<Database>

export type MailAnlass = 'anfrage' | 'angebot' | 'rechnung' | 'mahnung' | 'wartung' | 'bewertung' | 'bericht' | 'projekt' | 'bestellung'

export interface MailEingabe {
  an: string
  anName?: string | null
  betreff: string
  text: string
  anlass?: MailAnlass | null
  kundeId?: string | null
  anfrageId?: string | null
  angebotId?: string | null
  auftragId?: string | null
  rechnungId?: string | null
  /** Bestellung an einen Lieferanten. Sie hat keinen Verlauf und zeigt ihre Mails selbst. */
  bestellungId?: string | null
  /** Die XRechnung zur Rechnung in `rechnungId`. Sie geht als Datei mit; die Datenbank prüft, dass sie dazugehört. */
  erechnung?: string | null
}

/** Was die Serverfunktion zu einem Versandversuch meldet. */
export type Versandergebnis =
  /** `unbestaetigt`: Die Mail ist raus, das ließ sich aber nicht im Postausgang festhalten. */
  | { status: 'gesendet'; unbestaetigt?: boolean }
  /** Der Mailserver hat nicht angenommen. Die Mail steht mit dem Grund im Postausgang. */
  | { status: 'fehlgeschlagen'; fehler: string }

const NICHT_ERREICHBAR = 'Der Mailversand ist gerade nicht erreichbar.'

/** Ob Polier Mails verschicken kann. Jede Störung heißt: nein. */
export async function mailBereit(client: Client): Promise<boolean> {
  try {
    const { data, error } = await client.functions.invoke<{ bereit?: unknown }>('mail-senden', { method: 'GET' })
    return !error && data?.bereit === true
  } catch {
    return false
  }
}

/**
 * Übergibt eine vorgemerkte Mail dem Mailserver. Wirft, wenn es gar nicht zum
 * Versuch kam (keine Berechtigung, schon gesendet, Dienst nicht erreichbar).
 */
export async function mailUebergeben(client: Client, mailId: string): Promise<Versandergebnis> {
  const { data, error } = await client.functions.invoke<{ status?: unknown; fehler?: unknown; unbestaetigt?: unknown }>('mail-senden', { body: { mail_id: mailId } })
  if (error) {
    let grund = NICHT_ERREICHBAR
    if (error instanceof FunctionsHttpError) {
      const koerper = (await (error.context as Response).json().catch(() => null)) as { fehler?: unknown } | null
      if (typeof koerper?.fehler === 'string' && koerper.fehler !== '') grund = koerper.fehler
    }
    throw new Error(grund)
  }
  if (data?.status === 'gesendet') return data.unbestaetigt === true ? { status: 'gesendet', unbestaetigt: true } : { status: 'gesendet' }
  if (data?.status === 'fehlgeschlagen') return { status: 'fehlgeschlagen', fehler: typeof data.fehler === 'string' && data.fehler !== '' ? data.fehler : 'Der Versand hat nicht geklappt.' }
  throw new Error(NICHT_ERREICHBAR)
}

/** Merkt eine Mail vor und verschickt sie gleich. Die Kennung gehört zum Eintrag im Postausgang. */
export async function mailSenden(client: Client, eingabe: MailEingabe): Promise<Versandergebnis & { id: string }> {
  const { data: id, error } = await client.rpc('mail_vormerken', {
    p_an: eingabe.an,
    p_betreff: eingabe.betreff,
    p_text: eingabe.text,
    p_an_name: eingabe.anName ?? undefined,
    p_anlass: eingabe.anlass ?? undefined,
    p_kunde_id: eingabe.kundeId ?? undefined,
    p_anfrage_id: eingabe.anfrageId ?? undefined,
    p_angebot_id: eingabe.angebotId ?? undefined,
    p_auftrag_id: eingabe.auftragId ?? undefined,
    p_rechnung_id: eingabe.rechnungId ?? undefined,
    p_bestellung_id: eingabe.bestellungId ?? undefined,
    p_erechnung: eingabe.erechnung || undefined,
  })
  if (error) throw new Error(error.message)
  return { id, ...(await mailUebergeben(client, id)) }
}
