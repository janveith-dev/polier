import { ustBetrag, zeilenSumme } from '#/lib/geld'

// E-Rechnung als XRechnung 3.0 in der Syntax UN/CEFACT CII (EN 16931).
// Dieselbe CII-Struktur trägt auch ZUGFeRD/Factur-X.
//
// Reine Funktion ohne Datenbankzugriff: Sie bekommt die festgeschriebene
// Rechnung mit ihren Adress-Abbildern und liefert das XML.

export interface ERechnungPartei {
  name: string
  strasse: string
  plz: string
  ort: string
  land?: string | null
  email?: string | null
  telefon?: string | null
  ansprechpartner?: string | null
  ust_id?: string | null
  steuernummer?: string | null
}

export interface ERechnungPosition {
  id?: string
  /** Unterposition der Zeile mit dieser id. */
  eltern_id?: string | null
  art: 'position' | 'titel' | 'text'
  kurztext: string
  langtext?: string | null
  menge: number
  einheit: string
  einzelpreis_cents: number
  rabatt_prozent: number
  ust_satz: number
}

export interface ERechnungDaten {
  nummer: string
  typ: 'rechnung' | 'abschlag' | 'schluss' | 'teil' | 'gutschrift' | 'storno'
  datum: string
  faellig_am?: string | null
  leistung_von?: string | null
  leistung_bis?: string | null
  bemerkung?: string | null
  /** Leitweg-ID bei Behörden, sonst eine Referenz des Käufers. Pflichtfeld der XRechnung. */
  kaeuferreferenz?: string | null
  bestellreferenz?: string | null
  reverse_charge: boolean
  kleinunternehmer: boolean
  verkaeufer: ERechnungPartei
  kaeufer: ERechnungPartei
  iban?: string | null
  bic?: string | null
  kontoinhaber?: string | null
  positionen: readonly ERechnungPosition[]
  /** Bereits gestellte Abschläge (brutto), nur bei Schlussrechnungen. */
  abschlaege_brutto_cents?: number
  /** Nummer und Datum der Rechnung, auf die sich ein Storno oder eine Gutschrift bezieht. */
  storno_von?: { nummer: string; datum: string } | null
  /** Vereinbartes Skonto: Prozent bei Zahlung innerhalb der Tage ab Rechnungsdatum. */
  skonto?: { prozent: number; tage: number } | null
  /** Sicherheitseinbehalt: Der Betrag bleibt bis zur Fälligkeit stehen. */
  einbehalt?: { cents: number; faellig_am?: string | null } | null
}

/** UN/ECE Recommendation 20: Mengeneinheiten. */
const EINHEITEN: Record<string, string> = {
  stk: 'H87',
  'stück': 'H87',
  'm²': 'MTK',
  m2: 'MTK',
  qm: 'MTK',
  m: 'MTR',
  lfm: 'MTR',
  'm³': 'MTQ',
  m3: 'MTQ',
  std: 'HUR',
  h: 'HUR',
  psch: 'LS',
  pauschal: 'LS',
  kg: 'KGM',
  l: 'LTR',
  tag: 'DAY',
  eimer: 'BJ',
  rolle: 'RO',
}

export function einheitCode(einheit: string): string {
  return EINHEITEN[einheit.trim().toLowerCase()] ?? 'C62'
}

const TYPCODES: Record<ERechnungDaten['typ'], string> = {
  rechnung: '380',
  abschlag: '326',
  schluss: '380',
  teil: '326',
  gutschrift: '381',
  storno: '381',
}

