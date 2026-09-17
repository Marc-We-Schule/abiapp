import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testKern, stufeMitMitgliedern, rolleGeben } from './hilfen.js';

const fehlerCode = (code) => (e) => e.code === code;

// Stufe mit Anfangsbeständen und Anna als Bearbeiterin
async function finanzStufe() {
  const { kern, uhr } = testKern();
  const { admin, stufe, anna, ben } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, a = anna.benutzer.id, b = ben.benutzer.id, s = stufe.id;
  rolleGeben(kern, m, s, a, 'finanzen', 'bearbeiter');
  kern.finanzen.einstellungenSetzen(m, s, { ziel: '8000', startBar: '150,50', startKonto: '1.000' });
  return { kern, uhr, m, a, b, s };
}

test('Anfangsbestände und Zielbetrag', async () => {
  const { kern, m, s } = await finanzStufe();
  const u = kern.finanzen.uebersicht(m, s);
  assert.equal(u.barCent, 15050);
  assert.equal(u.kontoCent, 100000);
  assert.equal(u.gesamtCent, 115050);
  assert.equal(u.zielCent, 800000);
  assert.equal(u.prozent, 14.4);
  assert.equal(u.fehlendCent, 684950);
  assert.equal(u.anzahlBuchungen, 0);
});

test('Einnahmen und Ausgaben verändern den richtigen Topf', async () => {
  const { kern, a, s } = await finanzStufe();
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '250,00', kategorie: 'Kuchenverkauf', datum: '2026-09-01' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'konto', betrag: '1.200', kategorie: 'Stufenbeitrag', datum: '2026-09-02' });
  const ergebnis = kern.finanzen.buchungAnlegen(a, s, { art: 'ausgabe', topf: 'bar', betrag: '35,49', kategorie: 'Material', datum: '2026-09-03' });

  assert.equal(ergebnis.staende.barCent, 15050 + 25000 - 3549);
  assert.equal(ergebnis.staende.kontoCent, 100000 + 120000);
  assert.equal(ergebnis.staende.gesamtCent, 256501);
  assert.equal(ergebnis.staende.einnahmenCent, 145000);
  assert.equal(ergebnis.staende.ausgabenCent, 3549);
  assert.equal(ergebnis.staende.anzahlBuchungen, 3);
});

test('Umbuchung verschiebt Geld, ohne den Gesamtstand zu ändern', async () => {
  const { kern, a, s } = await finanzStufe();
  const vorher = kern.finanzen.uebersicht(a, s).gesamtCent;

  let st = kern.finanzen.buchungAnlegen(a, s, {
    art: 'umbuchung', topf: 'bar', betrag: '100', beschreibung: 'Bargeld eingezahlt', datum: '2026-09-04',
  }).staende;
  assert.equal(st.barCent, 15050 - 10000);
  assert.equal(st.kontoCent, 100000 + 10000);
  assert.equal(st.gesamtCent, vorher, 'Gesamtstand bleibt gleich');
  assert.equal(st.einnahmenCent, 0, 'Umbuchung ist keine Einnahme');

  st = kern.finanzen.buchungAnlegen(a, s, { art: 'umbuchung', topf: 'konto', betrag: '40', datum: '2026-09-05' }).staende;
  assert.equal(st.barCent, 15050 - 10000 + 4000);
  assert.equal(st.gesamtCent, vorher);
});

test('Nur Bearbeiter und Admins dürfen buchen, alle dürfen sehen', async () => {
  const { kern, m, a, b, s } = await finanzStufe();
  const buchung = { art: 'einnahme', topf: 'bar', betrag: '10', datum: '2026-09-01' };

  assert.ok(kern.finanzen.buchungAnlegen(a, s, buchung), 'Bearbeiterin');
  assert.ok(kern.finanzen.buchungAnlegen(m, s, buchung), 'Admin');
  assert.throws(() => kern.finanzen.buchungAnlegen(b, s, buchung), fehlerCode('NUR_BEARBEITER'));
  assert.throws(() => kern.finanzen.einstellungenSetzen(b, s, { ziel: '1' }), fehlerCode('NUR_FINANZLEITUNG'));

  assert.equal(kern.finanzen.uebersicht(b, s).darfBuchen, false, 'Zuschauer sieht alles, darf aber nicht buchen');
  assert.equal(kern.finanzen.uebersicht(a, s).darfBuchen, true);
  assert.equal(kern.finanzen.uebersicht(b, s).gesamtCent, kern.finanzen.uebersicht(m, s).gesamtCent);
});

