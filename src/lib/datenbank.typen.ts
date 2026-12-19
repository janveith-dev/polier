
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "abos": {
                  Row: {
                    "aktualisiert_am": string,"betrieb_id": string,"erstellt_am": string,"intervall": string | null,"periode_endet_am": string | null,"plaetze": number,"status": Database["public"]['Enums']["abo_status"],"stripe_abo_id": string | null,"stripe_kunde_id": string | null,"test_endet_am": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"betrieb_id": string,"erstellt_am"?: string,"intervall"?: string | null,"periode_endet_am"?: string | null,"plaetze"?: number,"status"?: Database["public"]['Enums']["abo_status"],"stripe_abo_id"?: string | null,"stripe_kunde_id"?: string | null,"test_endet_am"?: string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"intervall"?: string | null,"periode_endet_am"?: string | null,"plaetze"?: number,"status"?: Database["public"]['Enums']["abo_status"],"stripe_abo_id"?: string | null,"stripe_kunde_id"?: string | null,"test_endet_am"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "abos_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: true
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"abschlussberichte": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"bautagebuch_zeigen": boolean,"betrieb_id": string,"erstellt_am": string,"erstellt_von": string | null,"fotos": NonNullable<Json>,"hinweise": string | null,"id": string,"leistungen_zeigen": boolean,"zusammenfassung": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"bautagebuch_zeigen"?: boolean,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"fotos"?: NonNullable<Json>,"hinweise"?: string | null,"id"?: string,"leistungen_zeigen"?: boolean,"zusammenfassung"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"bautagebuch_zeigen"?: boolean,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"fotos"?: NonNullable<Json>,"hinweise"?: string | null,"id"?: string,"leistungen_zeigen"?: boolean,"zusammenfassung"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "abschlussberichte_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "abschlussberichte_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "abschlussberichte_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"aktivitaeten": {
                  Row: {
                    "anfrage_id": string | null,"angebot_id": string | null,"art": string,"auftrag_id": string | null,"betrieb_id": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"kunde_id": string | null,"rechnung_id": string | null,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anfrage_id"?: string | null,"angebot_id"?: string | null,"art"?: string,"auftrag_id"?: string | null,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"kunde_id"?: string | null,"rechnung_id"?: string | null,"text": string
                  }
                  Update: {
                    "anfrage_id"?: string | null,"angebot_id"?: string | null,"art"?: string,"auftrag_id"?: string | null,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"kunde_id"?: string | null,"rechnung_id"?: string | null,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "aktivitaeten_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aktivitaeten_angebot_id_betrieb_id_fkey"
      columns: ["angebot_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebote"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aktivitaeten_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aktivitaeten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "aktivitaeten_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aktivitaeten_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aktivitaeten_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"anfragen": {
                  Row: {
                    "abgeschlossen_am": string | null,"aktualisiert_am": string,"beschreibung": string | null,"besichtigung_am": string | null,"betrieb_id": string,"eingegangen_am": string,"erstellt_am": string,"id": string,"kontakt_email": string | null,"kontakt_name": string | null,"kontakt_telefon": string | null,"kunde_id": string | null,"objekt_id": string | null,"ort": string | null,"quelle": Database["public"]['Enums']["anfrage_quelle"],"rang": number,"status": Database["public"]['Enums']["anfrage_status"],"titel": string,"verlust_grund": Database["public"]['Enums']["verlust_grund"] | null,"wahrscheinlichkeit": number | null,"wert_cents": number | null,"zustaendig_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abgeschlossen_am"?: string | null,"aktualisiert_am"?: string,"beschreibung"?: string | null,"besichtigung_am"?: string | null,"betrieb_id"?: string,"eingegangen_am"?: string,"erstellt_am"?: string,"id"?: string,"kontakt_email"?: string | null,"kontakt_name"?: string | null,"kontakt_telefon"?: string | null,"kunde_id"?: string | null,"objekt_id"?: string | null,"ort"?: string | null,"quelle"?: Database["public"]['Enums']["anfrage_quelle"],"rang"?: number,"status"?: Database["public"]['Enums']["anfrage_status"],"titel": string,"verlust_grund"?: Database["public"]['Enums']["verlust_grund"] | null,"wahrscheinlichkeit"?: number | null,"wert_cents"?: number | null,"zustaendig_id"?: string | null
                  }
                  Update: {
                    "abgeschlossen_am"?: string | null,"aktualisiert_am"?: string,"beschreibung"?: string | null,"besichtigung_am"?: string | null,"betrieb_id"?: string,"eingegangen_am"?: string,"erstellt_am"?: string,"id"?: string,"kontakt_email"?: string | null,"kontakt_name"?: string | null,"kontakt_telefon"?: string | null,"kunde_id"?: string | null,"objekt_id"?: string | null,"ort"?: string | null,"quelle"?: Database["public"]['Enums']["anfrage_quelle"],"rang"?: number,"status"?: Database["public"]['Enums']["anfrage_status"],"titel"?: string,"verlust_grund"?: Database["public"]['Enums']["verlust_grund"] | null,"wahrscheinlichkeit"?: number | null,"wert_cents"?: number | null,"zustaendig_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "anfragen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "anfragen_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "anfragen_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "anfragen_zustaendig_id_betrieb_id_fkey"
      columns: ["zustaendig_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"angebot_positionen": {
                  Row: {
                    "alternativ": boolean,"angebot_id": string,"art": Database["public"]['Enums']["position_art"],"aufschlag_prozent": number | null,"betrieb_id": string,"einheit": string,"einzelpreis_cents": number,"ek_cents": number | null,"eltern_id": string | null,"gesamt_cents": number | null,"id": string,"katalog_id": string | null,"kurztext": string,"langtext": string | null,"leistungsart": Database["public"]['Enums']["leistungsart"],"menge": number,"minuten": number | null,"optional": boolean,"rabatt_prozent": number,"sortierung": number,"ust_satz": number
                  }
                  ComputedFields: never
                  Insert: {
                    "alternativ"?: boolean,"angebot_id": string,"art"?: Database["public"]['Enums']["position_art"],"aufschlag_prozent"?: number | null,"betrieb_id"?: string,"einheit"?: string,"einzelpreis_cents"?: number,"ek_cents"?: number | null,"eltern_id"?: string | null,"gesamt_cents"?: never,"id"?: string,"katalog_id"?: string | null,"kurztext"?: string,"langtext"?: string | null,"leistungsart"?: Database["public"]['Enums']["leistungsart"],"menge"?: number,"minuten"?: number | null,"optional"?: boolean,"rabatt_prozent"?: number,"sortierung"?: number,"ust_satz"?: number
                  }
                  Update: {
                    "alternativ"?: boolean,"angebot_id"?: string,"art"?: Database["public"]['Enums']["position_art"],"aufschlag_prozent"?: number | null,"betrieb_id"?: string,"einheit"?: string,"einzelpreis_cents"?: number,"ek_cents"?: number | null,"eltern_id"?: string | null,"gesamt_cents"?: never,"id"?: string,"katalog_id"?: string | null,"kurztext"?: string,"langtext"?: string | null,"leistungsart"?: Database["public"]['Enums']["leistungsart"],"menge"?: number,"minuten"?: number | null,"optional"?: boolean,"rabatt_prozent"?: number,"sortierung"?: number,"ust_satz"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "angebot_positionen_angebot_id_betrieb_id_fkey"
      columns: ["angebot_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebote"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "angebot_positionen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "angebot_positionen_eltern_id_betrieb_id_fkey"
      columns: ["eltern_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebot_positionen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "angebot_positionen_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"angebot_vorlagen": {
                  Row: {
                    "aktualisiert_am": string,"beschreibung": string | null,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"nachtext": string | null,"netto_cents": number,"positionen": NonNullable<Json>,"rabatt_prozent": number,"titel": string,"vortext": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"nachtext"?: string | null,"netto_cents"?: number,"positionen"?: NonNullable<Json>,"rabatt_prozent"?: number,"titel": string,"vortext"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"nachtext"?: string | null,"netto_cents"?: number,"positionen"?: NonNullable<Json>,"rabatt_prozent"?: number,"titel"?: string,"vortext"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "angebot_vorlagen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "angebot_vorlagen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"angebote": {
                  Row: {
                    "abgelehnt_am": string | null,"aktualisiert_am": string,"anfrage_id": string | null,"angenommen_am": string | null,"archiviert_am": string | null,"auftrag_id": string | null,"betrieb_id": string,"brutto_cents": number,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"gueltig_bis": string | null,"id": string,"kunde_id": string,"nachtext": string | null,"netto_cents": number,"nummer": string | null,"objekt_id": string | null,"rabatt_cents": number,"rabatt_prozent": number,"status": Database["public"]['Enums']["angebot_status"],"titel": string,"typ": Database["public"]['Enums']["angebot_typ"],"unterschrift_bild": string | null,"unterschrift_name": string | null,"ust_cents": number,"versendet_am": string | null,"vortext": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abgelehnt_am"?: string | null,"aktualisiert_am"?: string,"anfrage_id"?: string | null,"angenommen_am"?: string | null,"archiviert_am"?: string | null,"auftrag_id"?: string | null,"betrieb_id"?: string,"brutto_cents"?: number,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"gueltig_bis"?: string | null,"id"?: string,"kunde_id": string,"nachtext"?: string | null,"netto_cents"?: number,"nummer"?: string | null,"objekt_id"?: string | null,"rabatt_cents"?: number,"rabatt_prozent"?: number,"status"?: Database["public"]['Enums']["angebot_status"],"titel": string,"typ"?: Database["public"]['Enums']["angebot_typ"],"unterschrift_bild"?: string | null,"unterschrift_name"?: string | null,"ust_cents"?: number,"versendet_am"?: string | null,"vortext"?: string | null
                  }
                  Update: {
                    "abgelehnt_am"?: string | null,"aktualisiert_am"?: string,"anfrage_id"?: string | null,"angenommen_am"?: string | null,"archiviert_am"?: string | null,"auftrag_id"?: string | null,"betrieb_id"?: string,"brutto_cents"?: number,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"gueltig_bis"?: string | null,"id"?: string,"kunde_id"?: string,"nachtext"?: string | null,"netto_cents"?: number,"nummer"?: string | null,"objekt_id"?: string | null,"rabatt_cents"?: number,"rabatt_prozent"?: number,"status"?: Database["public"]['Enums']["angebot_status"],"titel"?: string,"typ"?: Database["public"]['Enums']["angebot_typ"],"unterschrift_bild"?: string | null,"unterschrift_name"?: string | null,"ust_cents"?: number,"versendet_am"?: string | null,"vortext"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "angebote_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "angebote_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "angebote_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "angebote_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "angebote_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "angebote_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"anlagen": {
                  Row: {
                    "aktualisiert_am": string,"baujahr": number | null,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"hersteller": string | null,"id": string,"kunde_id": string,"notiz": string | null,"objekt_id": string | null,"seriennummer": string | null,"standort": string | null,"typ": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"baujahr"?: number | null,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"hersteller"?: string | null,"id"?: string,"kunde_id": string,"notiz"?: string | null,"objekt_id"?: string | null,"seriennummer"?: string | null,"standort"?: string | null,"typ"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"baujahr"?: number | null,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"hersteller"?: string | null,"id"?: string,"kunde_id"?: string,"notiz"?: string | null,"objekt_id"?: string | null,"seriennummer"?: string | null,"standort"?: string | null,"typ"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "anlagen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "anlagen_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "anlagen_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"aufgaben": {
                  Row: {
                    "aktualisiert_am": string,"anfrage_id": string | null,"angebot_id": string | null,"art": string,"auftrag_id": string | null,"betrieb_id": string,"erledigt_am": string | null,"erstellt_am": string,"faellig_am": string,"id": string,"kunde_id": string | null,"notiz": string | null,"rechnung_id": string | null,"titel": string,"wartungsvertrag_id": string | null,"zugewiesen_an": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"anfrage_id"?: string | null,"angebot_id"?: string | null,"art"?: string,"auftrag_id"?: string | null,"betrieb_id"?: string,"erledigt_am"?: string | null,"erstellt_am"?: string,"faellig_am"?: string,"id"?: string,"kunde_id"?: string | null,"notiz"?: string | null,"rechnung_id"?: string | null,"titel": string,"wartungsvertrag_id"?: string | null,"zugewiesen_an"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"anfrage_id"?: string | null,"angebot_id"?: string | null,"art"?: string,"auftrag_id"?: string | null,"betrieb_id"?: string,"erledigt_am"?: string | null,"erstellt_am"?: string,"faellig_am"?: string,"id"?: string,"kunde_id"?: string | null,"notiz"?: string | null,"rechnung_id"?: string | null,"titel"?: string,"wartungsvertrag_id"?: string | null,"zugewiesen_an"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "aufgaben_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufgaben_angebot_id_betrieb_id_fkey"
      columns: ["angebot_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebote"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufgaben_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufgaben_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "aufgaben_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufgaben_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufgaben_wartungsvertrag_id_betrieb_id_fkey"
      columns: ["wartungsvertrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "wartungsvertraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufgaben_zugewiesen_an_betrieb_id_fkey"
      columns: ["zugewiesen_an","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"aufmass_abzuege": {
                  Row: {
                    "anzahl": number,"art": string,"betrieb_id": string,"bezeichnung": string | null,"breite_m": number,"hoehe_m": number,"id": string,"raum_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anzahl"?: number,"art"?: string,"betrieb_id"?: string,"bezeichnung"?: string | null,"breite_m": number,"hoehe_m": number,"id"?: string,"raum_id": string
                  }
                  Update: {
                    "anzahl"?: number,"art"?: string,"betrieb_id"?: string,"bezeichnung"?: string | null,"breite_m"?: number,"hoehe_m"?: number,"id"?: string,"raum_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "aufmass_abzuege_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "aufmass_abzuege_raum_id_betrieb_id_fkey"
      columns: ["raum_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "aufmass_raeume"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"aufmass_raeume": {
                  Row: {
                    "aufmass_id": string,"betrieb_id": string,"bezeichnung": string,"breite_m": number,"hoehe_m": number,"id": string,"laenge_m": number,"notiz": string | null,"sortierung": number,"zusatz_decke_m2": number,"zusatz_wand_m2": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aufmass_id": string,"betrieb_id"?: string,"bezeichnung"?: string,"breite_m"?: number,"hoehe_m"?: number,"id"?: string,"laenge_m"?: number,"notiz"?: string | null,"sortierung"?: number,"zusatz_decke_m2"?: number,"zusatz_wand_m2"?: number
                  }
                  Update: {
                    "aufmass_id"?: string,"betrieb_id"?: string,"bezeichnung"?: string,"breite_m"?: number,"hoehe_m"?: number,"id"?: string,"laenge_m"?: number,"notiz"?: string | null,"sortierung"?: number,"zusatz_decke_m2"?: number,"zusatz_wand_m2"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "aufmass_raeume_aufmass_id_betrieb_id_fkey"
      columns: ["aufmass_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "aufmasse"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmass_raeume_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"aufmass_zeilen": {
                  Row: {
                    "anzahl": number,"betrieb_id": string,"einheit": string,"formel": string | null,"id": string,"katalog_id": string | null,"kurztext": string,"quelle": string,"raum_id": string,"sortierung": number
                  }
                  ComputedFields: never
                  Insert: {
                    "anzahl"?: number,"betrieb_id"?: string,"einheit"?: string,"formel"?: string | null,"id"?: string,"katalog_id"?: string | null,"kurztext": string,"quelle"?: string,"raum_id": string,"sortierung"?: number
                  }
                  Update: {
                    "anzahl"?: number,"betrieb_id"?: string,"einheit"?: string,"formel"?: string | null,"id"?: string,"katalog_id"?: string | null,"kurztext"?: string,"quelle"?: string,"raum_id"?: string,"sortierung"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "aufmass_zeilen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "aufmass_zeilen_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmass_zeilen_raum_id_betrieb_id_fkey"
      columns: ["raum_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "aufmass_raeume"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"aufmasse": {
                  Row: {
                    "aktualisiert_am": string,"anfrage_id": string | null,"angebot_id": string | null,"auftrag_id": string | null,"betrieb_id": string,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"kunde_id": string,"notiz": string | null,"objekt_id": string | null,"titel": string,"vob_uebermessen": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"anfrage_id"?: string | null,"angebot_id"?: string | null,"auftrag_id"?: string | null,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"kunde_id": string,"notiz"?: string | null,"objekt_id"?: string | null,"titel": string,"vob_uebermessen"?: boolean
                  }
                  Update: {
                    "aktualisiert_am"?: string,"anfrage_id"?: string | null,"angebot_id"?: string | null,"auftrag_id"?: string | null,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"kunde_id"?: string,"notiz"?: string | null,"objekt_id"?: string | null,"titel"?: string,"vob_uebermessen"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "aufmasse_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmasse_angebot_id_betrieb_id_fkey"
      columns: ["angebot_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebote"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmasse_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmasse_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "aufmasse_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmasse_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "aufmasse_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"auftraege": {
                  Row: {
                    "abgeschlossen_am": string | null,"abnahme_am": string | null,"aktualisiert_am": string,"anfrage_id": string | null,"archiviert_am": string | null,"beschreibung": string | null,"betrieb_id": string,"einbehalt_prozent": number,"ende_geplant": string | null,"erstellt_am": string,"felder": NonNullable<Json>,"gewaehrleistung_ende": string | null,"gewaehrleistung_grundlage": Database["public"]['Enums']["gewaehrleistung_grundlage"],"id": string,"kunde_id": string,"nummer": string | null,"objekt_id": string | null,"start_geplant": string | null,"status": Database["public"]['Enums']["auftrag_status"],"titel": string,"verantwortlich_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abgeschlossen_am"?: string | null,"abnahme_am"?: string | null,"aktualisiert_am"?: string,"anfrage_id"?: string | null,"archiviert_am"?: string | null,"beschreibung"?: string | null,"betrieb_id"?: string,"einbehalt_prozent"?: number,"ende_geplant"?: string | null,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"gewaehrleistung_ende"?: string | null,"gewaehrleistung_grundlage"?: Database["public"]['Enums']["gewaehrleistung_grundlage"],"id"?: string,"kunde_id": string,"nummer"?: string | null,"objekt_id"?: string | null,"start_geplant"?: string | null,"status"?: Database["public"]['Enums']["auftrag_status"],"titel": string,"verantwortlich_id"?: string | null
                  }
                  Update: {
                    "abgeschlossen_am"?: string | null,"abnahme_am"?: string | null,"aktualisiert_am"?: string,"anfrage_id"?: string | null,"archiviert_am"?: string | null,"beschreibung"?: string | null,"betrieb_id"?: string,"einbehalt_prozent"?: number,"ende_geplant"?: string | null,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"gewaehrleistung_ende"?: string | null,"gewaehrleistung_grundlage"?: Database["public"]['Enums']["gewaehrleistung_grundlage"],"id"?: string,"kunde_id"?: string,"nummer"?: string | null,"objekt_id"?: string | null,"start_geplant"?: string | null,"status"?: Database["public"]['Enums']["auftrag_status"],"titel"?: string,"verantwortlich_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "auftraege_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "auftraege_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "auftraege_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "auftraege_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "auftraege_verantwortlich_id_betrieb_id_fkey"
      columns: ["verantwortlich_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"bank_buchungen": {
                  Row: {
                    "betrag_cents": number,"betrieb_id": string,"datum": string,"erstellt_am": string,"iban": string | null,"id": string,"ignoriert": boolean,"name": string | null,"quelle": string,"referenz": string,"verwendungszweck": string | null,"zahlung_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "betrag_cents": number,"betrieb_id"?: string,"datum": string,"erstellt_am"?: string,"iban"?: string | null,"id"?: string,"ignoriert"?: boolean,"name"?: string | null,"quelle"?: string,"referenz": string,"verwendungszweck"?: string | null,"zahlung_id"?: string | null
                  }
                  Update: {
                    "betrag_cents"?: number,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"iban"?: string | null,"id"?: string,"ignoriert"?: boolean,"name"?: string | null,"quelle"?: string,"referenz"?: string,"verwendungszweck"?: string | null,"zahlung_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_buchungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_buchungen_zahlung_id_betrieb_id_fkey"
      columns: ["zahlung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "zahlungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"bautagebuch": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"betrieb_id": string,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"text": string,"wetter": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"text": string,"wetter"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"text"?: string,"wetter"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bautagebuch_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "bautagebuch_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bautagebuch_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"bestell_positionen": {
                  Row: {
                    "artikelnummer": string | null,"bestellung_id": string,"betrieb_id": string,"bezeichnung": string,"einheit": string,"ek_cents": number,"erstellt_am": string,"geliefert": number,"id": string,"katalog_id": string | null,"menge": number,"sortierung": number
                  }
                  ComputedFields: never
                  Insert: {
                    "artikelnummer"?: string | null,"bestellung_id": string,"betrieb_id"?: string,"bezeichnung": string,"einheit"?: string,"ek_cents"?: number,"erstellt_am"?: string,"geliefert"?: number,"id"?: string,"katalog_id"?: string | null,"menge": number,"sortierung"?: number
                  }
                  Update: {
                    "artikelnummer"?: string | null,"bestellung_id"?: string,"betrieb_id"?: string,"bezeichnung"?: string,"einheit"?: string,"ek_cents"?: number,"erstellt_am"?: string,"geliefert"?: number,"id"?: string,"katalog_id"?: string | null,"menge"?: number,"sortierung"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bestell_positionen_bestellung_id_betrieb_id_fkey"
      columns: ["bestellung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "bestellungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "bestell_positionen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bestell_positionen_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"bestellungen": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string | null,"bestellt_am": string | null,"betrieb_id": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"lieferant_id": string,"liefertermin": string | null,"notiz": string | null,"nummer": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string | null,"bestellt_am"?: string | null,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"lieferant_id": string,"liefertermin"?: string | null,"notiz"?: string | null,"nummer"?: string | null,"status"?: string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string | null,"bestellt_am"?: string | null,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"lieferant_id"?: string,"liefertermin"?: string | null,"notiz"?: string | null,"nummer"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bestellungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "bestellungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bestellungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "bestellungen_lieferant_fkey"
      columns: ["lieferant_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "lieferanten"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"betriebe": {
                  Row: {
                    "aktualisiert_am": string,"angebot_gueltig_tage": number,"angebot_nachtext": string | null,"angebot_vortext": string | null,"bank_name": string | null,"bewertung_google_url": string | null,"bic": string | null,"datev_berater_nr": string | null,"datev_mandant_nr": string | null,"email": string | null,"erstellt_am": string,"gewerke": (Database["public"]['Enums']["gewerk"])[],"handelsregister": string | null,"iban": string | null,"id": string,"inhaber": string | null,"kleinunternehmer": boolean,"kontenrahmen": string,"land": string,"logo_pfad": string | null,"mahngebuehren_cents": (number)[],"material_aufschlag_prozent": number,"name": string,"ort": string | null,"pilot_kohorte": string | null,"plz": string | null,"rechnung_nachtext": string | null,"rechnung_vortext": string | null,"skonto_prozent": number,"skonto_tage": number,"steuernummer": string | null,"strasse": string | null,"stundensatz_cents": number,"telefon": string | null,"ust_id": string | null,"website": string | null,"zahlungsziel_tage": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"angebot_gueltig_tage"?: number,"angebot_nachtext"?: string | null,"angebot_vortext"?: string | null,"bank_name"?: string | null,"bewertung_google_url"?: string | null,"bic"?: string | null,"datev_berater_nr"?: string | null,"datev_mandant_nr"?: string | null,"email"?: string | null,"erstellt_am"?: string,"gewerke"?: (Database["public"]['Enums']["gewerk"])[],"handelsregister"?: string | null,"iban"?: string | null,"id"?: string,"inhaber"?: string | null,"kleinunternehmer"?: boolean,"kontenrahmen"?: string,"land"?: string,"logo_pfad"?: string | null,"mahngebuehren_cents"?: (number)[],"material_aufschlag_prozent"?: number,"name": string,"ort"?: string | null,"pilot_kohorte"?: string | null,"plz"?: string | null,"rechnung_nachtext"?: string | null,"rechnung_vortext"?: string | null,"skonto_prozent"?: number,"skonto_tage"?: number,"steuernummer"?: string | null,"strasse"?: string | null,"stundensatz_cents"?: number,"telefon"?: string | null,"ust_id"?: string | null,"website"?: string | null,"zahlungsziel_tage"?: number
                  }
                  Update: {
                    "aktualisiert_am"?: string,"angebot_gueltig_tage"?: number,"angebot_nachtext"?: string | null,"angebot_vortext"?: string | null,"bank_name"?: string | null,"bewertung_google_url"?: string | null,"bic"?: string | null,"datev_berater_nr"?: string | null,"datev_mandant_nr"?: string | null,"email"?: string | null,"erstellt_am"?: string,"gewerke"?: (Database["public"]['Enums']["gewerk"])[],"handelsregister"?: string | null,"iban"?: string | null,"id"?: string,"inhaber"?: string | null,"kleinunternehmer"?: boolean,"kontenrahmen"?: string,"land"?: string,"logo_pfad"?: string | null,"mahngebuehren_cents"?: (number)[],"material_aufschlag_prozent"?: number,"name"?: string,"ort"?: string | null,"pilot_kohorte"?: string | null,"plz"?: string | null,"rechnung_nachtext"?: string | null,"rechnung_vortext"?: string | null,"skonto_prozent"?: number,"skonto_tage"?: number,"steuernummer"?: string | null,"strasse"?: string | null,"stundensatz_cents"?: number,"telefon"?: string | null,"ust_id"?: string | null,"website"?: string | null,"zahlungsziel_tage"?: number
                  }
                  Relationships: [
                    
                  ]
                },"bewertungen": {
                  Row: {
                    "abgegeben_am": string | null,"angefragt_am": string,"angefragt_von": string | null,"auftrag_id": string | null,"betrieb_id": string,"google_geklickt_am": string | null,"id": string,"kunde_id": string,"name": string | null,"sterne": number | null,"text": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abgegeben_am"?: string | null,"angefragt_am"?: string,"angefragt_von"?: string | null,"auftrag_id"?: string | null,"betrieb_id"?: string,"google_geklickt_am"?: string | null,"id"?: string,"kunde_id": string,"name"?: string | null,"sterne"?: number | null,"text"?: string | null
                  }
                  Update: {
                    "abgegeben_am"?: string | null,"angefragt_am"?: string,"angefragt_von"?: string | null,"auftrag_id"?: string | null,"betrieb_id"?: string,"google_geklickt_am"?: string | null,"id"?: string,"kunde_id"?: string,"name"?: string | null,"sterne"?: number | null,"text"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bewertungen_angefragt_von_betrieb_id_fkey"
      columns: ["angefragt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "bewertungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "bewertungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bewertungen_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"buchungen": {
                  Row: {
                    "anfrage_id": string | null,"beginn": string,"betrieb_id": string,"bezeichnung": string,"email": string | null,"ende": string,"erstellt_am": string,"id": string,"nachricht": string | null,"name": string,"ort": string | null,"plz": string | null,"status": string,"storniert_am": string | null,"storniert_von": string | null,"strasse": string | null,"telefon": string | null,"termin_id": string | null,"terminart_id": string | null,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anfrage_id"?: string | null,"beginn": string,"betrieb_id": string,"bezeichnung": string,"email"?: string | null,"ende": string,"erstellt_am"?: string,"id"?: string,"nachricht"?: string | null,"name": string,"ort"?: string | null,"plz"?: string | null,"status"?: string,"storniert_am"?: string | null,"storniert_von"?: string | null,"strasse"?: string | null,"telefon"?: string | null,"termin_id"?: string | null,"terminart_id"?: string | null,"token": string
                  }
                  Update: {
                    "anfrage_id"?: string | null,"beginn"?: string,"betrieb_id"?: string,"bezeichnung"?: string,"email"?: string | null,"ende"?: string,"erstellt_am"?: string,"id"?: string,"nachricht"?: string | null,"name"?: string,"ort"?: string | null,"plz"?: string | null,"status"?: string,"storniert_am"?: string | null,"storniert_von"?: string | null,"strasse"?: string | null,"telefon"?: string | null,"termin_id"?: string | null,"terminart_id"?: string | null,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "buchungen_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "buchungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "buchungen_termin_id_betrieb_id_fkey"
      columns: ["termin_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "termine"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "buchungen_terminart_id_betrieb_id_fkey"
      columns: ["terminart_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "terminarten"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"buchungsseiten": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"begruessung": string | null,"betrieb_id": string,"buero_mails_an": boolean,"erinnerung_stunden": number,"erstellt_am": string,"horizont_tage": number,"mails_an": boolean,"raster_minuten": number,"slug": string,"vorlauf_stunden": number,"zeiten": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"begruessung"?: string | null,"betrieb_id"?: string,"buero_mails_an"?: boolean,"erinnerung_stunden"?: number,"erstellt_am"?: string,"horizont_tage"?: number,"mails_an"?: boolean,"raster_minuten"?: number,"slug": string,"vorlauf_stunden"?: number,"zeiten"?: NonNullable<Json>
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"begruessung"?: string | null,"betrieb_id"?: string,"buero_mails_an"?: boolean,"erinnerung_stunden"?: number,"erstellt_am"?: string,"horizont_tage"?: number,"mails_an"?: boolean,"raster_minuten"?: number,"slug"?: string,"vorlauf_stunden"?: number,"zeiten"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "buchungsseiten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: true
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"dateien": {
                  Row: {
                    "betrieb_id": string,"bezug": string,"bezug_id": string,"erstellt_am": string,"erstellt_von": string | null,"groesse": number | null,"id": string,"mime": string | null,"name": string,"pfad": string
                  }
                  ComputedFields: never
                  Insert: {
                    "betrieb_id"?: string,"bezug": string,"bezug_id": string,"erstellt_am"?: string,"erstellt_von"?: string | null,"groesse"?: number | null,"id"?: string,"mime"?: string | null,"name": string,"pfad": string
                  }
                  Update: {
                    "betrieb_id"?: string,"bezug"?: string,"bezug_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"groesse"?: number | null,"id"?: string,"mime"?: string | null,"name"?: string,"pfad"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dateien_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dateien_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"eigene_felder": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"bereich": string,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"hilfe": string | null,"id": string,"optionen": NonNullable<Json>,"schluessel": string,"sortierung": number,"typ": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"bereich": string,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"hilfe"?: string | null,"id"?: string,"optionen"?: NonNullable<Json>,"schluessel": string,"sortierung"?: number,"typ"?: string
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"bereich"?: string,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"hilfe"?: string | null,"id"?: string,"optionen"?: NonNullable<Json>,"schluessel"?: string,"sortierung"?: number,"typ"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "eigene_felder_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"eingangsrechnungen": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string | null,"bestellung_id": string | null,"betrieb_id": string,"bezahlt_am": string | null,"brutto_cents": number,"erstellt_am": string,"erstellt_von": string | null,"faellig_am": string | null,"id": string,"kategorie": string,"kostenart": Database["public"]['Enums']["leistungsart"],"lieferant_id": string | null,"lieferant_name": string,"netto_cents": number,"notiz": string | null,"nummer": string | null,"rechnungsdatum": string,"status": string,"ust_cents": number,"ust_satz": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string | null,"bestellung_id"?: string | null,"betrieb_id"?: string,"bezahlt_am"?: string | null,"brutto_cents": number,"erstellt_am"?: string,"erstellt_von"?: string | null,"faellig_am"?: string | null,"id"?: string,"kategorie"?: string,"kostenart"?: Database["public"]['Enums']["leistungsart"],"lieferant_id"?: string | null,"lieferant_name"?: string,"netto_cents": number,"notiz"?: string | null,"nummer"?: string | null,"rechnungsdatum"?: string,"status"?: string,"ust_cents"?: number,"ust_satz"?: number
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string | null,"bestellung_id"?: string | null,"betrieb_id"?: string,"bezahlt_am"?: string | null,"brutto_cents"?: number,"erstellt_am"?: string,"erstellt_von"?: string | null,"faellig_am"?: string | null,"id"?: string,"kategorie"?: string,"kostenart"?: Database["public"]['Enums']["leistungsart"],"lieferant_id"?: string | null,"lieferant_name"?: string,"netto_cents"?: number,"notiz"?: string | null,"nummer"?: string | null,"rechnungsdatum"?: string,"status"?: string,"ust_cents"?: number,"ust_satz"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "eingangsrechnungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "eingangsrechnungen_bestellung_id_betrieb_id_fkey"
      columns: ["bestellung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "bestellungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "eingangsrechnungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "eingangsrechnungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "eingangsrechnungen_lieferant_id_betrieb_id_fkey"
      columns: ["lieferant_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "lieferanten"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"fahrzeuge": {
                  Row: {
                    "aktualisiert_am": string,"art": string,"betrieb_id": string,"erstellt_am": string,"id": string,"kennzeichen": string | null,"name": string,"notiz": string | null,"pruefung_bis": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"art"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"kennzeichen"?: string | null,"name": string,"notiz"?: string | null,"pruefung_bis"?: string | null,"status"?: string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"art"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"kennzeichen"?: string | null,"name"?: string,"notiz"?: string | null,"pruefung_bis"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fahrzeuge_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"gewaehrleistungen": {
                  Row: {
                    "abnahme_am": string,"aktualisiert_am": string,"betrieb_id": string,"erstellt_am": string,"frist_bis": string,"gegenstand": string,"grundlage": Database["public"]['Enums']["gewaehrleistung_grundlage"],"id": string,"kunde_id": string,"notiz": string | null,"objekt_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abnahme_am": string,"aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"frist_bis": string,"gegenstand": string,"grundlage"?: Database["public"]['Enums']["gewaehrleistung_grundlage"],"id"?: string,"kunde_id": string,"notiz"?: string | null,"objekt_id"?: string | null
                  }
                  Update: {
                    "abnahme_am"?: string,"aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"frist_bis"?: string,"gegenstand"?: string,"grundlage"?: Database["public"]['Enums']["gewaehrleistung_grundlage"],"id"?: string,"kunde_id"?: string,"notiz"?: string | null,"objekt_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "gewaehrleistungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gewaehrleistungen_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "gewaehrleistungen_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"katalog": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"aufschlag_prozent": number | null,"betrieb_id": string,"einheit": string,"ek_cents": number | null,"erstellt_am": string,"id": string,"kategorie": string | null,"kurztext": string,"langtext": string | null,"leistungsart": Database["public"]['Enums']["leistungsart"],"lieferant_artikelnummer": string | null,"lieferant_id": string | null,"minuten": number | null,"nummer": string | null,"preis_cents": number,"ust_satz": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"aufschlag_prozent"?: number | null,"betrieb_id"?: string,"einheit"?: string,"ek_cents"?: number | null,"erstellt_am"?: string,"id"?: string,"kategorie"?: string | null,"kurztext": string,"langtext"?: string | null,"leistungsart"?: Database["public"]['Enums']["leistungsart"],"lieferant_artikelnummer"?: string | null,"lieferant_id"?: string | null,"minuten"?: number | null,"nummer"?: string | null,"preis_cents"?: number,"ust_satz"?: number
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"aufschlag_prozent"?: number | null,"betrieb_id"?: string,"einheit"?: string,"ek_cents"?: number | null,"erstellt_am"?: string,"id"?: string,"kategorie"?: string | null,"kurztext"?: string,"langtext"?: string | null,"leistungsart"?: Database["public"]['Enums']["leistungsart"],"lieferant_artikelnummer"?: string | null,"lieferant_id"?: string | null,"minuten"?: number | null,"nummer"?: string | null,"preis_cents"?: number,"ust_satz"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "katalog_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "katalog_lieferant_id_betrieb_id_fkey"
      columns: ["lieferant_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "lieferanten"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"katalog_set_positionen": {
                  Row: {
                    "betrieb_id": string,"id": string,"katalog_id": string,"menge": number,"set_id": string,"sortierung": number
                  }
                  ComputedFields: never
                  Insert: {
                    "betrieb_id"?: string,"id"?: string,"katalog_id": string,"menge"?: number,"set_id": string,"sortierung"?: number
                  }
                  Update: {
                    "betrieb_id"?: string,"id"?: string,"katalog_id"?: string,"menge"?: number,"set_id"?: string,"sortierung"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "katalog_set_positionen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "katalog_set_positionen_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "katalog_set_positionen_set_id_betrieb_id_fkey"
      columns: ["set_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog_sets"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"katalog_sets": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"beschreibung": string | null,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"id": string,"kategorie": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"id"?: string,"kategorie"?: string | null
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"id"?: string,"kategorie"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "katalog_sets_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"kostenbuchungen": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"bestellung_id": string | null,"betrag_cents": number,"betrieb_id": string,"bezeichnung": string,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"kostenart": Database["public"]['Enums']["leistungsart"],"material_buchung_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"bestellung_id"?: string | null,"betrag_cents": number,"betrieb_id"?: string,"bezeichnung": string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"kostenart"?: Database["public"]['Enums']["leistungsart"],"material_buchung_id"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"bestellung_id"?: string | null,"betrag_cents"?: number,"betrieb_id"?: string,"bezeichnung"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"kostenart"?: Database["public"]['Enums']["leistungsart"],"material_buchung_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "kostenbuchungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "kostenbuchungen_bestellung_id_betrieb_id_fkey"
      columns: ["bestellung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "bestellungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "kostenbuchungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "kostenbuchungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "kostenbuchungen_material_buchung_id_betrieb_id_fkey"
      columns: ["material_buchung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "material_buchungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"kostensaetze": {
                  Row: {
                    "aktualisiert_am": string,"betrieb_id": string,"erstellt_am": string,"id": string,"kostensatz_cents": number,"mitarbeiter_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"kostensatz_cents": number,"mitarbeiter_id"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"kostensatz_cents"?: number,"mitarbeiter_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "kostensaetze_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "kostensaetze_mitarbeiter_id_betrieb_id_fkey"
      columns: ["mitarbeiter_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"kunden": {
                  Row: {
                    "aktualisiert_am": string,"anrede": string | null,"anzeigename": string | null,"archiviert_am": string | null,"art": string,"betrieb_id": string,"email": string | null,"erstellt_am": string,"felder": NonNullable<Json>,"firma": string | null,"id": string,"land": string,"leitweg_id": string | null,"mobil": string | null,"nachname": string | null,"notiz": string | null,"nummer": string | null,"ort": string | null,"plz": string | null,"quelle": Database["public"]['Enums']["anfrage_quelle"] | null,"reverse_charge": boolean,"strasse": string | null,"telefon": string | null,"ust_id": string | null,"vorname": string | null,"zahlungsziel_tage": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"anrede"?: string | null,"anzeigename"?: never,"archiviert_am"?: string | null,"art"?: string,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"firma"?: string | null,"id"?: string,"land"?: string,"leitweg_id"?: string | null,"mobil"?: string | null,"nachname"?: string | null,"notiz"?: string | null,"nummer"?: string | null,"ort"?: string | null,"plz"?: string | null,"quelle"?: Database["public"]['Enums']["anfrage_quelle"] | null,"reverse_charge"?: boolean,"strasse"?: string | null,"telefon"?: string | null,"ust_id"?: string | null,"vorname"?: string | null,"zahlungsziel_tage"?: number | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"anrede"?: string | null,"anzeigename"?: never,"archiviert_am"?: string | null,"art"?: string,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"firma"?: string | null,"id"?: string,"land"?: string,"leitweg_id"?: string | null,"mobil"?: string | null,"nachname"?: string | null,"notiz"?: string | null,"nummer"?: string | null,"ort"?: string | null,"plz"?: string | null,"quelle"?: Database["public"]['Enums']["anfrage_quelle"] | null,"reverse_charge"?: boolean,"strasse"?: string | null,"telefon"?: string | null,"ust_id"?: string | null,"vorname"?: string | null,"zahlungsziel_tage"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "kunden_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"lagerbestand": {
                  Row: {
                    "aktualisiert_am": string,"betrieb_id": string,"erstellt_am": string,"id": string,"katalog_id": string,"lagerort": string | null,"menge": number,"mindestmenge": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"katalog_id": string,"lagerort"?: string | null,"menge"?: number,"mindestmenge"?: number
                  }
                  Update: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"katalog_id"?: string,"lagerort"?: string | null,"menge"?: number,"mindestmenge"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "lagerbestand_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lagerbestand_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"lieferanten": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"ansprechpartner": string | null,"betrieb_id": string,"email": string | null,"erstellt_am": string,"id": string,"kundennummer": string | null,"name": string,"notiz": string | null,"ort": string | null,"plz": string | null,"strasse": string | null,"telefon": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"ansprechpartner"?: string | null,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"id"?: string,"kundennummer"?: string | null,"name": string,"notiz"?: string | null,"ort"?: string | null,"plz"?: string | null,"strasse"?: string | null,"telefon"?: string | null
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"ansprechpartner"?: string | null,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"id"?: string,"kundennummer"?: string | null,"name"?: string,"notiz"?: string | null,"ort"?: string | null,"plz"?: string | null,"strasse"?: string | null,"telefon"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lieferanten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"maengel": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"behoben_am": string | null,"beschreibung": string | null,"betrieb_id": string,"erstellt_am": string,"erstellt_von": string | null,"frist": string | null,"id": string,"titel": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"behoben_am"?: string | null,"beschreibung"?: string | null,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"frist"?: string | null,"id"?: string,"titel": string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"behoben_am"?: string | null,"beschreibung"?: string | null,"betrieb_id"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"frist"?: string | null,"id"?: string,"titel"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maengel_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "maengel_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maengel_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"mahnungen": {
                  Row: {
                    "betrieb_id": string,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"frist": string,"gebuehr_cents": number,"id": string,"offen_cents": number,"rechnung_id": string,"stufe": number,"text": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"frist": string,"gebuehr_cents"?: number,"id"?: string,"offen_cents": number,"rechnung_id": string,"stufe": number,"text"?: string | null
                  }
                  Update: {
                    "betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"frist"?: string,"gebuehr_cents"?: number,"id"?: string,"offen_cents"?: number,"rechnung_id"?: string,"stufe"?: number,"text"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mahnungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mahnungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mahnungen_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"mail_anhaenge": {
                  Row: {
                    "betrieb_id": string,"inhalt": string,"mail_id": string,"typ": string
                  }
                  ComputedFields: never
                  Insert: {
                    "betrieb_id": string,"inhalt": string,"mail_id": string,"typ": string
                  }
                  Update: {
                    "betrieb_id"?: string,"inhalt"?: string,"mail_id"?: string,"typ"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mail_anhaenge_mail_id_betrieb_id_fkey"
      columns: ["mail_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mails"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"mails": {
                  Row: {
                    "abgeholt_am": string | null,"absender_name": string,"an": string,"an_name": string | null,"anfrage_id": string | null,"angebot_id": string | null,"anhang_bytes": number | null,"anhang_name": string | null,"anlass": string | null,"antwort_an": string,"auftrag_id": string | null,"automatisch": boolean,"bestellung_id": string | null,"betreff": string,"betrieb_id": string,"buchung_id": string | null,"erstellt_am": string,"erstellt_von": string | null,"fehler": string | null,"gesendet_am": string | null,"id": string,"kunde_id": string | null,"lauf_id": string | null,"rechnung_id": string | null,"status": string,"stichtag": string | null,"termin_beginn": string | null,"termin_id": string | null,"text": string,"verfaellt_am": string | null,"versuche": number,"wartungsvertrag_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abgeholt_am"?: string | null,"absender_name": string,"an": string,"an_name"?: string | null,"anfrage_id"?: string | null,"angebot_id"?: string | null,"anhang_bytes"?: number | null,"anhang_name"?: string | null,"anlass"?: string | null,"antwort_an": string,"auftrag_id"?: string | null,"automatisch"?: boolean,"bestellung_id"?: string | null,"betreff": string,"betrieb_id": string,"buchung_id"?: string | null,"erstellt_am"?: string,"erstellt_von"?: string | null,"fehler"?: string | null,"gesendet_am"?: string | null,"id"?: string,"kunde_id"?: string | null,"lauf_id"?: string | null,"rechnung_id"?: string | null,"status"?: string,"stichtag"?: string | null,"termin_beginn"?: string | null,"termin_id"?: string | null,"text": string,"verfaellt_am"?: string | null,"versuche"?: number,"wartungsvertrag_id"?: string | null
                  }
                  Update: {
                    "abgeholt_am"?: string | null,"absender_name"?: string,"an"?: string,"an_name"?: string | null,"anfrage_id"?: string | null,"angebot_id"?: string | null,"anhang_bytes"?: number | null,"anhang_name"?: string | null,"anlass"?: string | null,"antwort_an"?: string,"auftrag_id"?: string | null,"automatisch"?: boolean,"bestellung_id"?: string | null,"betreff"?: string,"betrieb_id"?: string,"buchung_id"?: string | null,"erstellt_am"?: string,"erstellt_von"?: string | null,"fehler"?: string | null,"gesendet_am"?: string | null,"id"?: string,"kunde_id"?: string | null,"lauf_id"?: string | null,"rechnung_id"?: string | null,"status"?: string,"stichtag"?: string | null,"termin_beginn"?: string | null,"termin_id"?: string | null,"text"?: string,"verfaellt_am"?: string | null,"versuche"?: number,"wartungsvertrag_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mails_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_angebot_id_betrieb_id_fkey"
      columns: ["angebot_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebote"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_bestellung_id_betrieb_id_fkey"
      columns: ["bestellung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "bestellungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mails_buchung_fk"
      columns: ["buchung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "buchungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_termin_fk"
      columns: ["termin_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "termine"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "mails_wartung_fk"
      columns: ["wartungsvertrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "wartungsvertraege"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"material_buchungen": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"aus_lager": boolean,"betrieb_id": string,"bezeichnung": string,"datum": string,"einheit": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"katalog_id": string | null,"menge": number,"notiz": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"aus_lager"?: boolean,"betrieb_id"?: string,"bezeichnung": string,"datum"?: string,"einheit"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"katalog_id"?: string | null,"menge": number,"notiz"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"aus_lager"?: boolean,"betrieb_id"?: string,"bezeichnung"?: string,"datum"?: string,"einheit"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"katalog_id"?: string | null,"menge"?: number,"notiz"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_buchungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "material_buchungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "material_buchungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "material_buchungen_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"mitarbeiter": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"betrieb_id": string,"email": string | null,"erstellt_am": string,"farbe": string,"id": string,"nachname": string,"rolle": Database["public"]['Enums']["rolle"],"stundensatz_cents": number | null,"telefon": string | null,"user_id": string | null,"vorname": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"farbe"?: string,"id"?: string,"nachname"?: string,"rolle"?: Database["public"]['Enums']["rolle"],"stundensatz_cents"?: number | null,"telefon"?: string | null,"user_id"?: string | null,"vorname": string
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"farbe"?: string,"id"?: string,"nachname"?: string,"rolle"?: Database["public"]['Enums']["rolle"],"stundensatz_cents"?: number | null,"telefon"?: string | null,"user_id"?: string | null,"vorname"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mitarbeiter_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"mitarbeiter_einstellungen": {
                  Row: {
                    "aktualisiert_am": string,"betrieb_id": string,"dashboard": NonNullable<Json>,"mitarbeiter_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"dashboard"?: NonNullable<Json>,"mitarbeiter_id"?: string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"dashboard"?: NonNullable<Json>,"mitarbeiter_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mitarbeiter_einstellungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mitarbeiter_einstellungen_mitarbeiter_id_betrieb_id_fkey"
      columns: ["mitarbeiter_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"nummernkreise": {
                  Row: {
                    "art": string,"betrieb_id": string,"jahr": number | null,"mit_jahr": boolean,"naechste": number,"praefix": string,"stellen": number
                  }
                  ComputedFields: never
                  Insert: {
                    "art": string,"betrieb_id": string,"jahr"?: number | null,"mit_jahr"?: boolean,"naechste"?: number,"praefix": string,"stellen"?: number
                  }
                  Update: {
                    "art"?: string,"betrieb_id"?: string,"jahr"?: number | null,"mit_jahr"?: boolean,"naechste"?: number,"praefix"?: string,"stellen"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "nummernkreise_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"objekte": {
                  Row: {
                    "aktualisiert_am": string,"archiviert_am": string | null,"baujahr": number | null,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"felder": NonNullable<Json>,"id": string,"kunde_id": string,"notiz": string | null,"objekttyp": string | null,"ort": string | null,"plz": string | null,"strasse": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"archiviert_am"?: string | null,"baujahr"?: number | null,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"id"?: string,"kunde_id": string,"notiz"?: string | null,"objekttyp"?: string | null,"ort"?: string | null,"plz"?: string | null,"strasse"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"archiviert_am"?: string | null,"baujahr"?: number | null,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"id"?: string,"kunde_id"?: string,"notiz"?: string | null,"objekttyp"?: string | null,"ort"?: string | null,"plz"?: string | null,"strasse"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "objekte_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "objekte_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"portal_links": {
                  Row: {
                    "angebot_id": string | null,"aufrufe": number,"auftrag_id": string | null,"betrieb_id": string,"bewertung_id": string | null,"erstellt_am": string,"erstellt_von": string | null,"erstmals_geoeffnet_am": string | null,"gueltig_bis": string,"id": string,"projekt": boolean,"rechnung_id": string | null,"token": string,"widerrufen_am": string | null,"zuletzt_geoeffnet_am": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "angebot_id"?: string | null,"aufrufe"?: number,"auftrag_id"?: string | null,"betrieb_id"?: string,"bewertung_id"?: string | null,"erstellt_am"?: string,"erstellt_von"?: string | null,"erstmals_geoeffnet_am"?: string | null,"gueltig_bis"?: string,"id"?: string,"projekt"?: boolean,"rechnung_id"?: string | null,"token": string,"widerrufen_am"?: string | null,"zuletzt_geoeffnet_am"?: string | null
                  }
                  Update: {
                    "angebot_id"?: string | null,"aufrufe"?: number,"auftrag_id"?: string | null,"betrieb_id"?: string,"bewertung_id"?: string | null,"erstellt_am"?: string,"erstellt_von"?: string | null,"erstmals_geoeffnet_am"?: string | null,"gueltig_bis"?: string,"id"?: string,"projekt"?: boolean,"rechnung_id"?: string | null,"token"?: string,"widerrufen_am"?: string | null,"zuletzt_geoeffnet_am"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_links_angebot_id_betrieb_id_fkey"
      columns: ["angebot_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebote"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "portal_links_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "portal_links_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portal_links_bewertung_id_betrieb_id_fkey"
      columns: ["bewertung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "bewertungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "portal_links_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "portal_links_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"projektseiten": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"betrieb_id": string,"erstellt_am": string,"hinweis": string | null,"termine_zeigen": boolean,"unterlagen_zeigen": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"betrieb_id"?: string,"erstellt_am"?: string,"hinweis"?: string | null,"termine_zeigen"?: boolean,"unterlagen_zeigen"?: boolean
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"hinweis"?: string | null,"termine_zeigen"?: boolean,"unterlagen_zeigen"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "projektseiten_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "projektseiten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"protokoll": {
                  Row: {
                    "aktion": string,"alt": Json | null,"betrieb_id": string,"datensatz_id": string | null,"id": number,"neu": Json | null,"tabelle": string,"user_id": string | null,"zeit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktion": string,"alt"?: Json | null,"betrieb_id": string,"datensatz_id"?: string | null,"id"?: never,"neu"?: Json | null,"tabelle": string,"user_id"?: string | null,"zeit"?: string
                  }
                  Update: {
                    "aktion"?: string,"alt"?: Json | null,"betrieb_id"?: string,"datensatz_id"?: string | null,"id"?: never,"neu"?: Json | null,"tabelle"?: string,"user_id"?: string | null,"zeit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "protokoll_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"protokoll_vorlagen": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"beschreibung": string | null,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"felder": NonNullable<Json>,"gewerk": Database["public"]['Enums']["gewerk"] | null,"id": string,"mit_maengelliste": boolean,"sortierung": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"gewerk"?: Database["public"]['Enums']["gewerk"] | null,"id"?: string,"mit_maengelliste"?: boolean,"sortierung"?: number
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"felder"?: NonNullable<Json>,"gewerk"?: Database["public"]['Enums']["gewerk"] | null,"id"?: string,"mit_maengelliste"?: boolean,"sortierung"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "protokoll_vorlagen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"protokolle": {
                  Row: {
                    "abgeschlossen_am": string | null,"aktualisiert_am": string,"auftrag_id": string | null,"betrieb_id": string,"durchgefuehrt_am": string,"erstellt_am": string,"erstellt_von": string | null,"felder": NonNullable<Json>,"id": string,"kunde_id": string | null,"kunde_name": string | null,"kunde_unterschrift": string | null,"maengel": NonNullable<Json>,"mit_maengelliste": boolean,"monteur_name": string | null,"monteur_unterschrift": string | null,"objekt_id": string | null,"portal_sichtbar": boolean,"status": string,"titel": string,"vorlage_id": string | null,"werte": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "abgeschlossen_am"?: string | null,"aktualisiert_am"?: string,"auftrag_id"?: string | null,"betrieb_id"?: string,"durchgefuehrt_am"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"felder"?: NonNullable<Json>,"id"?: string,"kunde_id"?: string | null,"kunde_name"?: string | null,"kunde_unterschrift"?: string | null,"maengel"?: NonNullable<Json>,"mit_maengelliste"?: boolean,"monteur_name"?: string | null,"monteur_unterschrift"?: string | null,"objekt_id"?: string | null,"portal_sichtbar"?: boolean,"status"?: string,"titel": string,"vorlage_id"?: string | null,"werte"?: NonNullable<Json>
                  }
                  Update: {
                    "abgeschlossen_am"?: string | null,"aktualisiert_am"?: string,"auftrag_id"?: string | null,"betrieb_id"?: string,"durchgefuehrt_am"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"felder"?: NonNullable<Json>,"id"?: string,"kunde_id"?: string | null,"kunde_name"?: string | null,"kunde_unterschrift"?: string | null,"maengel"?: NonNullable<Json>,"mit_maengelliste"?: boolean,"monteur_name"?: string | null,"monteur_unterschrift"?: string | null,"objekt_id"?: string | null,"portal_sichtbar"?: boolean,"status"?: string,"titel"?: string,"vorlage_id"?: string | null,"werte"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "protokolle_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "protokolle_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "protokolle_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "protokolle_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "protokolle_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "protokolle_vorlage_id_betrieb_id_fkey"
      columns: ["vorlage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "protokoll_vorlagen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"rechnung_positionen": {
                  Row: {
                    "angebot_position_id": string | null,"art": Database["public"]['Enums']["position_art"],"betrieb_id": string,"einheit": string,"einzelpreis_cents": number,"eltern_id": string | null,"gesamt_cents": number | null,"id": string,"katalog_id": string | null,"kurztext": string,"langtext": string | null,"leistungsart": Database["public"]['Enums']["leistungsart"],"menge": number,"rabatt_prozent": number,"rechnung_id": string,"sortierung": number,"ust_satz": number
                  }
                  ComputedFields: never
                  Insert: {
                    "angebot_position_id"?: string | null,"art"?: Database["public"]['Enums']["position_art"],"betrieb_id"?: string,"einheit"?: string,"einzelpreis_cents"?: number,"eltern_id"?: string | null,"gesamt_cents"?: never,"id"?: string,"katalog_id"?: string | null,"kurztext"?: string,"langtext"?: string | null,"leistungsart"?: Database["public"]['Enums']["leistungsart"],"menge"?: number,"rabatt_prozent"?: number,"rechnung_id": string,"sortierung"?: number,"ust_satz"?: number
                  }
                  Update: {
                    "angebot_position_id"?: string | null,"art"?: Database["public"]['Enums']["position_art"],"betrieb_id"?: string,"einheit"?: string,"einzelpreis_cents"?: number,"eltern_id"?: string | null,"gesamt_cents"?: never,"id"?: string,"katalog_id"?: string | null,"kurztext"?: string,"langtext"?: string | null,"leistungsart"?: Database["public"]['Enums']["leistungsart"],"menge"?: number,"rabatt_prozent"?: number,"rechnung_id"?: string,"sortierung"?: number,"ust_satz"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "rechnung_positionen_angebot_position_id_betrieb_id_fkey"
      columns: ["angebot_position_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebot_positionen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnung_positionen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rechnung_positionen_eltern_id_betrieb_id_fkey"
      columns: ["eltern_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnung_positionen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnung_positionen_katalog_id_betrieb_id_fkey"
      columns: ["katalog_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "katalog"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnung_positionen_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"rechnungen": {
                  Row: {
                    "abschlaege_netto_cents": number,"abschlaege_ust_cents": number,"absender": Json | null,"aktualisiert_am": string,"auftrag_id": string | null,"bestellreferenz": string | null,"betrieb_id": string,"bezahlt_cents": number,"bezug_rechnung_id": string | null,"brutto_cents": number,"datum": string,"einbehalt_bezahlt_cents": number,"einbehalt_cents": number,"einbehalt_faellig_am": string | null,"einbehalt_prozent": number,"empfaenger": Json | null,"erstellt_am": string,"erstellt_von": string | null,"faellig_am": string | null,"festgeschrieben_am": string | null,"forderung_cents": number | null,"id": string,"kunde_id": string,"leistung_bis": string | null,"leistung_von": string | null,"leitweg_id": string | null,"letzte_mahnung_am": string | null,"lohnanteil_zeigen": boolean | null,"mahnstufe": number,"nachtext": string | null,"netto_cents": number,"nummer": string | null,"reverse_charge": boolean,"skonto_bis": string | null,"skonto_prozent": number | null,"skonto_tage": number | null,"status": Database["public"]['Enums']["rechnung_status"],"storno_von_id": string | null,"titel": string,"typ": Database["public"]['Enums']["rechnung_typ"],"ust_cents": number,"vortext": string | null,"zahlungsziel_tage": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abschlaege_netto_cents"?: number,"abschlaege_ust_cents"?: number,"absender"?: Json | null,"aktualisiert_am"?: string,"auftrag_id"?: string | null,"bestellreferenz"?: string | null,"betrieb_id"?: string,"bezahlt_cents"?: number,"bezug_rechnung_id"?: string | null,"brutto_cents"?: number,"datum"?: string,"einbehalt_bezahlt_cents"?: number,"einbehalt_cents"?: number,"einbehalt_faellig_am"?: string | null,"einbehalt_prozent"?: number,"empfaenger"?: Json | null,"erstellt_am"?: string,"erstellt_von"?: string | null,"faellig_am"?: string | null,"festgeschrieben_am"?: string | null,"forderung_cents"?: never,"id"?: string,"kunde_id": string,"leistung_bis"?: string | null,"leistung_von"?: string | null,"leitweg_id"?: string | null,"letzte_mahnung_am"?: string | null,"lohnanteil_zeigen"?: boolean | null,"mahnstufe"?: number,"nachtext"?: string | null,"netto_cents"?: number,"nummer"?: string | null,"reverse_charge"?: boolean,"skonto_bis"?: string | null,"skonto_prozent"?: number | null,"skonto_tage"?: number | null,"status"?: Database["public"]['Enums']["rechnung_status"],"storno_von_id"?: string | null,"titel"?: string,"typ"?: Database["public"]['Enums']["rechnung_typ"],"ust_cents"?: number,"vortext"?: string | null,"zahlungsziel_tage"?: number | null
                  }
                  Update: {
                    "abschlaege_netto_cents"?: number,"abschlaege_ust_cents"?: number,"absender"?: Json | null,"aktualisiert_am"?: string,"auftrag_id"?: string | null,"bestellreferenz"?: string | null,"betrieb_id"?: string,"bezahlt_cents"?: number,"bezug_rechnung_id"?: string | null,"brutto_cents"?: number,"datum"?: string,"einbehalt_bezahlt_cents"?: number,"einbehalt_cents"?: number,"einbehalt_faellig_am"?: string | null,"einbehalt_prozent"?: number,"empfaenger"?: Json | null,"erstellt_am"?: string,"erstellt_von"?: string | null,"faellig_am"?: string | null,"festgeschrieben_am"?: string | null,"forderung_cents"?: never,"id"?: string,"kunde_id"?: string,"leistung_bis"?: string | null,"leistung_von"?: string | null,"leitweg_id"?: string | null,"letzte_mahnung_am"?: string | null,"lohnanteil_zeigen"?: boolean | null,"mahnstufe"?: number,"nachtext"?: string | null,"netto_cents"?: number,"nummer"?: string | null,"reverse_charge"?: boolean,"skonto_bis"?: string | null,"skonto_prozent"?: number | null,"skonto_tage"?: number | null,"status"?: Database["public"]['Enums']["rechnung_status"],"storno_von_id"?: string | null,"titel"?: string,"typ"?: Database["public"]['Enums']["rechnung_typ"],"ust_cents"?: number,"vortext"?: string | null,"zahlungsziel_tage"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "rechnungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "rechnungen_bezug_rechnung_id_betrieb_id_fkey"
      columns: ["bezug_rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnungen_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "rechnungen_storno_von_id_betrieb_id_fkey"
      columns: ["storno_von_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"regel_entscheidungen": {
                  Row: {
                    "art": string,"betrieb_id": string,"bezug_id": string,"entscheidung": string,"entschieden_am": string,"entschieden_von": string | null,"id": string,"stichtag": string
                  }
                  ComputedFields: never
                  Insert: {
                    "art": string,"betrieb_id"?: string,"bezug_id": string,"entscheidung": string,"entschieden_am"?: string,"entschieden_von"?: string | null,"id"?: string,"stichtag": string
                  }
                  Update: {
                    "art"?: string,"betrieb_id"?: string,"bezug_id"?: string,"entscheidung"?: string,"entschieden_am"?: string,"entschieden_von"?: string | null,"id"?: string,"stichtag"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "regel_entscheidungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "regel_entscheidungen_entschieden_von_betrieb_id_fkey"
      columns: ["entschieden_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"regeln": {
                  Row: {
                    "aktualisiert_am": string,"art": string,"betrieb_id": string,"id": string,"modus": string,"tage": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"art": string,"betrieb_id"?: string,"id"?: string,"modus"?: string,"tage": number
                  }
                  Update: {
                    "aktualisiert_am"?: string,"art"?: string,"betrieb_id"?: string,"id"?: string,"modus"?: string,"tage"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "regeln_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"subunternehmer": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"ansprechpartner": string | null,"betrieb_id": string,"email": string | null,"erstellt_am": string,"gewerk": string | null,"id": string,"name": string,"notiz": string | null,"ort": string | null,"plz": string | null,"steuernummer": string | null,"strasse": string | null,"stundensatz_cents": number | null,"telefon": string | null,"ust_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"ansprechpartner"?: string | null,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"gewerk"?: string | null,"id"?: string,"name": string,"notiz"?: string | null,"ort"?: string | null,"plz"?: string | null,"steuernummer"?: string | null,"strasse"?: string | null,"stundensatz_cents"?: number | null,"telefon"?: string | null,"ust_id"?: string | null
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"ansprechpartner"?: string | null,"betrieb_id"?: string,"email"?: string | null,"erstellt_am"?: string,"gewerk"?: string | null,"id"?: string,"name"?: string,"notiz"?: string | null,"ort"?: string | null,"plz"?: string | null,"steuernummer"?: string | null,"strasse"?: string | null,"stundensatz_cents"?: number | null,"telefon"?: string | null,"ust_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "subunternehmer_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"subunternehmer_einsaetze": {
                  Row: {
                    "aktualisiert_am": string,"auftrag_id": string,"betrieb_id": string,"bezeichnung": string,"erstellt_am": string,"id": string,"ist_cents": number,"notiz": string | null,"soll_cents": number,"status": string,"stunden_ist": number | null,"stunden_soll": number | null,"subunternehmer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"auftrag_id": string,"betrieb_id"?: string,"bezeichnung": string,"erstellt_am"?: string,"id"?: string,"ist_cents"?: number,"notiz"?: string | null,"soll_cents"?: number,"status"?: string,"stunden_ist"?: number | null,"stunden_soll"?: number | null,"subunternehmer_id": string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"auftrag_id"?: string,"betrieb_id"?: string,"bezeichnung"?: string,"erstellt_am"?: string,"id"?: string,"ist_cents"?: number,"notiz"?: string | null,"soll_cents"?: number,"status"?: string,"stunden_ist"?: number | null,"stunden_soll"?: number | null,"subunternehmer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subunternehmer_einsaetze_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "subunternehmer_einsaetze_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subunternehmer_einsaetze_sub_fkey"
      columns: ["subunternehmer_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "subunternehmer"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"subunternehmer_nachweise": {
                  Row: {
                    "aktualisiert_am": string,"art": string,"ausgestellt_am": string | null,"betrieb_id": string,"bezeichnung": string | null,"erstellt_am": string,"gueltig_bis": string | null,"id": string,"notiz": string | null,"subunternehmer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"art": string,"ausgestellt_am"?: string | null,"betrieb_id"?: string,"bezeichnung"?: string | null,"erstellt_am"?: string,"gueltig_bis"?: string | null,"id"?: string,"notiz"?: string | null,"subunternehmer_id": string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"art"?: string,"ausgestellt_am"?: string | null,"betrieb_id"?: string,"bezeichnung"?: string | null,"erstellt_am"?: string,"gueltig_bis"?: string | null,"id"?: string,"notiz"?: string | null,"subunternehmer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subunternehmer_nachweise_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subunternehmer_nachweise_subunternehmer_id_betrieb_id_fkey"
      columns: ["subunternehmer_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "subunternehmer"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"tagesberichte": {
                  Row: {
                    "abgeschlossen_am": string | null,"aktualisiert_am": string,"arbeiten": string | null,"auftrag_id": string,"bemerkung": string | null,"betrieb_id": string,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"inhalt": Json | null,"kunde_name": string | null,"kunde_unterschrift": string | null,"monteur_name": string | null,"monteur_unterschrift": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "abgeschlossen_am"?: string | null,"aktualisiert_am"?: string,"arbeiten"?: string | null,"auftrag_id": string,"bemerkung"?: string | null,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"inhalt"?: Json | null,"kunde_name"?: string | null,"kunde_unterschrift"?: string | null,"monteur_name"?: string | null,"monteur_unterschrift"?: string | null,"status"?: string
                  }
                  Update: {
                    "abgeschlossen_am"?: string | null,"aktualisiert_am"?: string,"arbeiten"?: string | null,"auftrag_id"?: string,"bemerkung"?: string | null,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"inhalt"?: Json | null,"kunde_name"?: string | null,"kunde_unterschrift"?: string | null,"monteur_name"?: string | null,"monteur_unterschrift"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tagesberichte_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "tagesberichte_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tagesberichte_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"tagesrouten": {
                  Row: {
                    "aktualisiert_am": string,"betrieb_id": string,"datum": string,"erstellt_am": string,"id": string,"mitarbeiter_id": string,"reihenfolge": (string)[],"start_adresse": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"datum": string,"erstellt_am"?: string,"id"?: string,"mitarbeiter_id": string,"reihenfolge"?: (string)[],"start_adresse"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"id"?: string,"mitarbeiter_id"?: string,"reihenfolge"?: (string)[],"start_adresse"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tagesrouten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tagesrouten_mitarbeiter_id_betrieb_id_fkey"
      columns: ["mitarbeiter_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"termin_mitarbeiter": {
                  Row: {
                    "betrieb_id": string,"mitarbeiter_id": string,"termin_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "betrieb_id"?: string,"mitarbeiter_id": string,"termin_id": string
                  }
                  Update: {
                    "betrieb_id"?: string,"mitarbeiter_id"?: string,"termin_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "termin_mitarbeiter_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "termin_mitarbeiter_mitarbeiter_id_betrieb_id_fkey"
      columns: ["mitarbeiter_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "termin_mitarbeiter_termin_id_betrieb_id_fkey"
      columns: ["termin_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "termine"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"terminarten": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"anfrage_anlegen": boolean,"art": Database["public"]['Enums']["termin_art"],"beschreibung": string | null,"betrieb_id": string,"bezeichnung": string,"dauer_minuten": number,"erstellt_am": string,"id": string,"mitarbeiter_id": string,"puffer_minuten": number,"sortierung": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"anfrage_anlegen"?: boolean,"art"?: Database["public"]['Enums']["termin_art"],"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung": string,"dauer_minuten"?: number,"erstellt_am"?: string,"id"?: string,"mitarbeiter_id": string,"puffer_minuten"?: number,"sortierung"?: number
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"anfrage_anlegen"?: boolean,"art"?: Database["public"]['Enums']["termin_art"],"beschreibung"?: string | null,"betrieb_id"?: string,"bezeichnung"?: string,"dauer_minuten"?: number,"erstellt_am"?: string,"id"?: string,"mitarbeiter_id"?: string,"puffer_minuten"?: number,"sortierung"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "terminarten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "terminarten_mitarbeiter_id_betrieb_id_fkey"
      columns: ["mitarbeiter_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"termine": {
                  Row: {
                    "aktualisiert_am": string,"anfrage_id": string | null,"art": Database["public"]['Enums']["termin_art"],"auftrag_id": string | null,"beginn": string,"betrieb_id": string,"ende": string,"erinnerung_stunden": number | null,"erstellt_am": string,"fahrzeug_id": string | null,"ganztaegig": boolean,"id": string,"kunde_id": string | null,"notiz": string | null,"ort": string | null,"titel": string,"wartungsvertrag_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"anfrage_id"?: string | null,"art"?: Database["public"]['Enums']["termin_art"],"auftrag_id"?: string | null,"beginn": string,"betrieb_id"?: string,"ende": string,"erinnerung_stunden"?: number | null,"erstellt_am"?: string,"fahrzeug_id"?: string | null,"ganztaegig"?: boolean,"id"?: string,"kunde_id"?: string | null,"notiz"?: string | null,"ort"?: string | null,"titel": string,"wartungsvertrag_id"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"anfrage_id"?: string | null,"art"?: Database["public"]['Enums']["termin_art"],"auftrag_id"?: string | null,"beginn"?: string,"betrieb_id"?: string,"ende"?: string,"erinnerung_stunden"?: number | null,"erstellt_am"?: string,"fahrzeug_id"?: string | null,"ganztaegig"?: boolean,"id"?: string,"kunde_id"?: string | null,"notiz"?: string | null,"ort"?: string | null,"titel"?: string,"wartungsvertrag_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "termine_anfrage_id_betrieb_id_fkey"
      columns: ["anfrage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anfragen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "termine_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "termine_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "termine_fahrzeug_id_betrieb_id_fkey"
      columns: ["fahrzeug_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "fahrzeuge"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "termine_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "termine_wartungsvertrag_id_betrieb_id_fkey"
      columns: ["wartungsvertrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "wartungsvertraege"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"textbausteine": {
                  Row: {
                    "aktualisiert_am": string,"art": string,"beleg": string,"betrieb_id": string,"erstellt_am": string,"id": string,"sortierung": number,"text": string,"titel": string
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"art": string,"beleg"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"sortierung"?: number,"text": string,"titel": string
                  }
                  Update: {
                    "aktualisiert_am"?: string,"art"?: string,"beleg"?: string,"betrieb_id"?: string,"erstellt_am"?: string,"id"?: string,"sortierung"?: number,"text"?: string,"titel"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "textbausteine_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    }
                  ]
                },"wartungen": {
                  Row: {
                    "auftrag_id": string | null,"betrieb_id": string,"datum": string,"durchgefuehrt_von": string | null,"erstellt_am": string,"id": string,"notiz": string | null,"protokoll_id": string | null,"termin_id": string | null,"vertrag_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auftrag_id"?: string | null,"betrieb_id"?: string,"datum"?: string,"durchgefuehrt_von"?: string | null,"erstellt_am"?: string,"id"?: string,"notiz"?: string | null,"protokoll_id"?: string | null,"termin_id"?: string | null,"vertrag_id": string
                  }
                  Update: {
                    "auftrag_id"?: string | null,"betrieb_id"?: string,"datum"?: string,"durchgefuehrt_von"?: string | null,"erstellt_am"?: string,"id"?: string,"notiz"?: string | null,"protokoll_id"?: string | null,"termin_id"?: string | null,"vertrag_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wartungen_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "wartungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wartungen_durchgefuehrt_von_betrieb_id_fkey"
      columns: ["durchgefuehrt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "wartungen_protokoll_id_betrieb_id_fkey"
      columns: ["protokoll_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "protokolle"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "wartungen_termin_id_betrieb_id_fkey"
      columns: ["termin_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "termine"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "wartungen_vertrag_id_betrieb_id_fkey"
      columns: ["vertrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "wartungsvertraege"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"wartungsvertraege": {
                  Row: {
                    "aktiv": boolean,"aktualisiert_am": string,"anlage_id": string | null,"beginn": string,"betrieb_id": string,"bezeichnung": string,"ende": string | null,"erinnerung_per_mail": boolean,"erstellt_am": string,"id": string,"intervall_monate": number,"kunde_id": string,"naechste_faelligkeit": string,"notiz": string | null,"objekt_id": string | null,"preis_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"anlage_id"?: string | null,"beginn"?: string,"betrieb_id"?: string,"bezeichnung": string,"ende"?: string | null,"erinnerung_per_mail"?: boolean,"erstellt_am"?: string,"id"?: string,"intervall_monate"?: number,"kunde_id": string,"naechste_faelligkeit": string,"notiz"?: string | null,"objekt_id"?: string | null,"preis_cents"?: number
                  }
                  Update: {
                    "aktiv"?: boolean,"aktualisiert_am"?: string,"anlage_id"?: string | null,"beginn"?: string,"betrieb_id"?: string,"bezeichnung"?: string,"ende"?: string | null,"erinnerung_per_mail"?: boolean,"erstellt_am"?: string,"id"?: string,"intervall_monate"?: number,"kunde_id"?: string,"naechste_faelligkeit"?: string,"notiz"?: string | null,"objekt_id"?: string | null,"preis_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "wartungsvertraege_anlage_id_betrieb_id_fkey"
      columns: ["anlage_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "anlagen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "wartungsvertraege_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "wartungsvertraege_kunde_id_betrieb_id_fkey"
      columns: ["kunde_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "kunden"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "wartungsvertraege_objekt_id_betrieb_id_fkey"
      columns: ["objekt_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "objekte"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"zahlungen": {
                  Row: {
                    "art": string,"betrag_cents": number,"betrieb_id": string,"datum": string,"erstellt_am": string,"erstellt_von": string | null,"id": string,"notiz": string | null,"rechnung_id": string,"referenz": string | null,"verrechnung_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "art"?: string,"betrag_cents": number,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"notiz"?: string | null,"rechnung_id": string,"referenz"?: string | null,"verrechnung_id"?: string | null
                  }
                  Update: {
                    "art"?: string,"betrag_cents"?: number,"betrieb_id"?: string,"datum"?: string,"erstellt_am"?: string,"erstellt_von"?: string | null,"id"?: string,"notiz"?: string | null,"rechnung_id"?: string,"referenz"?: string | null,"verrechnung_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "zahlungen_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "zahlungen_erstellt_von_betrieb_id_fkey"
      columns: ["erstellt_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "zahlungen_rechnung_id_betrieb_id_fkey"
      columns: ["rechnung_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "rechnungen"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                },"zeiten": {
                  Row: {
                    "aktualisiert_am": string,"angebot_position_id": string | null,"auftrag_id": string | null,"beginn": string,"betrieb_id": string,"ende": string | null,"erstellt_am": string,"freigegeben_am": string | null,"freigegeben_von": string | null,"id": string,"minuten": number | null,"mitarbeiter_id": string,"notiz": string | null,"pause_minuten": number,"status": string,"taetigkeit": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aktualisiert_am"?: string,"angebot_position_id"?: string | null,"auftrag_id"?: string | null,"beginn"?: string,"betrieb_id"?: string,"ende"?: string | null,"erstellt_am"?: string,"freigegeben_am"?: string | null,"freigegeben_von"?: string | null,"id"?: string,"minuten"?: never,"mitarbeiter_id"?: string,"notiz"?: string | null,"pause_minuten"?: number,"status"?: string,"taetigkeit"?: string | null
                  }
                  Update: {
                    "aktualisiert_am"?: string,"angebot_position_id"?: string | null,"auftrag_id"?: string | null,"beginn"?: string,"betrieb_id"?: string,"ende"?: string | null,"erstellt_am"?: string,"freigegeben_am"?: string | null,"freigegeben_von"?: string | null,"id"?: string,"minuten"?: never,"mitarbeiter_id"?: string,"notiz"?: string | null,"pause_minuten"?: number,"status"?: string,"taetigkeit"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "zeiten_angebot_position_id_betrieb_id_fkey"
      columns: ["angebot_position_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "angebot_positionen"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "zeiten_auftrag_id_betrieb_id_fkey"
      columns: ["auftrag_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "auftraege"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "zeiten_betrieb_id_fkey"
      columns: ["betrieb_id"]
isOneToOne: false
      referencedRelation: "betriebe"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "zeiten_freigegeben_von_betrieb_id_fkey"
      columns: ["freigegeben_von","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    },{
      foreignKeyName: "zeiten_mitarbeiter_fkey"
      columns: ["mitarbeiter_id","betrieb_id"]
isOneToOne: false
      referencedRelation: "mitarbeiter"
      referencedColumns: ["id","betrieb_id"]
    }
                  ]
                }
          }
          Views: {
            "gewaehrleistung_uebersicht": {
                  Row: {
                    "abnahme_am": string | null,"auftrag_id": string | null,"auftrag_nummer": string | null,"betrieb_id": string | null,"frist_bis": string | null,"gegenstand": string | null,"grundlage": Database["public"]['Enums']["gewaehrleistung_grundlage"] | null,"id": string | null,"kunde_id": string | null,"kunde_name": string | null,"maengel_offen": number | null,"notiz": string | null,"objekt_id": string | null,"quelle": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "abschlussbericht_freigeben":
{ Args: { "p_auftrag_id": string }; Returns: string
                           },
"aktuelle_rolle":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["rolle"]
                           },
"aktueller_betrieb_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"aktueller_mitarbeiter_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"angebot_annehmen":
{ Args: { "p_angebot_id": string }; Returns: string
                           },
"angebot_aus_vorlage":
{ Args: { "p_anfrage_id"?: string,"p_kunde_id": string,"p_objekt_id"?: string,"p_vorlage_id": string }; Returns: string
                           },
"angebot_kopieren":
{ Args: { "p_angebot_id": string }; Returns: string
                           },
"angebot_versenden":
{ Args: { "p_angebot_id": string,"p_nachfassen_in_tagen"?: number }; Returns: string
                           },
"angebot_vorlage_speichern":
{ Args: { "p_angebot_id": string,"p_beschreibung"?: string,"p_bezeichnung": string }; Returns: string
                           },
"auftrag_nachkalkulation":
{ Args: { "p_auftrag_id": string }; Returns: Json
                           },
"auftrag_positionen":
{ Args: { "p_auftrag_id": string }; Returns: {
              "angebot_nummer": string,"einheit": string,"id": string,"kurztext": string,"leistungsart": Database["public"]['Enums']["leistungsart"],"menge": number,"stunden_ist": number
            }[]
                           },
"auswertung_auftraege":
{ Args: { "p_bis"?: string,"p_von"?: string }; Returns: {
              "auftrag_id": string,"erloes_cents": number,"fakturiert_cents": number,"ist_cents": number,"kostensatz_fehlt": boolean,"kunde_name": string,"nummer": string,"soll_cents": number,"status": Database["public"]['Enums']["auftrag_status"],"stichtag": string,"stunden_ist": number,"stunden_soll": number,"titel": string
            }[]
                           },
"auswertung_betriebskosten":
{ Args: { "p_bis"?: string,"p_von"?: string }; Returns: {
              "anzahl": number,"kategorie": string,"netto_cents": number
            }[]
                           },
"auswertung_kunden":
{ Args: { "p_bis"?: string,"p_von"?: string }; Returns: {
              "auftraege": number,"kunde_id": string,"letzte_rechnung": string,"name": string,"nummer": string,"offen_cents": number,"rechnungen": number,"umsatz_cents": number
            }[]
                           },
"auswertung_monate":
{ Args: { "p_bis": string,"p_von": string }; Returns: {
              "arbeitsminuten": number,"auftragseingang_cents": number,"kosten_cents": number,"monat": string,"umsatz_cents": number,"zahlungseingang_cents": number
            }[]
                           },
"auswertung_stunden":
{ Args: { "p_bis"?: string,"p_von"?: string }; Returns: {
              "aktiv": boolean,"arbeitstage": number,"krankheitstage": number,"minuten": number,"minuten_auftrag": number,"minuten_freigegeben": number,"mitarbeiter_id": string,"nachname": string,"urlaubstage": number,"vorname": string
            }[]
                           },
"bankbuchung_zuordnen":
{ Args: { "p_buchung_id": string,"p_rechnung_id": string }; Returns: string
                           },
"betrieb_anlegen":
{ Args: { "p_gewerk": Database["public"]['Enums']["gewerk"],"p_nachname"?: string,"p_name": string,"p_quelle"?: string,"p_vorname": string }; Returns: string
                           },
"betrieb_schreibbar":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"bewertung_anfragen":
{ Args: { "p_auftrag_id"?: string,"p_kunde_id": string }; Returns: string
                           },
"buchung_absagen":
{ Args: { "p_buchung_id": string }; Returns: undefined
                           },
"buchung_anlegen":
{ Args: { "p_beginn": string,"p_email"?: string,"p_nachricht"?: string,"p_name": string,"p_ort"?: string,"p_plz"?: string,"p_slug": string,"p_strasse"?: string,"p_telefon"?: string,"p_terminart_id": string }; Returns: string
                           },
"buchung_ansicht":
{ Args: { "p_token": string }; Returns: Json
                           },
"buchung_seite":
{ Args: { "p_slug": string }; Returns: Json
                           },
"buchung_stornieren":
{ Args: { "p_token": string }; Returns: Json
                           },
"buchung_zeiten":
{ Args: { "p_bis": string,"p_slug": string,"p_terminart_id": string,"p_von": string }; Returns: {
              "beginn": string
            }[]
                           },
"dashboard_kennzahlen":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"dashboard_zeitraum":
{ Args: { "p_bis": string,"p_von": string }; Returns: Json
                           },
"datei_bezug_sichtbar":
{ Args: { "p_bezug": string }; Returns: boolean
                           },
"freigaben_offen":
{ Args: Record<PropertyKey, never>; Returns: {
              "art": string,"betrag_cents": number,"bezug_id": string,"datum": string,"kunde": string,"kunde_id": string,"nummer": string,"seit": string,"stichtag": string,"titel": string
            }[]
                           },
"gutschrift_erstellen":
{ Args: { "p_rechnung_id": string }; Returns: string
                           },
"gutschrift_verrechnen":
{ Args: { "p_gutschrift_id": string }; Returns: number
                           },
"ist_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ist_buero":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"katalog_namen":
{ Args: Record<PropertyKey, never>; Returns: {
              "einheit": string,"id": string,"kurztext": string,"lager_menge": number,"leistungsart": Database["public"]['Enums']["leistungsart"],"nummer": string
            }[]
                           },
"mahnung_erstellen":
{ Args: { "p_frist_tage"?: number,"p_rechnung_id": string,"p_text"?: string }; Returns: {
              "betrieb_id": string,
"datum": string,
"erstellt_am": string,
"erstellt_von": string | null,
"frist": string,
"gebuehr_cents": number,
"id": string,
"offen_cents": number,
"rechnung_id": string,
"stufe": number,
"text": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "mahnungen"
        isOneToOne: true
        isSetofReturn: false
      } },
"mail_abholen":
{ Args: { "p_mail_id": string }; Returns: Json
                           },
"mail_automatik_bereit":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"mail_ergebnis":
{ Args: { "p_fehler"?: string,"p_gesendet": boolean,"p_mail_id": string }; Returns: undefined
                           },
"mail_lauf_abholen":
{ Args: { "p_lauf": string }; Returns: Json
                           },
"mail_lauf_ergebnis":
{ Args: { "p_art"?: string,"p_fehler"?: string,"p_gesendet": boolean,"p_lauf": string,"p_mail_id": string }; Returns: undefined
                           },
"mail_vormerken":
{ Args: { "p_an": string,"p_an_name"?: string,"p_anfrage_id"?: string,"p_angebot_id"?: string,"p_anlass"?: string,"p_auftrag_id"?: string,"p_bestellung_id"?: string,"p_betreff": string,"p_erechnung"?: string,"p_kunde_id"?: string,"p_rechnung_id"?: string,"p_text": string }; Returns: string
                           },
"mein_kontext":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"portal_angebot_entscheiden":
{ Args: { "p_annehmen": boolean,"p_name"?: string,"p_token": string,"p_unterschrift"?: string }; Returns: Json
                           },
"portal_ansicht":
{ Args: { "p_token": string }; Returns: Json
                           },
"portal_bewertung_abgeben":
{ Args: { "p_name"?: string,"p_sterne": number,"p_text"?: string,"p_token": string }; Returns: Json
                           },
"portal_bewertung_google":
{ Args: { "p_token": string }; Returns: undefined
                           },
"projektseite_freigeben":
{ Args: { "p_auftrag_id": string }; Returns: string
                           },
"rechnung_aus_auftrag":
{ Args: { "p_abschlag_prozent"?: number,"p_auftrag_id": string,"p_typ"?: Database["public"]['Enums']["rechnung_typ"] }; Returns: string
                           },
"rechnung_festschreiben":
{ Args: { "p_rechnung_id": string }; Returns: string
                           },
"rechnung_portal_link":
{ Args: { "p_rechnung_id": string }; Returns: string
                           },
"rechnung_stornieren":
{ Args: { "p_grund"?: string,"p_rechnung_id": string }; Returns: string
                           },
"rechnung_verlauf":
{ Args: { "p_rechnung_id": string }; Returns: {
              "details": Json,"ereignis": string,"wer": string,"zeit": string
            }[]
                           },
"tagesbericht_abschliessen":
{ Args: { "p_kunde_name"?: string,"p_kunde_unterschrift"?: string,"p_monteur_name": string,"p_monteur_unterschrift": string,"p_tagesbericht_id": string }; Returns: {
              "abgeschlossen_am": string | null,
"aktualisiert_am": string,
"arbeiten": string | null,
"auftrag_id": string,
"bemerkung": string | null,
"betrieb_id": string,
"datum": string,
"erstellt_am": string,
"erstellt_von": string | null,
"id": string,
"inhalt": Json | null,
"kunde_name": string | null,
"kunde_unterschrift": string | null,
"monteur_name": string | null,
"monteur_unterschrift": string | null,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "tagesberichte"
        isOneToOne: true
        isSetofReturn: false
      } },
"tagesbericht_vorschau":
{ Args: { "p_auftrag_id": string,"p_datum": string }; Returns: Json
                           },
"umsatz_verlauf":
{ Args: { "p_monate"?: number }; Returns: {
              "monat": string,"netto_cents": number
            }[]
                           },
"wareneingang_buchen":
{ Args: { "p_bestellung_id": string,"p_mengen": Json }; Returns: {
              "aktualisiert_am": string,
"auftrag_id": string | null,
"bestellt_am": string | null,
"betrieb_id": string,
"erstellt_am": string,
"erstellt_von": string | null,
"id": string,
"lieferant_id": string,
"liefertermin": string | null,
"notiz": string | null,
"nummer": string | null,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "bestellungen"
        isOneToOne: true
        isSetofReturn: false
      } },
"zahlungsmoral":
{ Args: { "p_monate"?: number }; Returns: {
              "kunde": string,"kunde_id": string,"offen_cents": number,"rechnungen": number,"tage_bis_zahlung": number,"tage_ueber_ziel": number
            }[]
                           }
          }
          Enums: {
            "abo_status": "test"|"aktiv"|"zahlung_offen"|"gekuendigt"|"abgelaufen","anfrage_quelle": "empfehlung"|"google"|"website"|"portal"|"bestandskunde"|"social"|"sonstiges","anfrage_status": "anfrage"|"besichtigung"|"angebot"|"gewonnen"|"verloren","angebot_status": "entwurf"|"versendet"|"angenommen"|"abgelehnt"|"abgelaufen","angebot_typ": "angebot"|"nachtrag","auftrag_status": "geplant"|"in_arbeit"|"abgeschlossen"|"abgerechnet"|"storniert","gewaehrleistung_grundlage": "bgb"|"vob","gewerk": "maler"|"shk"|"elektro"|"trockenbau","leistungsart": "lohn"|"material"|"fremd"|"geraet"|"sonstiges","position_art": "position"|"titel"|"text","rechnung_status": "entwurf"|"offen"|"teilbezahlt"|"bezahlt"|"storniert","rechnung_typ": "rechnung"|"abschlag"|"schluss"|"storno"|"teil"|"gutschrift","rolle": "admin"|"buero"|"monteur","termin_art": "einsatz"|"besichtigung"|"wartung"|"abwesenheit"|"sonstiges"|"urlaub"|"krankheit","verlust_grund": "preis"|"termin"|"kein_bedarf"|"keine_rueckmeldung"|"wettbewerb"|"sonstiges"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "abo_status": ["test", "aktiv", "zahlung_offen", "gekuendigt", "abgelaufen"],"anfrage_quelle": ["empfehlung", "google", "website", "portal", "bestandskunde", "social", "sonstiges"],"anfrage_status": ["anfrage", "besichtigung", "angebot", "gewonnen", "verloren"],"angebot_status": ["entwurf", "versendet", "angenommen", "abgelehnt", "abgelaufen"],"angebot_typ": ["angebot", "nachtrag"],"auftrag_status": ["geplant", "in_arbeit", "abgeschlossen", "abgerechnet", "storniert"],"gewaehrleistung_grundlage": ["bgb", "vob"],"gewerk": ["maler", "shk", "elektro", "trockenbau"],"leistungsart": ["lohn", "material", "fremd", "geraet", "sonstiges"],"position_art": ["position", "titel", "text"],"rechnung_status": ["entwurf", "offen", "teilbezahlt", "bezahlt", "storniert"],"rechnung_typ": ["rechnung", "abschlag", "schluss", "storno", "teil", "gutschrift"],"rolle": ["admin", "buero", "monteur"],"termin_art": ["einsatz", "besichtigung", "wartung", "abwesenheit", "sonstiges", "urlaub", "krankheit"],"verlust_grund": ["preis", "termin", "kein_bedarf", "keine_rueckmeldung", "wettbewerb", "sonstiges"]
          }
        }
} as const
