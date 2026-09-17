import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { erstelleKern } from '../server/kern/index.js';
import { rolleGeben } from './hilfen.js';

const fehlerCode = (code) => (e) => e.code === code;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 9)]);

// Stufe mit Inhalten in allen Bereichen, damit das Löschen etwas zu tun hat
async function volleStufe(t) {
  const ordner = mkdtempSync(join(tmpdir(), 'abi-loeschen-'));
  t.after(() => rmSync(ordner, { recursive: true, force: true }));
  const kern = erstelleKern({ fotoOrdner: ordner });

  const marc = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = kern.stufen.stufeAnlegen(marc.benutzer.id, { name: 'Abi 2027' });
  const anna = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Anna', passwort: 'anna12345' });
  const ben = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Ben' });
  const m = marc.benutzer.id, a = anna.benutzer.id, b = ben.benutzer.id, s = stufe.id;

  const frage = kern.abizeitung.frageAnlegen(m, s, { text: 'Spitzname?' }).frage;
  kern.abizeitung.antwortSpeichern(a, s, frage.id, 'Anni');
  kern.abizeitung.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: a, text: 'Über Anna' });
  kern.abizeitung.beitragAnlegen(a, s, { typ: 'kommentar', ueberBenutzerId: b, text: 'Von Anna über Ben' });
  kern.abizeitung.fotoHochladen(b, s, { daten: JPEG, beschreibung: 'Anna auf der Fahrt', ueberBenutzerId: a });
  kern.abizeitung.fotoHochladen(a, s, { daten: JPEG, beschreibung: 'Gruppenbild' });
  const umfrage = kern.abizeitung.umfrageAnlegen(m, s, { frage: 'Wer?' }).umfrage;
  kern.abizeitung.stimmen(a, s, umfrage.id, { zielBenutzerId: b });
  kern.finanzen.buchungAnlegen(m, s, { art: 'einnahme', topf: 'bar', betrag: '250', datum: '2026-09-01' });

  const dateien = () => {
    try { return readdirSync(join(ordner, String(s))); } catch { return []; }
  };
  return { kern, m, a, b, s, ordner, dateien, beitrittscode, umfrage };
}

