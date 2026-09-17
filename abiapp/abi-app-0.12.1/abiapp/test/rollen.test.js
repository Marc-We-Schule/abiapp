import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testKern, stufeMitMitgliedern, rolleGeben, TAG } from './hilfen.js';
import { datenbankOeffnen } from '../server/kern/db.js';
import { erstelleKern } from '../server/kern/index.js';

const fehlerCode = (code) => (e) => e.code === code;

// Marc gründet, Anna wird Finanzleitung, Ben Redaktionsleitung, Carla bleibt Mitglied
async function stufeMitLeitungen() {
  const { kern } = testKern();
  const { admin, stufe, beitrittscode, anna, ben } = await stufeMitMitgliedern(kern);
  const carla = await kern.stufens
    ? null
    : await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Carla' });
  const m = admin.benutzer.id, a = anna.benutzer.id, b = ben.benutzer.id, c = carla.benutzer.id, s = stufe.id;
  rolleGeben(kern, m, s, a, 'finanzen', 'leitung');
  rolleGeben(kern, m, s, b, 'abizeitung', 'leitung');
  return { kern, m, a, b, c, s, beitrittscode };
}

test('Der Gründer hält zunächst beide Leitungen, aber nur vorläufig', async () => {
  const { kern } = testKern();
  const marc = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe } = kern.stufen.stufeAnlegen(marc.benutzer.id, { name: 'Abi 2027' });
  const z = kern.stufen.zugriff(marc.benutzer.id, stufe.id);

  assert.equal(z.istAdmin, true);
  assert.deepEqual(z.rollen, { finanzen: 'leitung', abizeitung: 'leitung' });
  assert.deepEqual(z.vorlaeufig, { finanzen: true, abizeitung: true });

  // Er kann damit sofort arbeiten
  assert.ok(kern.finanzen.einstellungenSetzen(marc.benutzer.id, stufe.id, { ziel: '8000' }));
  assert.ok(kern.abizeitung.frageAnlegen(marc.benutzer.id, stufe.id, { text: 'Spitzname?' }));
});

test('Die vorläufige Leitung endet, sobald jemand die echte annimmt – nur im selben Bereich', async () => {
  const { kern } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, a = anna.benutzer.id, s = stufe.id;

  const ergebnis = rolleGeben(kern, m, s, a, 'finanzen', 'leitung');
  assert.equal(ergebnis.vorlaeufigeBeendet, 'Marc');

  const marc = kern.stufen.zugriff(m, s);
  assert.equal(marc.rollen.finanzen, undefined, 'Finanzleitung ist weg');
  assert.equal(marc.rollen.abizeitung, 'leitung', 'die Abizeitung bleibt unberührt');
  assert.equal(marc.istAdmin, true, 'Admin bleibt er dauerhaft');

  assert.throws(() => kern.finanzen.einstellungenSetzen(m, s, { ziel: '1' }), fehlerCode('NUR_FINANZLEITUNG'));
  assert.ok(kern.finanzen.einstellungenSetzen(a, s, { ziel: '9000' }));
});

test('Eine echte Leitung behält ihre Rolle, wenn sie eine zweite ernennt', async () => {
  const u = await stufeMitLeitungen();
  rolleGeben(u.kern, u.a, u.s, u.c, 'finanzen', 'leitung');

  assert.equal(u.kern.stufen.zugriff(u.a, u.s).rollen.finanzen, 'leitung', 'Anna bleibt Leitung');
  assert.equal(u.kern.stufen.zugriff(u.c, u.s).rollen.finanzen, 'leitung');
  assert.equal(u.kern.stufen.leitungen(u.c, u.s, 'finanzen').leitungen.length, 2);
});