function esc(wert: string | number | null | undefined): string {
  return String(wert ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Steuerzeichen sind in XML 1.0 nicht erlaubt.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

const geld = (cents: number) => (cents / 100).toFixed(2)
const datum102 = (iso: string) => iso.slice(0, 10).replace(/-/g, '')
const datumDe = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
const geldDe = (cents: number) => `${geld(cents).replace('.', ',')} EUR`

/**
 * Zahlungsbedingungen (BT-20). Skonto steht in der maschinenlesbaren Form der
 * XRechnung in einer eigenen Zeile, die mit einem Zeilenumbruch endet.
 */
export function zahlungsbedingungen(d: Pick<ERechnungDaten, 'typ' | 'faellig_am' | 'skonto' | 'einbehalt'>): string {
  if (d.typ === 'storno' || d.typ === 'gutschrift') return 'Der Betrag wird verrechnet oder erstattet.'
  const skonto = d.skonto && d.skonto.prozent > 0 && d.skonto.tage > 0 ? d.skonto : null
  const zeilen = [d.faellig_am ? `Zahlbar bis ${datumDe(d.faellig_am)}${skonto ? '' : ' ohne Abzug'}` : `Zahlbar sofort${skonto ? '' : ' ohne Abzug'}`]
  if (d.einbehalt && d.einbehalt.cents > 0) {
    zeilen.push(`Sicherheitseinbehalt ${geldDe(d.einbehalt.cents)}${d.einbehalt.faellig_am ? `, fällig am ${datumDe(d.einbehalt.faellig_am)}` : ''}`)
  }
  if (!skonto) return zeilen.join('\n')
  return `${zeilen.join('\n')}\n#SKONTO#TAGE=${Math.round(skonto.tage)}#PROZENT=${skonto.prozent.toFixed(2)}#\n`
}
const zahl = (wert: number, stellen = 4) => String(Number(wert.toFixed(stellen)))

function steuerkategorie(satz: number, d: Pick<ERechnungDaten, 'reverse_charge' | 'kleinunternehmer'>): { code: string; grund?: string } {
  if (d.reverse_charge) return { code: 'AE', grund: 'Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)' }
  if (d.kleinunternehmer) return { code: 'E', grund: 'Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG' }
  return satz > 0 ? { code: 'S' } : { code: 'Z' }
}

/**
 * Fehlende Angaben, die die XRechnung verlangt, das deutsche Umsatzsteuerrecht
 * für eine Papierrechnung aber nicht. Leere Liste heißt: exportierbar.
 */
export function erechnungPruefen(d: ERechnungDaten): string[] {
  const fehlt: string[] = []
  if (!d.verkaeufer.email) fehlt.push('E-Mail-Adresse des Betriebs')
  if (!d.verkaeufer.telefon) fehlt.push('Telefonnummer des Betriebs')
  if (!d.verkaeufer.ust_id && !d.verkaeufer.steuernummer) fehlt.push('Steuernummer oder USt-IdNr. des Betriebs')
  if (!d.iban) fehlt.push('IBAN des Betriebs')
  if (!d.kaeufer.email) fehlt.push('E-Mail-Adresse des Kunden')
  if (d.reverse_charge && !d.kaeufer.ust_id) fehlt.push('USt-IdNr. des Kunden (Pflicht bei § 13b UStG)')
  return fehlt
}

export function xrechnungXml(d: ERechnungDaten): string {
  // Stornorechnung und Gutschrift gehen als Gutschrift (381) mit positiven Beträgen hinaus.
  const vz = d.typ === 'storno' || d.typ === 'gutschrift' ? -1 : 1
  // Eine Position mit Unterpositionen trägt selbst keinen Betrag: Abgerechnet
  // werden die Unterpositionen, die Position darüber geht in deren Namen auf.
  const eltern = new Map(d.positionen.filter((p) => p.art === 'position' && p.id).map((p) => [p.id as string, p]))
  const mitUnter = new Set(d.positionen.filter((p) => p.art === 'position' && p.eltern_id && eltern.has(p.eltern_id)).map((p) => p.eltern_id as string))
  const positionen = d.positionen
    .filter((p) => p.art === 'position' && !(p.id && mitUnter.has(p.id)))
    .map((p) => {
      const oben = p.eltern_id ? eltern.get(p.eltern_id) : undefined
      return oben?.kurztext ? { ...p, kurztext: `${oben.kurztext}: ${p.kurztext}` } : p
    })

  const zeilen = positionen.map((p, i) => {
    const mengeAbs = p.menge * vz
    const gesamt = zeilenSumme(p.menge, p.einzelpreis_cents, p.rabatt_prozent) * vz
    const ohneRabatt = zeilenSumme(p.menge, p.einzelpreis_cents, 0) * vz
    return { nr: i + 1, p, menge: mengeAbs, gesamt, rabatt: ohneRabatt - gesamt }
  })

  const nettoJeSatz = new Map<number, number>()
  for (const z of zeilen) nettoJeSatz.set(z.p.ust_satz, (nettoJeSatz.get(z.p.ust_satz) ?? 0) + z.gesamt)
  const steuern = [...nettoJeSatz.entries()].sort((a, b) => b[0] - a[0]).map(([satz, netto]) => ({ satz, netto, ust: ustBetrag(netto, satz), ...steuerkategorie(satz, d) }))
  const netto = steuern.reduce((s, z) => s + z.netto, 0)
  const ust = steuern.reduce((s, z) => s + z.ust, 0)
  const brutto = netto + ust
  const anzahlungen = (d.abschlaege_brutto_cents ?? 0) * vz
  const zahlbetrag = brutto - anzahlungen

  const partei = (p: ERechnungPartei, verkaeufer: boolean) =>
    [
      `<ram:Name>${esc(p.name)}</ram:Name>`,
      verkaeufer
        ? `<ram:DefinedTradeContact><ram:PersonName>${esc(p.ansprechpartner || p.name)}</ram:PersonName>` +
          `<ram:TelephoneUniversalCommunication><ram:CompleteNumber>${esc(p.telefon)}</ram:CompleteNumber></ram:TelephoneUniversalCommunication>` +
          `<ram:EmailURIUniversalCommunication><ram:URIID>${esc(p.email)}</ram:URIID></ram:EmailURIUniversalCommunication></ram:DefinedTradeContact>`
        : '',
      `<ram:PostalTradeAddress><ram:PostcodeCode>${esc(p.plz)}</ram:PostcodeCode><ram:LineOne>${esc(p.strasse)}</ram:LineOne>` +
        `<ram:CityName>${esc(p.ort)}</ram:CityName><ram:CountryID>${esc(p.land || 'DE')}</ram:CountryID></ram:PostalTradeAddress>`,
      p.email ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(p.email)}</ram:URIID></ram:URIUniversalCommunication>` : '',
      p.ust_id ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(p.ust_id.replace(/\s/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>` : '',
      verkaeufer && p.steuernummer ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${esc(p.steuernummer)}</ram:ID></ram:SpecifiedTaxRegistration>` : '',
    ].join('')

  const leistungstag = d.leistung_bis ?? d.leistung_von ?? d.datum

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"' +
      ' xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"' +
      ' xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100"' +
      ' xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100">',
    '<rsm:ExchangedDocumentContext>',
    '<ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>',
    '<ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>',
    '</rsm:ExchangedDocumentContext>',
    '<rsm:ExchangedDocument>',
    `<ram:ID>${esc(d.nummer)}</ram:ID>`,
    `<ram:TypeCode>${TYPCODES[d.typ]}</ram:TypeCode>`,
    `<ram:IssueDateTime><udt:DateTimeString format="102">${datum102(d.datum)}</udt:DateTimeString></ram:IssueDateTime>`,
    d.bemerkung ? `<ram:IncludedNote><ram:Content>${esc(d.bemerkung)}</ram:Content></ram:IncludedNote>` : '',
    '</rsm:ExchangedDocument>',
    '<rsm:SupplyChainTradeTransaction>',
    ...zeilen.map((z) => {
      const kategorie = steuerkategorie(z.p.ust_satz, d)
      return [
        '<ram:IncludedSupplyChainTradeLineItem>',
        `<ram:AssociatedDocumentLineDocument><ram:LineID>${z.nr}</ram:LineID></ram:AssociatedDocumentLineDocument>`,
        `<ram:SpecifiedTradeProduct><ram:Name>${esc(z.p.kurztext || 'Leistung')}</ram:Name>` +
          (z.p.langtext ? `<ram:Description>${esc(z.p.langtext)}</ram:Description>` : '') +
          '</ram:SpecifiedTradeProduct>',
        `<ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${geld(z.p.einzelpreis_cents)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>`,
        `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${einheitCode(z.p.einheit)}">${zahl(z.menge)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>`,
        '<ram:SpecifiedLineTradeSettlement>',
        `<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${kategorie.code}</ram:CategoryCode><ram:RateApplicablePercent>${zahl(z.p.ust_satz, 2)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`,
        z.rabatt !== 0
          ? `<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>` +
            `<ram:ActualAmount>${geld(z.rabatt)}</ram:ActualAmount><ram:Reason>Rabatt ${zahl(z.p.rabatt_prozent, 2)} %</ram:Reason></ram:SpecifiedTradeAllowanceCharge>`
          : '',
        `<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${geld(z.gesamt)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>`,
        '</ram:SpecifiedLineTradeSettlement>',
        '</ram:IncludedSupplyChainTradeLineItem>',
      ].join('')
    }),
    '<ram:ApplicableHeaderTradeAgreement>',
    `<ram:BuyerReference>${esc(d.kaeuferreferenz || d.nummer)}</ram:BuyerReference>`,
    `<ram:SellerTradeParty>${partei(d.verkaeufer, true)}</ram:SellerTradeParty>`,
    `<ram:BuyerTradeParty>${partei(d.kaeufer, false)}</ram:BuyerTradeParty>`,
    d.bestellreferenz ? `<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${esc(d.bestellreferenz)}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>` : '',
    '</ram:ApplicableHeaderTradeAgreement>',
    '<ram:ApplicableHeaderTradeDelivery>',
    `<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">${datum102(leistungstag)}</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>`,
    '</ram:ApplicableHeaderTradeDelivery>',
    '<ram:ApplicableHeaderTradeSettlement>',
    `<ram:PaymentReference>${esc(d.nummer)}</ram:PaymentReference>`,
    '<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>',
    '<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode>' +
      `<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${esc((d.iban ?? '').replace(/\s/g, ''))}</ram:IBANID>` +
      `<ram:AccountName>${esc(d.kontoinhaber || d.verkaeufer.name)}</ram:AccountName></ram:PayeePartyCreditorFinancialAccount>` +
      (d.bic ? `<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${esc(d.bic.replace(/\s/g, ''))}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>` : '') +
      '</ram:SpecifiedTradeSettlementPaymentMeans>',
    ...steuern.map(
      (s) =>
        `<ram:ApplicableTradeTax><ram:CalculatedAmount>${geld(s.ust)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>` +
        (s.grund ? `<ram:ExemptionReason>${esc(s.grund)}</ram:ExemptionReason>` : '') +
        `<ram:BasisAmount>${geld(s.netto)}</ram:BasisAmount><ram:CategoryCode>${s.code}</ram:CategoryCode>` +
        `<ram:RateApplicablePercent>${zahl(s.satz, 2)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`,
    ),
    d.leistung_von && d.leistung_bis
      ? `<ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">${datum102(d.leistung_von)}</udt:DateTimeString></ram:StartDateTime>` +
        `<ram:EndDateTime><udt:DateTimeString format="102">${datum102(d.leistung_bis)}</udt:DateTimeString></ram:EndDateTime></ram:BillingSpecifiedPeriod>`
      : '',
    '<ram:SpecifiedTradePaymentTerms>' +
      `<ram:Description>${esc(zahlungsbedingungen(d))}</ram:Description>` +
      (d.faellig_am && vz === 1 ? `<ram:DueDateDateTime><udt:DateTimeString format="102">${datum102(d.faellig_am)}</udt:DateTimeString></ram:DueDateDateTime>` : '') +
      '</ram:SpecifiedTradePaymentTerms>',
    '<ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
    `<ram:LineTotalAmount>${geld(netto)}</ram:LineTotalAmount>`,
    `<ram:TaxBasisTotalAmount>${geld(netto)}</ram:TaxBasisTotalAmount>`,
    `<ram:TaxTotalAmount currencyID="EUR">${geld(ust)}</ram:TaxTotalAmount>`,
    `<ram:GrandTotalAmount>${geld(brutto)}</ram:GrandTotalAmount>`,
    anzahlungen !== 0 ? `<ram:TotalPrepaidAmount>${geld(anzahlungen)}</ram:TotalPrepaidAmount>` : '',
    `<ram:DuePayableAmount>${geld(zahlbetrag)}</ram:DuePayableAmount>`,
    '</ram:SpecifiedTradeSettlementHeaderMonetarySummation>',
    d.storno_von
      ? `<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${esc(d.storno_von.nummer)}</ram:IssuerAssignedID>` +
        `<ram:FormattedIssueDateTime><qdt:DateTimeString format="102">${datum102(d.storno_von.datum)}</qdt:DateTimeString></ram:FormattedIssueDateTime></ram:InvoiceReferencedDocument>`
      : '',
    '</ram:ApplicableHeaderTradeSettlement>',
    '</rsm:SupplyChainTradeTransaction>',
    '</rsm:CrossIndustryInvoice>',
  ]
  return xml.filter(Boolean).join('\n')
}