test('Wer die Stufe verlässt oder gesperrt wird, sieht nichts mehr', async () => {
  const { kern, m, a, s } = await finanzStufe();
  kern.stufen.mitgliedSperren(m, s, a);
  assert.throws(() => kern.finanzen.uebersicht(a, s), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '1' }), fehlerCode('KEIN_ZUGRIFF'));

  const fremd = await kern.konten.registrieren({ benutzername: 'Fremd' });
  assert.throws(() => kern.finanzen.uebersicht(fremd.benutzer.id, s), fehlerCode('KEIN_ZUGRIFF'));
});

test('Ungültige Eingaben werden abgelehnt', async () => {
  const { kern, a, s } = await finanzStufe();
  const versuch = (daten) => () => kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '10', ...daten });

  assert.throws(versuch({ art: 'spende' }), fehlerCode('ART_UNGUELTIG'));
  assert.throws(versuch({ topf: 'sparschwein' }), fehlerCode('TOPF_UNGUELTIG'));
  assert.throws(versuch({ betrag: '0' }), fehlerCode('BETRAG_UNGUELTIG'));
  assert.throws(versuch({ betrag: '-5' }), fehlerCode('BETRAG_UNGUELTIG'));
  assert.throws(versuch({ betrag: { a: 1 } }), fehlerCode('BETRAG_UNGUELTIG'));
  assert.throws(versuch({ betrag: '99999999' }), fehlerCode('BETRAG_ZU_GROSS'));
  assert.throws(versuch({ datum: '31.02.2026' }), fehlerCode('DATUM_UNGUELTIG'));
  assert.throws(versuch({ datum: '2030-01-01' }), fehlerCode('DATUM_ZU_WEIT'));
  assert.throws(versuch({ kategorie: 'x'.repeat(41) }), fehlerCode('TEXT_ZU_LANG'));
  assert.throws(versuch({ beschreibung: 'x'.repeat(201) }), fehlerCode('TEXT_ZU_LANG'));

  // Ohne Datum gilt heute
  assert.equal(kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '10' }).buchung.datum, '2026-09-11');
});

test('Beträge werden als Cent gespeichert, ohne Rundungsfehler', async () => {
  const { kern, a, s } = await finanzStufe();
  for (let i = 0; i < 10; i++) {
    kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '0,10', datum: '2026-09-01' });
  }
  assert.equal(kern.finanzen.uebersicht(a, s).barCent, 15050 + 100, 'zehnmal 10 Cent sind genau 1 €');
});

test('Bearbeiten ändert nur die angegebenen Felder und wird protokolliert', async () => {
  const { kern, a, s } = await finanzStufe();
  const { buchung } = kern.finanzen.buchungAnlegen(a, s, {
    art: 'ausgabe', topf: 'bar', betrag: '50', kategorie: 'Material', beschreibung: 'Farbe', datum: '2026-09-01',
  });

  const ergebnis = kern.finanzen.buchungBearbeiten(a, s, buchung.id, { betrag: '45,50' });
  assert.equal(ergebnis.geaendert, true);
  assert.equal(ergebnis.buchung.betragCent, 4550);
  assert.equal(ergebnis.buchung.kategorie, 'Material', 'unveränderte Felder bleiben');
  assert.equal(ergebnis.buchung.datum, '2026-09-01');
  assert.ok(ergebnis.buchung.geaendertAm);
  assert.equal(ergebnis.buchung.erfasser, 'Anna', 'Name des Erfassers steht auch in der Antwort');
  assert.equal(ergebnis.staende.barCent, 15050 - 4550);

  assert.equal(kern.finanzen.buchungBearbeiten(a, s, buchung.id, { betrag: '45,50' }).geaendert, false, 'gleiche Werte = keine Änderung');

  const eintrag = kern.stufen.protokollLesen(a, s, { modul: 'finanzen' })[0];
  assert.equal(eintrag.aktion, 'buchung_geaendert');
  assert.deepEqual(eintrag.details.aenderungen, { betragCent: { von: 5000, zu: 4550 } });

  // Auch die Art lässt sich korrigieren (Ausgabe war eigentlich eine Einnahme)
  const korrigiert = kern.finanzen.buchungBearbeiten(a, s, buchung.id, { art: 'einnahme' });
  assert.equal(korrigiert.staende.barCent, 15050 + 4550);
});