test('Stufen-Admins haben in den Bereichen nichts zu sagen', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, s, c } = u;

  assert.throws(() => kern.finanzen.buchungAnlegen(m, s, { art: 'einnahme', topf: 'bar', betrag: '10' }),
    fehlerCode('NUR_BEARBEITER'));
  assert.throws(() => kern.abizeitung.frageAnlegen(m, s, { text: 'Noch eine?' }), fehlerCode('NUR_REDAKTION'));
  assert.throws(() => kern.abizeitung.meldungen(m, s), fehlerCode('NUR_REDAKTIONSLEITUNG'));
  assert.throws(() => kern.abizeitung.phaseSetzen(m, s, 'pruefen'), fehlerCode('NUR_REDAKTIONSLEITUNG'));

  // Und er kann dort auch keine Rollen vergeben
  assert.throws(() => kern.stufen.rolleVorschlagen(m, s, c, 'finanzen', 'bearbeiter'), fehlerCode('NUR_LEITUNG'));
  assert.throws(() => kern.stufen.rolleHerabsetzen(m, s, u.a, 'finanzen', 'zuschauer'), fehlerCode('NUR_LEITUNG'));

  // Die Kasse ansehen darf er wie jedes Mitglied
  assert.ok(kern.finanzen.uebersicht(m, s));
  assert.equal(kern.finanzen.uebersicht(m, s).darfBuchen, false);
});

test('Keine Leitung regiert in den anderen Bereich hinein', async () => {
  const u = await stufeMitLeitungen();
  const { kern, a, b, c, s } = u;

  // Anna führt die Kasse, hat aber in der Abizeitung nichts zu melden
  assert.throws(() => kern.stufen.rolleVorschlagen(a, s, c, 'abizeitung', 'redaktion'), fehlerCode('NUR_LEITUNG'));
  assert.throws(() => kern.abizeitung.phaseSetzen(a, s, 'pruefen'), fehlerCode('NUR_REDAKTIONSLEITUNG'));
  // und umgekehrt
  assert.throws(() => kern.stufen.rolleVorschlagen(b, s, c, 'finanzen', 'bearbeiter'), fehlerCode('NUR_LEITUNG'));
  assert.throws(() => kern.finanzen.einstellungenSetzen(b, s, { ziel: '1' }), fehlerCode('NUR_FINANZLEITUNG'));
});

test('Eine Person hält nur eine Leitung: Wechseln heißt abgeben', async () => {
  const u = await stufeMitLeitungen();
  const { kern, a, b, s } = u;

  // Ben (Redaktionsleitung) schlägt Anna als weitere Redaktionsleitung vor
  const { vorschlag } = kern.stufen.rolleVorschlagen(b, s, a, 'abizeitung', 'leitung');
  const meine = kern.stufen.meineVorschlaege(a, s).vorschlaege;
  assert.equal(meine.length, 1);
  assert.equal(meine[0].gibtAb, 'Finanzleitung', 'Anna sieht vorher, was sie dabei verliert');

  const ergebnis = kern.stufen.vorschlagBeantworten(a, s, vorschlag.id, 'annehmen');
  assert.deepEqual(ergebnis.abgegeben, ['finanzen']);

  const annaJetzt = kern.stufen.zugriff(a, s);
  assert.equal(annaJetzt.rollen.abizeitung, 'leitung');
  assert.equal(annaJetzt.rollen.finanzen, undefined);
  assert.equal(kern.stufen.leitungen(a, s, 'finanzen').leitungen.length, 0, 'die Kasse ist jetzt führungslos');
});

test('Wer Admin wird, gibt die Admin-Rolle ab, wenn er eine Leitung annimmt', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, a, b, s } = u;

  // Marc wird zusätzlich als Redaktionsleitung vorgeschlagen
  const { vorschlag } = kern.stufen.rolleVorschlagen(b, s, m, 'abizeitung', 'leitung');
  assert.equal(kern.stufen.meineVorschlaege(m, s).vorschlaege[0].gibtAb, 'Stufen-Admin');

  const ergebnis = kern.stufen.vorschlagBeantworten(m, s, vorschlag.id, 'annehmen');
  assert.deepEqual(ergebnis.abgegeben, ['stufe']);
  assert.equal(kern.stufen.zugriff(m, s).istAdmin, false);
  assert.equal(kern.stufen.zugriff(m, s).rollen.abizeitung, 'leitung');
});