test('Konto löschen entfernt die Person und was über sie geschrieben wurde', async (t) => {
  const u = await volleStufe(t);
  assert.equal(u.dateien().length, 2);

  const ergebnis = await u.kern.konten.kontoLoeschen(u.a, { passwort: 'anna12345' });
  assert.equal(ergebnis.geloescht, true);

  // Anmelden geht nicht mehr
  await assert.rejects(u.kern.konten.anmelden({ benutzername: 'Anna', passwort: 'anna12345' }),
    fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
  assert.throws(() => u.kern.stufen.zugriff(u.a, u.s), fehlerCode('KEIN_ZUGRIFF'));

  // Der Kommentar über sie ist weg, ihr eigener über Ben bleibt
  const kommentare = u.kern.abizeitung.sammlung(u.m, u.s, 'kommentar').beitraege;
  assert.deepEqual(kommentare.map((k) => k.text), ['Von Anna über Ben']);
  assert.equal(u.kern.abizeitung.ueberMich(u.b, u.s).beitraege.length, 1, 'was sie geschrieben hat, bleibt stehen');

  // Das Foto mit ihr ist samt Datei weg, das Gruppenbild bleibt
  const fotos = u.kern.abizeitung.fotos(u.m, u.s).fotos;
  assert.deepEqual(fotos.map((f) => f.text), ['Gruppenbild']);
  assert.equal(u.dateien().length, 1, 'die Bilddatei mit ihr ist gelöscht, das Gruppenbild bleibt nutzbar');
  const gruppenbild = u.kern.abizeitung.fotos(u.m, u.s).fotos[0];
  assert.ok(u.kern.abizeitung.fotoDatei(u.m, u.s, gruppenbild.id), 'und lässt sich weiter abrufen');

  // Steckbrief-Antwort und Stimme verschwinden ebenfalls
  assert.equal(u.kern.stufen.mitgliederNamen(u.m, u.s).mitglieder.length, 2);
  u.kern.abizeitung.umfrageSchliessen(u.m, u.s, u.umfrage.id);
  assert.deepEqual(u.kern.abizeitung.umfragen(u.m, u.s).umfragen[0].ergebnis, [],
    'ihre Stimme zählt nicht mehr mit');

  // Die Kasse bleibt unangetastet
  assert.equal(u.kern.finanzen.uebersicht(u.m, u.s).gesamtCent, 25000);
});

test('Löschen braucht eine Bestätigung', async (t) => {
  const u = await volleStufe(t);

  await assert.rejects(u.kern.konten.kontoLoeschen(u.a, { passwort: 'falsch123' }), fehlerCode('PASSWORT_FALSCH'));
  await assert.rejects(u.kern.konten.kontoLoeschen(u.a, {}), fehlerCode('PASSWORT_FALSCH'));
  assert.ok(u.kern.stufen.zugriff(u.a, u.s), 'nichts passiert');

  // Ohne Passwort bestätigt man mit dem eigenen Namen
  await assert.rejects(u.kern.konten.kontoLoeschen(u.b, { benutzername: 'Anna' }), fehlerCode('BESTAETIGUNG_FEHLT'));
  await assert.rejects(u.kern.konten.kontoLoeschen(u.b, {}), fehlerCode('BESTAETIGUNG_FEHLT'));
  assert.ok(await u.kern.konten.kontoLoeschen(u.b, { benutzername: '  ben  ' }), 'Schreibweise egal');
});

test('Der einzige Admin einer Stufe kann sein Konto nicht löschen', async (t) => {
  const u = await volleStufe(t);

  await assert.rejects(u.kern.konten.kontoLoeschen(u.m, { passwort: 'geheim123' }),
    (f) => f.code === 'LETZTER_ADMIN_STUFE' && f.message.includes('Abi 2027'));

  // Nach der Übergabe geht es
  const vorschlag = u.kern.stufen.adminVorschlagen(u.m, u.s, u.a).vorschlag;
  u.kern.stufen.vorschlagBeantworten(u.a, u.s, vorschlag.id, 'annehmen');
  assert.ok(await u.kern.konten.kontoLoeschen(u.m, { passwort: 'geheim123' }));
  assert.equal(u.kern.stufen.zugriff(u.a, u.s).istAdmin, true, 'die Stufe hat weiter einen Admin');
});

test('Stufe löschen entfernt alles, auch die Bilddateien', async (t) => {
  const u = await volleStufe(t);
  assert.equal(u.dateien().length, 2);

  assert.throws(() => u.kern.stufen.stufeLoeschen(u.m, u.s, { name: 'Abi 2026' }), fehlerCode('BESTAETIGUNG_FEHLT'));
  assert.throws(() => u.kern.stufen.stufeLoeschen(u.m, u.s, {}), fehlerCode('BESTAETIGUNG_FEHLT'));
  assert.throws(() => u.kern.stufen.stufeLoeschen(u.a, u.s, { name: 'Abi 2027' }), fehlerCode('NUR_ADMIN'));

  const ergebnis = u.kern.stufen.stufeLoeschen(u.m, u.s, { name: '  Abi 2027  ' });
  assert.equal(ergebnis.geloescht, true);
  assert.equal(ergebnis.bilder, 2);

  assert.deepEqual(u.kern.stufen.meineStufen(u.m), []);
  assert.throws(() => u.kern.finanzen.uebersicht(u.m, u.s), fehlerCode('KEIN_ZUGRIFF'));
  assert.equal(existsSync(join(u.ordner, String(u.s))), false, 'der Bilderordner ist weg');

  // Die Konten bleiben bestehen
  assert.ok(await u.kern.konten.anmelden({ benutzername: 'Marc', passwort: 'geheim123' }));
});

test('In der Datenbank bleibt nach dem Löschen nichts zurück', async (t) => {
  const u = await volleStufe(t);
  const zaehlen = (tabelle) => u.kern.db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle}`).get().n;

  assert.ok(zaehlen('abi_beitraege') > 0 && zaehlen('buchungen') > 0 && zaehlen('abi_stimmen') > 0);
  u.kern.stufen.stufeLoeschen(u.m, u.s, { name: 'Abi 2027' });

  for (const tabelle of ['mitgliedschaften', 'rollen', 'abi_beitraege', 'abi_antworten', 'abi_stimmen',
    'abi_umfragen', 'abi_fragen', 'buchungen', 'protokoll', 'rollen_vorschlaege']) {
    assert.equal(zaehlen(tabelle), 0, `${tabelle} ist leer`);
  }
  assert.equal(zaehlen('benutzer'), 3, 'die Konten selbst bleiben');
});

test('Ohne eingerichteten Bilderordner funktioniert das Löschen trotzdem', async () => {
  const kern = erstelleKern(); // ohne fotoOrdner
  const marc = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = kern.stufen.stufeAnlegen(marc.benutzer.id, { name: 'Abi 2027' });
  const anna = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Anna' });

  assert.ok(await kern.konten.kontoLoeschen(anna.benutzer.id, { benutzername: 'Anna' }));
  assert.ok(kern.stufen.stufeLoeschen(marc.benutzer.id, stufe.id, { name: 'Abi 2027' }));
});

test('Die Stufe löscht nur, wer der einzige Admin ist', async (t) => {
  const u = await volleStufe(t);
  const vorschlag = u.kern.stufen.adminVorschlagen(u.m, u.s, u.a).vorschlag;
  u.kern.stufen.vorschlagBeantworten(u.a, u.s, vorschlag.id, 'annehmen');

  assert.throws(() => u.kern.stufen.stufeLoeschen(u.m, u.s, { name: 'Abi 2027' }),
    (f) => f.code === 'WEITERE_ADMINS' && f.message.includes('Anna'));
  assert.throws(() => u.kern.stufen.stufeLoeschen(u.a, u.s, { name: 'Abi 2027' }), fehlerCode('WEITERE_ADMINS'));

  // Erst wenn Anna ihre Rolle freiwillig zurückgibt
  u.kern.stufen.adminZurueckgeben(u.a, u.s);
  assert.ok(u.kern.stufen.stufeLoeschen(u.m, u.s, { name: 'Abi 2027' }));
});

test('Ein Admin kann einen anderen weder entfernen noch sperren', async (t) => {
  const u = await volleStufe(t);
  const vorschlag = u.kern.stufen.adminVorschlagen(u.m, u.s, u.a).vorschlag;
  u.kern.stufen.vorschlagBeantworten(u.a, u.s, vorschlag.id, 'annehmen');

  // Sonst könnte er sich zum einzigen Admin machen und dann alles löschen
  assert.throws(() => u.kern.stufen.mitgliedEntfernen(u.m, u.s, u.a), fehlerCode('ADMIN_NICHT_ENTFERNBAR'));
  assert.throws(() => u.kern.stufen.mitgliedSperren(u.m, u.s, u.a), fehlerCode('ADMIN_NICHT_ENTFERNBAR'));
  assert.equal(u.kern.stufen.zugriff(u.a, u.s).istAdmin, true);

  // Einfache Mitglieder weiterhin schon, und selbst gehen geht auch
  assert.ok(u.kern.stufen.mitgliedSperren(u.m, u.s, u.b));
  assert.ok(u.kern.stufen.mitgliedEntfernen(u.a, u.s, u.a), 'die Stufe selbst verlassen');
});