test('Löschen ist nur eine Markierung; die Buchung bleibt nachvollziehbar', async () => {
  const { kern, a, s } = await finanzStufe();
  const { buchung } = kern.finanzen.buchungAnlegen(a, s, { art: 'ausgabe', topf: 'konto', betrag: '200', datum: '2026-09-01' });
  assert.equal(kern.finanzen.uebersicht(a, s).kontoCent, 100000 - 20000);

  const ergebnis = kern.finanzen.buchungLoeschen(a, s, buchung.id);
  assert.equal(ergebnis.staende.kontoCent, 100000, 'Stand ist wieder wie vorher');
  assert.equal(ergebnis.staende.anzahlBuchungen, 0);
  assert.equal(kern.finanzen.buchungen(a, s).buchungen.length, 0);

  const mitGeloeschten = kern.finanzen.buchungen(a, s, { mitGeloeschten: true }).buchungen;
  assert.equal(mitGeloeschten.length, 1);
  assert.equal(mitGeloeschten[0].geloeschtVon, 'Anna');

  assert.throws(() => kern.finanzen.buchungLoeschen(a, s, buchung.id), fehlerCode('BUCHUNG_GELOESCHT'));
  assert.throws(() => kern.finanzen.buchungBearbeiten(a, s, buchung.id, { betrag: '5' }), fehlerCode('BUCHUNG_GELOESCHT'));
  assert.throws(() => kern.finanzen.buchungLoeschen(a, s, 9999), fehlerCode('BUCHUNG_NICHT_GEFUNDEN'));

  const aktionen = kern.stufen.protokollLesen(a, s, { modul: 'finanzen' }).map((e) => e.aktion);
  assert.deepEqual(aktionen, ['buchung_geloescht', 'buchung_angelegt', 'einstellungen_geaendert',
    'vorschlag_angenommen', 'rolle_vorgeschlagen']);
});

test('Buchungen einer fremden Stufe sind nicht erreichbar', async () => {
  const { kern, a, s } = await finanzStufe();
  const { buchung } = kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '10', datum: '2026-09-01' });

  const fremdAdmin = await kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  const andere = kern.stufen.stufeAnlegen(fremdAdmin.benutzer.id, { name: 'Andere Stufe' });
  assert.throws(
    () => kern.finanzen.buchungBearbeiten(fremdAdmin.benutzer.id, andere.stufe.id, buchung.id, { betrag: '1' }),
    fehlerCode('BUCHUNG_NICHT_GEFUNDEN'));
  assert.equal(kern.finanzen.uebersicht(fremdAdmin.benutzer.id, andere.stufe.id).gesamtCent, 0, 'Stufen sind getrennt');

  // Auch Listen, Kategorien und Verlauf dürfen nichts aus der anderen Stufe zeigen
  const z = fremdAdmin.benutzer.id, andereId = andere.stufe.id;
  kern.finanzen.buchungAnlegen(z, andereId, { art: 'einnahme', topf: 'bar', betrag: '7', kategorie: 'Eigenes', datum: '2026-09-02' });
  const liste = kern.finanzen.buchungen(z, andereId).buchungen;
  assert.equal(liste.length, 1);
  assert.equal(liste[0].betragCent, 700);
  assert.deepEqual(kern.finanzen.buchungen(z, andereId, { mitGeloeschten: true }).buchungen.length, 1);
  assert.deepEqual(kern.finanzen.kategorien(z, andereId).kategorien.map((k) => k.name), ['Eigenes']);
  assert.equal(kern.finanzen.verlauf(z, andereId).punkte.at(-1).gesamtCent, 700);
  assert.equal(kern.finanzen.buchungen(a, s).buchungen.length, 1, 'die eigene Stufe ist unverändert');
});