test('Vorschläge: annehmen, ablehnen, zurückziehen, ersetzen', async () => {
  const u = await stufeMitLeitungen();
  const { kern, a, c, s } = u;

  // Ablehnen ändert nichts
  const erster = kern.stufen.rolleVorschlagen(a, s, c, 'finanzen', 'bearbeiter').vorschlag;
  kern.stufen.vorschlagBeantworten(c, s, erster.id, 'ablehnen');
  assert.deepEqual(kern.stufen.zugriff(c, s).rollen, {});
  assert.equal(kern.stufen.meineVorschlaege(c, s).vorschlaege.length, 0);
  assert.throws(() => kern.stufen.vorschlagBeantworten(c, s, erster.id, 'annehmen'),
    fehlerCode('VORSCHLAG_NICHT_GEFUNDEN'));

  // Ein neuer Vorschlag ersetzt den alten
  const zweiter = kern.stufen.rolleVorschlagen(a, s, c, 'finanzen', 'bearbeiter').vorschlag;
  const dritter = kern.stufen.rolleVorschlagen(a, s, c, 'finanzen', 'leitung').vorschlag;
  assert.equal(kern.stufen.meineVorschlaege(c, s).vorschlaege.length, 1);
  assert.throws(() => kern.stufen.vorschlagBeantworten(c, s, zweiter.id, 'annehmen'),
    fehlerCode('VORSCHLAG_NICHT_GEFUNDEN'));

  // Zurückziehen kann nur, wer ihn gemacht hat
  assert.throws(() => kern.stufen.vorschlagZurueckziehen(c, s, dritter.id), fehlerCode('NICHT_DEIN_VORSCHLAG'));
  kern.stufen.vorschlagZurueckziehen(a, s, dritter.id);
  assert.equal(kern.stufen.meineVorschlaege(c, s).vorschlaege.length, 0);
});

test('Fremde Vorschläge lassen sich nicht annehmen', async () => {
  const u = await stufeMitLeitungen();
  const { kern, a, b, c, s } = u;
  const { vorschlag } = kern.stufen.rolleVorschlagen(a, s, c, 'finanzen', 'bearbeiter');

  assert.throws(() => kern.stufen.vorschlagBeantworten(b, s, vorschlag.id, 'annehmen'),
    fehlerCode('VORSCHLAG_NICHT_GEFUNDEN'));
  assert.equal(kern.stufen.zugriff(b, s).rollen.finanzen, undefined);
  assert.equal(kern.stufen.meineVorschlaege(b, s).vorschlaege.length, 0, 'er sieht ihn nicht einmal');
});

test('Vorschläge verfallen nach 14 Tagen', async () => {
  const { kern, uhr } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, a = anna.benutzer.id, s = stufe.id;
  const { vorschlag } = kern.stufen.rolleVorschlagen(m, s, a, 'finanzen', 'bearbeiter');

  uhr.vorspulen(13 * TAG);
  assert.equal(kern.stufen.meineVorschlaege(a, s).vorschlaege.length, 1);

  uhr.vorspulen(2 * TAG);
  assert.equal(kern.stufen.meineVorschlaege(a, s).vorschlaege.length, 0);
  assert.throws(() => kern.stufen.vorschlagBeantworten(a, s, vorschlag.id, 'annehmen'),
    fehlerCode('VORSCHLAG_NICHT_GEFUNDEN'));
  assert.equal(kern.stufen.abgelaufeneVorschlaegeLoeschen(), 1);
});

test('Sich selbst vorschlagen geht nicht, Herabsetzen schon', async () => {
  const u = await stufeMitLeitungen();
  const { kern, a, c, s } = u;

  assert.throws(() => kern.stufen.rolleVorschlagen(a, s, a, 'finanzen', 'leitung'), fehlerCode('SELBST_VORSCHLAGEN'));
  rolleGeben(kern, a, s, c, 'finanzen', 'bearbeiter');
  assert.ok(kern.stufen.rolleHerabsetzen(a, s, c, 'finanzen', 'zuschauer'));
  assert.throws(() => kern.stufen.rolleHerabsetzen(a, s, c, 'finanzen', 'leitung'),
    fehlerCode('BEFOERDERUNG_VORSCHLAGEN'));
});

