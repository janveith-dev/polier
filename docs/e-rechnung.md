# E-Rechnung und DATEV

## XRechnung

`src/features/rechnungen/erechnung.ts` erzeugt aus einer festgeschriebenen Rechnung eine XRechnung 3.0 in der Syntax UN/CEFACT CII. Der Export steht im Menü der Rechnung.

| Rechnungstyp | Code | Besonderheit |
| --- | --- | --- |
| Rechnung, Schlussrechnung | 380 | Schlussrechnung führt die Abschläge als Vorauszahlung (BT-113) |
| Abschlagsrechnung | 326 | |
| Stornorechnung | 381 | positive Beträge, Verweis auf die stornierte Rechnung |

Kleinunternehmer laufen mit Kategorie E, Steuerschuldumkehr nach § 13b UStG mit AE, jeweils mit Begründung. Rabatte stehen als Abschlag der Zeile, damit Menge mal Preis abzüglich Abschlag den Zeilenbetrag ergibt.

Die XRechnung verlangt mehr als das Papier: E-Mail und Telefon des Betriebs, IBAN, E-Mail des Kunden, bei § 13b die USt-IdNr. des Kunden. Fehlt etwas, warnt Polier vor dem Speichern.

### Im Kundenportal

Der Kunde lädt die XRechnung zu seiner Rechnung über seinen Link selbst herunter, ohne Konto. `src/features/portal/erechnung.ts` baut sie im Browser aus dem, was `portal_ansicht` ohnehin für die Seite liefert, und mit derselben Abbildung wie in der App. Ein Test in `tests/db/portal-erechnung.test.ts` vergleicht beide Dateien Zeichen für Zeichen.

- Die Positionen tragen im Portal eine laufende Nummer statt ihrer Kennung aus der Datenbank. Für die Zuordnung der Unterpositionen reicht das, und die Kennungen der Positionen bleiben in der Datenbank.
- Fehlt der Rechnung eine Pflichtangabe, zeigt das Portal den Knopf nicht. Der Kunde könnte daran nichts ändern.
- Ein Unterschied bleibt: Ist beim Betrieb kein Inhaber eingetragen, steht in der App die angemeldete Person als Ansprechpartner, im Portal der Name des Betriebs.

### Als Anhang der Rechnungsmail

Verschickt Polier die Nachricht zu einer festgeschriebenen Rechnung selbst, geht die XRechnung auf Wunsch als Datei mit (`<Rechnungsnummer>_xrechnung.xml`). Der Haken „E-Rechnung anhängen“ ist bei Firmen und Behörden gesetzt, bei Privatkunden nicht. Er erscheint nur, wenn der Rechnung keine Pflichtangabe fehlt, und nur neben „Senden“: Dem Mailprogramm auf dem Gerät kann Polier keine Datei mitgeben.

- Die Datei baut der Browser, dieselbe wie beim Herunterladen. Die Datenbank nimmt sie nur an, wenn die Mail an einer festgeschriebenen Rechnung des eigenen Betriebs hängt, die Datei wohlgeformtes XML ohne DOCTYPE ist, eine CII-Rechnung enthält und genau diese Rechnungsnummer trägt. Mehr prüft sie nicht: Beträge und Positionen im Anhang gleicht sie nicht mit der Rechnung ab. Wer im Büro senden darf, könnte also eine abweichende Datei zur eigenen Rechnung mitschicken; an fremde Rechnungen oder mit anderem Dateityp geht nichts.
- Der Anhang liegt getrennt vom Postausgang in `mail_anhaenge` und ist über die Schnittstelle weder les- noch schreibbar. Nur die Serverfunktion bekommt ihn beim Abholen der Mail. Im Postausgang und im Verlauf steht der Dateiname.
- Geprüft bis ins lokale Postfach: Die angekommene Datei ist Zeichen für Zeichen die aus der App. Nicht geprüft: wie Mail-Dienste und die Eingangsportale von Behörden mit dem Anhang umgehen.

### Stand der Prüfung

- **Geprüft:** Sieben Beispiele (Rechnung mit zwei Steuersätzen und Rabatt, Abschlag, Schlussrechnung, Storno, Kleinunternehmer, § 13b, Behörde mit Leitweg-ID) und eine aus der App heruntergeladene Datei sind gültig gegen das offizielle CII-Schema (D16B). Die Summen sind per Unit-Test gegen den Rechenkern abgesichert.
- **Nicht geprüft:** die Geschäftsregeln (Schematron) von EN 16931 und XRechnung. Der KoSIT-Validator ließ sich in der Bauumgebung nicht ausführen. Vor dem ersten echten Versand nachholen.

### Mit dem KoSIT-Validator prüfen

Validator und Konfiguration gibt es bei [itplr-kosit/validator](https://github.com/itplr-kosit/validator/releases) und [itplr-kosit/validator-configuration-xrechnung](https://github.com/itplr-kosit/validator-configuration-xrechnung/releases). Beide entpacken, dann:

```bash
pnpm tsx scripts/xrechnung-beispiele.ts /tmp/xrechnung
```

```bash
java -jar validationtool-1.5.0-standalone.jar -s scenarios.xml -r . -h /tmp/xrechnung/*.xml
```

Der zweite Befehl läuft im Ordner der entpackten Konfiguration. `-h` schreibt je Datei einen HTML-Bericht.

## DATEV

`src/features/rechnungen/datev.ts` schreibt einen Buchungsstapel im EXTF-Format (Kategorie 21, Version 13) in Windows-1252. Der Export steht über der Rechnungsliste.

| Vorgang | Buchung |
| --- | --- |
| Rechnung | Debitor an Erlöse |
| Abschlagsrechnung | Debitor an Erhaltene Anzahlungen |
| Schlussrechnung | Debitor an Erlöse über die volle Leistung, dann Erhaltene Anzahlungen an Debitor |
| Storno | wie das Original, Soll und Haben getauscht |

| Konto | SKR03 | SKR04 |
| --- | --- | --- |
| Erlöse 19 % | 8400 | 4400 |
| Erlöse 7 % | 8300 | 4300 |
| Erlöse ohne Umsatzsteuer | 8200 | 4200 |
| Erlöse Kleinunternehmer | 8195 | 4185 |
| Erlöse § 13b | 8337 | 4337 |
| Anzahlungen 19 % | 1718 | 3272 |
| Anzahlungen 7 % | 1711 | 3260 |

Das Debitorenkonto ist 10000 plus laufende Kundennummer (K-0042 wird 10042).

**Nicht geprüft:** Die Datei ist nie in DATEV eingelesen worden. Die Konten sind die üblichen Standardkonten, die Zuordnung sollte der Steuerberater einmal bestätigen, vor allem „Erlöse ohne Umsatzsteuer" und die Anzahlungskonten.