test('Filter und Suche', async () => {
  const { kern, a, s } = await finanzStufe();
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '250', kategorie: 'Kuchenverkauf', beschreibung: 'Pausenverkauf', datum: '2026-09-01' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'ausgabe', topf: 'konto', betrag: '80', kategorie: 'Material', beschreibung: 'Mehl und Zucker', datum: '2026-09-05' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'konto', betrag: '500', kategorie: 'Stufenbeitrag', datum: '2026-08-20' });

  const liste = kern.finanzen.buchungen(a, s).buchungen;
  assert.deepEqual(liste.map((b) => b.datum), ['2026-09-05', '2026-09-01', '2026-08-20'], 'neueste zuerst');

  assert.equal(kern.finanzen.buchungen(a, s, { art: 'einnahme' }).buchungen.length, 2);
  assert.equal(kern.finanzen.buchungen(a, s, { topf: 'konto' }).buchungen.length, 2);
  assert.equal(kern.finanzen.buchungen(a, s, { kategorie: 'Material' }).buchungen.length, 1);
  assert.equal(kern.finanzen.buchungen(a, s, { suche: 'mehl' }).buchungen.length, 1);
  assert.equal(kern.finanzen.buchungen(a, s, { suche: '%' }).buchungen.length, 0, 'Prozentzeichen ist kein Platzhalter');
  assert.equal(kern.finanzen.buchungen(a, s, { vonDatum: '2026-09-01' }).buchungen.length, 2);
  assert.equal(kern.finanzen.buchungen(a, s, { vonDatum: '2026-09-01', bisDatum: '2026-09-01' }).buchungen.length, 1);
  assert.throws(() => kern.finanzen.buchungen(a, s, { art: 'quatsch' }), fehlerCode('ART_UNGUELTIG'));

  // Blättern: die dritte Buchung ist die älteste, wurde aber zuletzt eingetragen
  const seite1 = kern.finanzen.buchungen(a, s, { limit: 2 }).buchungen;
  const letzte = seite1.at(-1);
  const seite2 = kern.finanzen.buchungen(a, s, { limit: 2, vorDatum: letzte.datum, vorId: letzte.id }).buchungen;
  assert.equal(seite1.length, 2);
  assert.deepEqual(seite2.map((b) => b.datum), ['2026-08-20']);
});

test('Kategorien mit Saldo', async () => {
  const { kern, a, s } = await finanzStufe();
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '250', kategorie: 'Kuchenverkauf', datum: '2026-09-01' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'ausgabe', topf: 'bar', betrag: '80', kategorie: 'Kuchenverkauf', datum: '2026-09-02' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'konto', betrag: '500', kategorie: 'Stufenbeitrag', datum: '2026-09-03' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '5', datum: '2026-09-04' });

  const k = kern.finanzen.kategorien(a, s).kategorien;
  assert.deepEqual(k, [
    { name: 'Kuchenverkauf', anzahl: 2, saldoCent: 17000 },
    { name: 'Stufenbeitrag', anzahl: 1, saldoCent: 50000 },
  ], 'Buchungen ohne Kategorie tauchen nicht auf');
});