test('Eine Leitung kann eine gleichrangige nicht absetzen', async () => {
  const u = await stufeMitLeitungen();
  const { kern, a, c, s } = u;
  rolleGeben(kern, a, s, c, 'finanzen', 'leitung');

  assert.throws(() => kern.stufen.rolleHerabsetzen(a, s, c, 'finanzen', 'bearbeiter'),
    fehlerCode('LEITUNG_NICHT_ABSETZBAR'));

  // Sich selbst zurückziehen geht, solange jemand anderes übrig bleibt
  assert.ok(kern.stufen.rolleHerabsetzen(a, s, a, 'finanzen', 'zuschauer'));
  assert.equal(kern.stufen.leitungen(c, s, 'finanzen').leitungen.length, 1);
  assert.throws(() => kern.stufen.rolleHerabsetzen(c, s, c, 'finanzen', 'zuschauer'),
    fehlerCode('LETZTE_LEITUNG'));
});

test('Notausgang: nur bei führungslosem Bereich, und dann direkt', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, a, c, s } = u;

  assert.throws(() => kern.stufen.notleitungBestimmen(m, s, c, 'finanzen'), fehlerCode('LEITUNG_VORHANDEN'));

  // Anna wird gesperrt, damit ist die Kasse führungslos
  kern.stufen.mitgliedSperren(m, s, a);
  assert.equal(kern.stufen.leitungen(m, s, 'finanzen').leitungen.length, 0);

  const ergebnis = kern.stufen.notleitungBestimmen(m, s, c, 'finanzen');
  assert.equal(ergebnis.gesetzt, true);
  assert.equal(kern.stufen.zugriff(c, s).rollen.finanzen, 'leitung', 'ohne Zustimmung, weil sonst nichts geht');
  assert.throws(() => kern.stufen.notleitungBestimmen(m, s, u.b, 'finanzen'), fehlerCode('LEITUNG_VORHANDEN'));
});

test('Ernennt ein Admin sich selbst zur Notleitung, verliert er die Admin-Rolle', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, a, s } = u;
  kern.stufen.mitgliedSperren(m, s, a);

  const ergebnis = kern.stufen.notleitungBestimmen(m, s, m, 'finanzen');
  assert.deepEqual(ergebnis.abgegeben, ['stufe']);
  assert.equal(kern.stufen.zugriff(m, s).istAdmin, false);
  assert.equal(kern.stufen.zugriff(m, s).rollen.finanzen, 'leitung');
});

test('Sperren und Entfernen nehmen alle Rollen mit und beenden Vorschläge', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, a, c, s, beitrittscode } = u;
  const { vorschlag } = kern.stufen.rolleVorschlagen(a, s, c, 'finanzen', 'bearbeiter');

  kern.stufen.mitgliedSperren(m, s, a);
  assert.equal(kern.stufen.meineVorschlaege(c, s).vorschlaege.length, 0, 'ihr Vorschlag ist hinfällig');
  assert.throws(() => kern.stufen.vorschlagBeantworten(c, s, vorschlag.id, 'annehmen'),
    fehlerCode('VORSCHLAG_NICHT_GEFUNDEN'));

  // Nach dem Entsperren und Wiederbeitritt ist die Leitung weg
  kern.stufen.mitgliedEntsperren(m, s, a);
  kern.stufen.beitreten(a, beitrittscode);
  assert.deepEqual(kern.stufen.zugriff(a, s).rollen, {});
});

test('Für Leitungen gibt es keine Reset-Codes', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, a, c, s } = u;
  // Anna braucht ein Passwort, sonst greift eine andere Prüfung zuerst
  await kern.konten.passwortSetzen(a, { neuesPasswort: 'anna12345' });
  await kern.konten.passwortSetzen(c, { neuesPasswort: 'carla1234' });

  assert.throws(() => kern.stufen.resetCodeErzeugen(m, s, a), fehlerCode('RESET_FUER_LEITUNG'));
  assert.ok(kern.stufen.resetCodeErzeugen(m, s, c), 'für einfache Mitglieder weiterhin möglich');
});

