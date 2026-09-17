import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testKern, stufeMitMitgliedern, STUNDE, rolleGeben } from './hilfen.js';

const fehlerCode = (code) => (e) => e.code === code;

test('Stufe anlegen braucht ein Passwort', async () => {
  const { kern } = testKern();
  const ohne = await kern.konten.registrieren({ benutzername: 'Anna' });
  assert.throws(() => kern.stufen.stufeAnlegen(ohne.benutzer.id, { name: 'Abi 2027' }), fehlerCode('PASSWORT_ERFORDERLICH'));

  const mit = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = kern.stufen.stufeAnlegen(mit.benutzer.id, { name: 'Abi 2027' });
  assert.match(beitrittscode, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.equal(kern.stufen.zugriff(mit.benutzer.id, stufe.id).istAdmin, true);
});

test('Beitreten: neues Konto, bestehendes Konto, Code-Schreibweise, doppelt', async () => {
  const { kern } = testKern();
  const { admin, stufe, beitrittscode, anna } = await stufeMitMitgliedern(kern);
  assert.equal(anna.neu, true);
  assert.equal(kern.stufen.zugriff(anna.benutzer.id, stufe.id).istAdmin, false);

  const carla = await kern.konten.registrieren({ benutzername: 'Carla' });
  const klein = beitrittscode.toLowerCase().replace('-', ' ');
  assert.equal(kern.stufen.beitreten(carla.benutzer.id, klein).neu, true);
  assert.equal(kern.stufen.beitreten(carla.benutzer.id, beitrittscode).neu, false);

  assert.deepEqual(kern.stufen.meineStufen(carla.benutzer.id), [{ id: stufe.id, name: 'Abi 2027', istAdmin: false }]);
  assert.equal(kern.stufen.mitgliederListe(admin.benutzer.id, stufe.id).length, 4);
});

test('Falscher Code legt kein Konto an', async () => {
  const { kern } = testKern();
  await stufeMitMitgliedern(kern);
  await assert.rejects(kern.stufen.beitretenMitNeuemKonto({ code: 'AAAA-AAAA', benutzername: 'Dora' }), fehlerCode('CODE_UNGUELTIG'));
  const dora = await kern.konten.registrieren({ benutzername: 'Dora' });
  assert.equal(dora.benutzer.benutzername, 'Dora', 'Name ist noch frei');
});

test('Nur Admins sehen den Code und dürfen verwalten', async () => {
  const { kern } = testKern();
  const { admin, stufe, anna, ben } = await stufeMitMitgliedern(kern);
  assert.equal(kern.stufen.stufeDetails(anna.benutzer.id, stufe.id).beitrittscode, null);
  assert.ok(kern.stufen.stufeDetails(admin.benutzer.id, stufe.id).beitrittscode);

  const a = anna.benutzer.id, b = ben.benutzer.id, s = stufe.id;
  assert.throws(() => kern.stufen.mitgliederListe(a, s), fehlerCode('NUR_ADMIN'));
  assert.throws(() => rolleGeben(kern, a, s, b, 'finanzen', 'bearbeiter'), fehlerCode('NUR_LEITUNG'));
  assert.throws(() => kern.stufen.mitgliedEntfernen(a, s, b), fehlerCode('NUR_ADMIN'));
  assert.throws(() => kern.stufen.mitgliedSperren(a, s, b), fehlerCode('NUR_ADMIN'));
  assert.throws(() => kern.stufen.beitrittscodeErneuern(a, s), fehlerCode('NUR_ADMIN'));
  assert.throws(() => kern.stufen.resetCodeErzeugen(a, s, b), fehlerCode('NUR_ADMIN'));
  assert.throws(() => kern.stufen.protokollLesen(a, s), fehlerCode('NUR_ADMIN'));
});

test('Fremde haben keinen Zugriff, auch nicht auf nicht existierende Stufen', async () => {
  const { kern } = testKern();
  const { stufe } = await stufeMitMitgliedern(kern);
  const fremd = await kern.konten.registrieren({ benutzername: 'Fremd' });
  assert.throws(() => kern.stufen.stufeDetails(fremd.benutzer.id, stufe.id), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => kern.stufen.stufeDetails(fremd.benutzer.id, 9999), fehlerCode('KEIN_ZUGRIFF'));
});

test('Rollen: Bearbeiter ernennen und zurücksetzen', async () => {
  const { kern } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, a = anna.benutzer.id, s = stufe.id;

  assert.equal(rolleGeben(kern, m, s, a, 'finanzen', 'bearbeiter').angenommen, true);
  assert.deepEqual(kern.stufen.zugriff(a, s).rollen, { finanzen: 'bearbeiter' });
  assert.throws(() => rolleGeben(kern, m, s, a, 'finanzen', 'bearbeiter'), fehlerCode('KEINE_BEFOERDERUNG'),
    'dieselbe Rolle noch einmal ist keine Beförderung');
  // Herabsetzen wirkt sofort, ohne Vorschlag
  kern.stufen.rolleHerabsetzen(m, s, a, 'finanzen', 'zuschauer');
  assert.deepEqual(kern.stufen.zugriff(a, s).rollen, {});

  assert.throws(() => rolleGeben(kern, m, s, a, 'kantine', 'bearbeiter'), fehlerCode('MODUL_UNBEKANNT'));
  assert.throws(() => rolleGeben(kern, m, s, a, 'finanzen', 'chef'), fehlerCode('ROLLE_UNBEKANNT'));
});

test('Entfernen wirkt sofort, Wiederbeitritt per Code ist möglich', async () => {
  const { kern } = testKern();
  const { admin, stufe, beitrittscode, anna } = await stufeMitMitgliedern(kern);
  const a = anna.benutzer.id, s = stufe.id;
  rolleGeben(kern, admin.benutzer.id, s, a, 'finanzen', 'bearbeiter');

  kern.stufen.mitgliedEntfernen(admin.benutzer.id, s, a);
  assert.throws(() => kern.stufen.zugriff(a, s), fehlerCode('KEIN_ZUGRIFF'));

  kern.stufen.beitreten(a, beitrittscode);
  assert.deepEqual(kern.stufen.zugriff(a, s).rollen, {}, 'Bearbeiter-Rolle kommt nicht zurück');
});

test('Sperren verhindert Wiederbeitritt; Entsperren erlaubt ihn wieder', async () => {
  const { kern } = testKern();
  const { admin, stufe, beitrittscode, anna } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, a = anna.benutzer.id, s = stufe.id;

  rolleGeben(kern, m, s, a, 'finanzen', 'bearbeiter');
  kern.stufen.mitgliedSperren(m, s, a);
  assert.throws(() => kern.stufen.zugriff(a, s), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => kern.stufen.beitreten(a, beitrittscode), fehlerCode('GESPERRT'));
  assert.deepEqual(kern.stufen.meineStufen(a), []);
  assert.throws(() => kern.stufen.mitgliedEntfernen(m, s, a), fehlerCode('MITGLIED_GESPERRT'));
  assert.throws(() => kern.stufen.mitgliedSperren(m, s, m), fehlerCode('SELBST_SPERREN'));

  const liste = kern.stufen.mitgliederListe(m, s);
  assert.equal(liste.at(-1).benutzername, 'Anna', 'Gesperrte stehen am Ende');
  assert.deepEqual(liste.at(-1).rollen, {}, 'Rollen wurden entfernt');

  kern.stufen.mitgliedEntsperren(m, s, a);
  assert.equal(kern.stufen.beitreten(a, beitrittscode).neu, true);
});

test('Code erneuern macht den alten ungültig', async () => {
  const { kern } = testKern();
  const { admin, stufe, beitrittscode } = await stufeMitMitgliedern(kern);
  const { beitrittscode: neu } = kern.stufen.beitrittscodeErneuern(admin.benutzer.id, stufe.id);
  assert.notEqual(neu, beitrittscode);
  await assert.rejects(kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Dora' }), fehlerCode('CODE_UNGUELTIG'));
  const dora = await kern.stufen.beitretenMitNeuemKonto({ code: neu, benutzername: 'Dora' });
  assert.equal(dora.stufe.id, stufe.id);
});

test('Mindestens ein Admin bleibt immer', async () => {
  const { kern } = testKern();
  const { admin, stufe, ben } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, b = ben.benutzer.id, s = stufe.id;

  assert.throws(() => kern.stufen.mitgliedEntfernen(m, s, m), fehlerCode('LETZTER_ADMIN'));
  assert.throws(() => kern.stufen.adminZurueckgeben(m, s), fehlerCode('LETZTER_ADMIN'));

  const vorschlag = kern.stufen.adminVorschlagen(m, s, b).vorschlag;
  kern.stufen.vorschlagBeantworten(b, s, vorschlag.id, 'annehmen');
  kern.stufen.mitgliedEntfernen(m, s, m); // Marc verlässt die Stufe
  assert.equal(kern.stufen.zugriff(b, s).istAdmin, true);
  assert.throws(() => kern.stufen.zugriff(m, s), fehlerCode('KEIN_ZUGRIFF'));
});

test('Zuschauer können die Stufe selbst verlassen', async () => {
  const { kern } = testKern();
  const { stufe, anna, ben } = await stufeMitMitgliedern(kern);
  kern.stufen.mitgliedEntfernen(anna.benutzer.id, stufe.id, anna.benutzer.id);
  assert.throws(() => kern.stufen.zugriff(anna.benutzer.id, stufe.id), fehlerCode('KEIN_ZUGRIFF'));
  assert.ok(kern.stufen.zugriff(ben.benutzer.id, stufe.id));
});

test('Reset-Code: Passwort setzen, alte Geräte abmelden, nur einmal nutzbar', async () => {
  const { kern } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const { code } = kern.stufen.resetCodeErzeugen(admin.benutzer.id, stufe.id, anna.benutzer.id);
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  await assert.rejects(kern.stufen.resetEinloesen({ benutzername: 'Ben', code, neuesPasswort: 'anna12345' }), fehlerCode('RESET_UNGUELTIG'));
  const neu = await kern.stufen.resetEinloesen({ benutzername: 'anna', code: code.toLowerCase(), neuesPasswort: 'anna12345' });
  assert.equal(neu.benutzer.hatPasswort, true);
  assert.equal(kern.konten.sitzungPruefen(anna.token), null, 'altes Gerät abgemeldet');
  assert.ok(kern.konten.sitzungPruefen(neu.token));
  await kern.konten.anmelden({ benutzername: 'Anna', passwort: 'anna12345' });

  await assert.rejects(kern.stufen.resetEinloesen({ benutzername: 'Anna', code, neuesPasswort: 'nochmal123' }), fehlerCode('RESET_UNGUELTIG'));
});

test('Reset-Code läuft nach 24 Stunden ab und wird durch neuen ersetzt', async () => {
  const { kern, uhr } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, a = anna.benutzer.id, s = stufe.id;

  const erster = kern.stufen.resetCodeErzeugen(m, s, a).code;
  const zweiter = kern.stufen.resetCodeErzeugen(m, s, a).code;
  await assert.rejects(kern.stufen.resetEinloesen({ benutzername: 'Anna', code: erster, neuesPasswort: 'anna12345' }), fehlerCode('RESET_UNGUELTIG'));

  uhr.vorspulen(24 * STUNDE + 1);
  await assert.rejects(kern.stufen.resetEinloesen({ benutzername: 'Anna', code: zweiter, neuesPasswort: 'anna12345' }), fehlerCode('RESET_UNGUELTIG'));
});

test('Reset ist nicht möglich für Konten in mehreren Stufen', async () => {
  const { kern } = testKern();
  const { admin, stufe, ben } = await stufeMitMitgliedern(kern);
  const b = ben.benutzer.id;

  // Ben legt eine eigene Stufe an – der Admin der ersten Stufe darf sein Konto nicht übernehmen können
  kern.stufen.stufeAnlegen(b, { name: 'Andere Stufe' });
  assert.throws(() => kern.stufen.resetCodeErzeugen(admin.benutzer.id, stufe.id, b), fehlerCode('RESET_NICHT_ERLAUBT'));
  assert.throws(() => kern.stufen.resetCodeErzeugen(admin.benutzer.id, stufe.id, admin.benutzer.id), fehlerCode('RESET_SELBST'));
});

test('Reset wird ungültig, wenn das Konto danach einer weiteren Stufe beitritt', async () => {
  const { kern } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const { code } = kern.stufen.resetCodeErzeugen(admin.benutzer.id, stufe.id, anna.benutzer.id);

  const fremdAdmin = await kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  const andere = kern.stufen.stufeAnlegen(fremdAdmin.benutzer.id, { name: 'Andere Stufe' });
  kern.stufen.beitreten(anna.benutzer.id, andere.beitrittscode);

  await assert.rejects(kern.stufen.resetEinloesen({ benutzername: 'Anna', code, neuesPasswort: 'anna12345' }), fehlerCode('RESET_UNGUELTIG'));
});

test('Protokoll hält Verwaltungsaktionen fest (neueste zuerst, blätterbar)', async () => {
  const { kern } = testKern();
  const { admin, stufe, anna } = await stufeMitMitgliedern(kern);
  const m = admin.benutzer.id, s = stufe.id;
  rolleGeben(kern, m, s, anna.benutzer.id, 'finanzen', 'bearbeiter');
  kern.stufen.mitgliedSperren(m, s, anna.benutzer.id);

  const eintraege = kern.stufen.protokollLesen(m, s);
  assert.deepEqual(eintraege.map((e) => e.aktion),
    ['gesperrt', 'beigetreten', 'beigetreten', 'stufe_angelegt'],
    'die Rollenvergabe steht im Protokoll des jeweiligen Bereichs, nicht hier');
  assert.equal(eintraege[0].akteur, 'Marc');
  assert.equal(eintraege[0].ziel, 'Anna');

  const imBereich = kern.stufen.protokollLesen(m, s, { modul: 'finanzen' });
  assert.deepEqual(imBereich.map((e) => e.aktion), ['vorschlag_angenommen', 'rolle_vorgeschlagen']);

  const seite2 = kern.stufen.protokollLesen(m, s, { limit: 2, vorId: eintraege[1].id });
  assert.deepEqual(seite2.map((e) => e.aktion), ['beigetreten', 'stufe_angelegt']);
});

test('Datenbank überlebt Neustart (Datei statt Speicher)', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { erstelleKern } = await import('../server/kern/index.js');

  const ordner = mkdtempSync(join(tmpdir(), 'abi-'));
  const pfad = join(ordner, 'abi.db');
  try {
    const k1 = erstelleKern({ dbPfad: pfad });
    const { token } = await k1.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
    k1.schliessen();

    const k2 = erstelleKern({ dbPfad: pfad });
    assert.equal(k2.konten.sitzungPruefen(token).benutzername, 'Marc');
    k2.schliessen();
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
});
