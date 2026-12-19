// Wie eine Mail im Postausgang dasteht und ob ein weiterer Versuch möglich ist.
// Die Regeln entsprechen mail_abholen in der Datenbank.

export interface MailStandEingabe {
  status: string
  versuche: number
  abgeholt_am: string | null
  /** Von Polier selbst verschickt, etwa die Bestätigung zu einem Online-Termin. */
  automatisch?: boolean
  /** Wozu die Mail gehört. Meldungen ans Büro beginnen mit „buero_“, Erinnerungen aus der Plantafel mit „termin_plan_“. */
  anlass?: string | null
}

export type MailStand = 'wartet' | 'unterwegs' | 'unklar' | 'gesendet' | 'fehlgeschlagen' | 'verfallen'

const FRIST_MS = 2 * 60_000
export const HOECHSTE_VERSUCHE = 3

/**
 * „unklar“: Die Mail wurde abgeholt, aber seit zwei Minuten kam keine
 * Rückmeldung. Sie kann beim Kunden angekommen sein oder nicht.
 */
export function mailStand(mail: MailStandEingabe, jetzt: Date = new Date()): MailStand {
  if (mail.status === 'gesendet') return 'gesendet'
  if (mail.status === 'fehlgeschlagen') return 'fehlgeschlagen'
  if (mail.status === 'verfallen') return 'verfallen'
  if (mail.status === 'in_arbeit') {
    const seit = mail.abgeholt_am ? jetzt.getTime() - new Date(mail.abgeholt_am).getTime() : Number.POSITIVE_INFINITY
    return seit > FRIST_MS ? 'unklar' : 'unterwegs'
  }
  return 'wartet'
}

/** Ob sich die Mail (noch einmal) von Hand auf den Weg schicken lässt. Um automatische kümmert sich Polier selbst. */
export function nochmalMoeglich(mail: MailStandEingabe, jetzt: Date = new Date()): boolean {
  if (mail.automatisch) return false
  const stand = mailStand(mail, jetzt)
  return (stand === 'wartet' || stand === 'fehlgeschlagen' || stand === 'unklar') && mail.versuche < HOECHSTE_VERSUCHE
}

export const MAIL_STAND: Record<MailStand, { label: string; variante: 'neutral' | 'erfolg' | 'hinweis' | 'fehler' }> = {
  wartet: { label: 'Wartet', variante: 'neutral' },
  unterwegs: { label: 'Wird gesendet', variante: 'neutral' },
  unklar: { label: 'Ungeklärt', variante: 'hinweis' },
  gesendet: { label: 'Gesendet', variante: 'erfolg' },
  fehlgeschlagen: { label: 'Nicht gesendet', variante: 'fehler' },
  verfallen: { label: 'Entfallen', variante: 'neutral' },
}

/** Was Polier mit einer automatischen Mail noch vorhat, in einem Satz für das Büro. Null, wenn es nichts zu sagen gibt. */
export function automatikHinweis(mail: MailStandEingabe, jetzt: Date = new Date()): string | null {
  if (!mail.automatisch) return null
  const stand = mailStand(mail, jetzt)
  // Meldungen gehen an den Betrieb selbst, alles andere an seine Kunden.
  const ansBuero = (mail.anlass ?? '').startsWith('buero_')
  const zurWartung = mail.anlass === 'wartung_erinnerung'
  if (stand === 'verfallen') {
    if (ansBuero) {
      return 'Polier hat diese Meldung nicht verschickt: Bis zum Versand war der Termin abgesagt, verschoben oder vorbei, die Adresse deines Betriebs hat sich geändert oder die Meldungen wurden ausgeschaltet.'
    }
    // Erinnerungen an Termine, die das Büro in der Plantafel angelegt hat.
    if ((mail.anlass ?? '').startsWith('termin_plan_')) {
      return 'Polier hat diese Erinnerung nicht verschickt: Bis zum Versand war der Termin gelöscht, verschoben oder vorbei, die Erinnerung ausgeschaltet oder die Adresse des Kunden geändert.'
    }
    // Erinnerungen an die fällige Wartung: ein Versuch je Fälligkeit, der Rest liegt beim Büro.
    if (zurWartung) {
      return 'Polier hat diese Erinnerung nicht verschickt: Bis zum Versand hat sich etwas geändert (Wartung erledigt, geplant oder verschoben, Vertrag beendet oder ausgenommen, Regel umgestellt, Adresse des Kunden geändert), oder der Versand kam einen Tag lang nicht durch. Was noch anzukündigen ist, liegt unter Freigaben.'
    }
    return 'Polier hat diese Mail nicht verschickt: Bis zum Versand war der Termin abgesagt, verschoben oder vorbei, oder die E-Mails an Kunden wurden ausgeschaltet.'
  }
  const aufgegeben = mail.versuche >= HOECHSTE_VERSUCHE
  if (stand === 'fehlgeschlagen') {
    if (!aufgegeben) return 'Polier versucht es in ein paar Minuten noch einmal.'
    if (zurWartung) return 'Polier versucht es nicht noch einmal. Die Ankündigung liegt unter Freigaben.'
    return ansBuero ? 'Polier versucht es nicht noch einmal. Prüf die E-Mail-Adresse deines Betriebs in den Einstellungen.' : 'Polier versucht es nicht noch einmal. Ruf den Kunden im Zweifel an.'
  }
  if (stand === 'unklar') return aufgegeben ? 'Für diese Mail kam keine Rückmeldung. Sie kann angekommen sein, Polier versucht es nicht noch einmal.' : 'Für diese Mail kam keine Rückmeldung. Polier versucht es in ein paar Minuten noch einmal.'
  if (stand === 'wartet') return 'Polier verschickt diese Mail in den nächsten Minuten von selbst.'
  return null
}
