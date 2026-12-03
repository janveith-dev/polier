-- Polier · Belegarten
-- Teilrechnung und Gutschrift als eigene Rechnungstypen. Eigene Migration,
-- weil ein neuer Enum-Wert erst nach dem Abschluss der Transaktion nutzbar ist.

alter type public.rechnung_typ add value if not exists 'teil';
alter type public.rechnung_typ add value if not exists 'gutschrift';
