// Wie eine Mail im Postausgang dasteht und ob ein weiterer Versuch möglich ist.
// Die Regeln entsprechen mail_abholen in der Datenbank.

export interface MailStandEingabe {
  status: string
  versuche: number
  abgeholt_am: string | null
}

export type MailStand = 'wartet' | 'unterwegs' | 'unklar' | 'gesendet' | 'fehlgeschlagen'

const FRIST_MS = 2 * 60_000
export const HOECHSTE_VERSUCHE = 3

/**
 * „unklar“: Die Mail wurde abgeholt, aber seit zwei Minuten kam keine
 * Rückmeldung. Sie kann beim Kunden angekommen sein oder nicht.
 */
export function mailStand(mail: MailStandEingabe, jetzt: Date = new Date()): MailStand {
  if (mail.status === 'gesendet') return 'gesendet'
  if (mail.status === 'fehlgeschlagen') return 'fehlgeschlagen'
  if (mail.status === 'in_arbeit') {
    const seit = mail.abgeholt_am ? jetzt.getTime() - new Date(mail.abgeholt_am).getTime() : Number.POSITIVE_INFINITY
    return seit > FRIST_MS ? 'unklar' : 'unterwegs'
  }
  return 'wartet'
}

/** Ob sich die Mail (noch einmal) auf den Weg schicken lässt. */
export function nochmalMoeglich(mail: MailStandEingabe, jetzt: Date = new Date()): boolean {
  const stand = mailStand(mail, jetzt)
  return (stand === 'wartet' || stand === 'fehlgeschlagen' || stand === 'unklar') && mail.versuche < HOECHSTE_VERSUCHE
}

export const MAIL_STAND: Record<MailStand, { label: string; variante: 'neutral' | 'erfolg' | 'hinweis' | 'fehler' }> = {
  wartet: { label: 'Wartet', variante: 'neutral' },
  unterwegs: { label: 'Wird gesendet', variante: 'neutral' },
  unklar: { label: 'Ungeklärt', variante: 'hinweis' },
  gesendet: { label: 'Gesendet', variante: 'erfolg' },
  fehlgeschlagen: { label: 'Nicht gesendet', variante: 'fehler' },
}
