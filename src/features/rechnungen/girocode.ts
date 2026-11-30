import qrcode from 'qrcode-generator'

// GiroCode (EPC-QR): Der Kunde scannt den Code in seiner Banking-App, und die
// Überweisung ist mit Empfänger, IBAN, Betrag und Verwendungszweck ausgefüllt.
// Format nach EPC069-12, Version 002, Zeichensatz UTF-8.

export interface GiroCodeDaten {
  empfaenger: string
  iban: string
  bic?: string | null
  betragCents: number
  verwendungszweck: string
}

/** Die Nutzdaten des Codes. null, wenn die Angaben nicht für eine Überweisung reichen. */
export function giroCodeText({ empfaenger, iban, bic, betragCents, verwendungszweck }: GiroCodeDaten): string | null {
  const ibanSauber = iban.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(ibanSauber)) return null
  if (betragCents <= 0 || betragCents > 99_999_999_999) return null
  const name = empfaenger.trim().slice(0, 70)
  if (!name) return null
  return [
    'BCD',
    '002',
    '1',
    'SCT',
    (bic ?? '').replace(/\s/g, '').toUpperCase(),
    name,
    ibanSauber,
    `EUR${(betragCents / 100).toFixed(2)}`,
    '',
    '',
    verwendungszweck.trim().slice(0, 140),
  ].join('\n')
}

/** QR-Matrix als Zeilen aus Wahrheitswerten (dunkel = true). Fehlerkorrektur M, wie vom EPC verlangt. */
export function giroCodeMatrix(daten: GiroCodeDaten): boolean[][] | null {
  const text = giroCodeText(daten)
  if (!text) return null
  const qr = qrcode(0, 'M')
  qr.addData(new TextEncoder().encode(text).reduce((s, b) => s + String.fromCharCode(b), ''), 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  return Array.from({ length: n }, (_, zeile) => Array.from({ length: n }, (_, spalte) => qr.isDark(zeile, spalte)))
}