test('Die Mitgliederliste sehen Admins und Leitungen, sonst niemand', async () => {
  const u = await stufeMitLeitungen();
  const { kern, m, a, b, c, s } = u;

  assert.ok(kern.stufen.mitgliederListe(m, s), 'Admin');
  assert.ok(kern.stufen.mitgliederListe(a, s), 'Finanzleitung');
  assert.ok(kern.stufen.mitgliederListe(b, s), 'Redaktionsleitung');
  assert.throws(() => kern.stufen.mitgliederListe(c, s), fehlerCode('NUR_ADMIN'));

  const liste = kern.stufen.mitgliederListe(m, s);
  const anna = liste.find((x) => x.benutzername === 'Anna');
  assert.equal(anna.rollen.finanzen, 'leitung');
  assert.deepEqual(anna.vorlaeufig, {});
});

test('Bestehende Stufen werden beim Update umgestellt', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const ordner = mkdtempSync(join(tmpdir(), 'abi-umstellung-'));
  t.after(() => rmSync(ordner, { recursive: true, force: true }));
  const datei = join(ordner, 'abi.db');

  // Eine Datenbank im alten Zustand nachbauen: zwei Admins, keine Leitungen
  const alt = datenbankOeffnen(datei);
  alt.exec("DELETE FROM intern WHERE schluessel = 'rollen_umstellung'");
  alt.exec("INSERT INTO benutzer (id, benutzername, schluessel, passwort_hash, erstellt_am) VALUES (1,'Marc','marc','x','2026-01-01'), (2,'Anna','anna','x','2026-01-02')");
  alt.exec("INSERT INTO stufen (id, name, beitrittscode, erstellt_von, erstellt_am) VALUES (1,'Abi 2027','ABCD2345',1,'2026-01-01')");
  alt.exec("INSERT INTO mitgliedschaften (id, stufe_id, benutzer_id, ist_admin, beigetreten_am) VALUES (1,1,1,1,'2026-01-01'), (2,1,2,1,'2026-02-01')");
  alt.exec("INSERT INTO rollen (mitgliedschaft_id, modul, rolle) VALUES (2,'finanzen','bearbeiter')");
  alt.close();

  const kern = erstelleKern({ dbPfad: datei });
  const marc = kern.stufen.zugriff(1, 1);
  assert.equal(marc.istAdmin, true, 'Admins bleiben Admins');
  assert.deepEqual(marc.rollen, { finanzen: 'leitung', abizeitung: 'leitung' },
    'der älteste Admin bekommt in beiden Bereichen eine vorläufige Leitung');
  assert.deepEqual(marc.vorlaeufig, { finanzen: true, abizeitung: true });

  const anna = kern.stufen.zugriff(2, 1);
  assert.equal(anna.istAdmin, true);
  assert.equal(anna.rollen.finanzen, 'bearbeiter', 'vorhandene Rollen bleiben unangetastet');
  assert.equal(anna.rollen.abizeitung, undefined, 'nur der älteste Admin bekommt die vorläufige Leitung');

  // Niemand ist ausgesperrt: Marc kann sofort arbeiten
  assert.ok(kern.finanzen.einstellungenSetzen(1, 1, { ziel: '8000' }));
  kern.db.exec("DELETE FROM rollen WHERE modul = 'finanzen'");
  kern.schliessen();

  // Ein zweiter Start stellt nichts wieder her – die Umstellung läuft nur einmal
  const nochmal = erstelleKern({ dbPfad: datei });
  assert.equal(nochmal.stufen.zugriff(1, 1).rollen.finanzen, undefined);
  assert.equal(nochmal.stufen.zugriff(1, 1).rollen.abizeitung, 'leitung');
  nochmal.schliessen();
});