test('Verlauf: ein Punkt je Buchungstag plus Startpunkt', async () => {
  const { kern, a, s } = await finanzStufe();
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '100', datum: '2026-09-01' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '50', datum: '2026-09-01' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'ausgabe', topf: 'konto', betrag: '30', datum: '2026-09-05' });

  const { punkte, zielCent } = kern.finanzen.verlauf(a, s);
  assert.equal(zielCent, 800000);
  assert.deepEqual(punkte.map((p) => [p.datum, p.gesamtCent]), [
    ['2026-08-31', 115050],  // Stand vor der ersten Buchung
    ['2026-09-01', 130050],  // Ende des Tages
    ['2026-09-05', 127050],
  ]);
  assert.equal(punkte.at(-1).gesamtCent, kern.finanzen.uebersicht(a, s).gesamtCent, 'Verlauf endet beim aktuellen Stand');

  const leer = kern.finanzen.verlauf(a, s, {});
  assert.ok(Array.isArray(leer.punkte));
});

test('Nachträglich eingetragene Buchung landet im Verlauf am richtigen Tag', async () => {
  const { kern, a, s } = await finanzStufe();
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '100', datum: '2026-09-05' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '20', datum: '2026-09-01' });

  const punkte = kern.finanzen.verlauf(a, s).punkte;
  assert.deepEqual(punkte.map((p) => p.datum), ['2026-08-31', '2026-09-01', '2026-09-05']);
  assert.equal(punkte.at(-1).gesamtCent, 115050 + 12000);
});

test('Prozentanzeige: ohne Ziel null, bei Minusstand 0, über 100 % möglich', async () => {
  const { kern, m, a, s } = await finanzStufe();
  kern.finanzen.einstellungenSetzen(m, s, { ziel: 0 });
  assert.equal(kern.finanzen.uebersicht(a, s).prozent, null);
  assert.equal(kern.finanzen.uebersicht(a, s).fehlendCent, null);

  kern.finanzen.einstellungenSetzen(m, s, { ziel: '1000' });
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '2000', datum: '2026-09-01' });
  const u = kern.finanzen.uebersicht(a, s);
  assert.ok(u.prozent > 100);
  assert.equal(u.fehlendCent, 0);

  kern.finanzen.buchungAnlegen(a, s, { art: 'ausgabe', topf: 'konto', betrag: '10000', datum: '2026-09-02' });
  const minus = kern.finanzen.uebersicht(a, s);
  assert.ok(minus.gesamtCent < 0);
  assert.equal(minus.prozent, 0);
});

test('Einstellungen ändern einzelne Werte und protokollieren nur echte Änderungen', async () => {
  const { kern, m, s } = await finanzStufe();
  const vorher = kern.stufen.protokollLesen(m, s, { modul: 'finanzen' }).length;

  const st = kern.finanzen.einstellungenSetzen(m, s, { ziel: '9000' });
  assert.equal(st.zielCent, 900000);
  assert.equal(st.startBarCent, 15050, 'Anfangsbestände bleiben');

  kern.finanzen.einstellungenSetzen(m, s, { ziel: '9000' });
  assert.equal(kern.stufen.protokollLesen(m, s, { modul: 'finanzen' }).length, vorher + 1, 'gleiche Werte werden nicht protokolliert');

  kern.finanzen.einstellungenSetzen(m, s, { startBar: 0 });
  assert.equal(kern.finanzen.uebersicht(m, s).barCent, 0);
  assert.throws(() => kern.finanzen.einstellungenSetzen(m, s, { ziel: 'viel' }), fehlerCode('BETRAG_UNGUELTIG'));
});

test('Finanzprotokoll darf jedes Mitglied lesen, das Stufenprotokoll nur Admins', async () => {
  const { kern, a, b, s } = await finanzStufe();
  kern.finanzen.buchungAnlegen(a, s, { art: 'einnahme', topf: 'bar', betrag: '10', datum: '2026-09-01' });
  assert.ok(kern.stufen.protokollLesen(b, s, { modul: 'finanzen' }).length > 0);
  assert.throws(() => kern.stufen.protokollLesen(b, s, { modul: 'stufe' }), fehlerCode('NUR_ADMIN'));
});
