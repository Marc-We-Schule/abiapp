import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrypt, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { testKern, TAG } from './hilfen.js';
import { istVeraltet, N, VOLLE_STAERKE } from '../server/kern/sicherheit.js';

// Baut einen Hash so, wie ihn eine ältere Fassung der App gespeichert hätte
async function altenHashBauen(passwort, n) {
  const salt = randomBytes(16);
  const hash = await promisify(scrypt)(passwort, salt, 64, { N: n, r: 8, p: 1 });
  return `scrypt$${n}$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
}

const fehlerCode = (code) => (e) => e.code === code;

test('Registrieren ohne und mit Passwort', async () => {
  const { kern } = testKern();
  const a = await kern.konten.registrieren({ benutzername: '  Anna   Müller ' });
  assert.equal(a.benutzer.benutzername, 'Anna Müller');
  assert.equal(a.benutzer.hatPasswort, false);
  assert.equal(typeof a.token, 'string');

  const b = await kern.konten.registrieren({ benutzername: 'Ben', passwort: 'benben123' });
  assert.equal(b.benutzer.hatPasswort, true);
});

test('Benutzernamen sind unabhängig von Groß-/Kleinschreibung eindeutig (auch Umlaute)', async () => {
  const { kern } = testKern();
  await kern.konten.registrieren({ benutzername: 'Ärger' });
  await assert.rejects(kern.konten.registrieren({ benutzername: 'ärger' }), fehlerCode('BENUTZERNAME_VERGEBEN'));
});

test('Ungültige Benutzernamen und Passwörter werden abgelehnt', async () => {
  const { kern } = testKern();
  await assert.rejects(kern.konten.registrieren({ benutzername: 'ab' }), fehlerCode('BENUTZERNAME_UNGUELTIG'));
  await assert.rejects(kern.konten.registrieren({ benutzername: '1234' }), fehlerCode('BENUTZERNAME_UNGUELTIG'));
  await assert.rejects(kern.konten.registrieren({ benutzername: '<script>' }), fehlerCode('BENUTZERNAME_UNGUELTIG'));
  await assert.rejects(kern.konten.registrieren({ benutzername: 'Carla', passwort: 'kurz' }), fehlerCode('PASSWORT_UNGUELTIG'));
});

test('Anmelden auf neuem Gerät', async () => {
  const { kern } = testKern();
  await kern.konten.registrieren({ benutzername: 'Ben', passwort: 'benben123' });
  const neu = await kern.konten.anmelden({ benutzername: 'BEN', passwort: 'benben123' });
  assert.equal(neu.benutzer.benutzername, 'Ben');
  await assert.rejects(kern.konten.anmelden({ benutzername: 'Ben', passwort: 'falsch123' }), fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
  await assert.rejects(kern.konten.anmelden({ benutzername: 'Niemand', passwort: 'egal1234' }), fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
});

test('Konto ohne Passwort kann sich nirgends anmelden', async () => {
  const { kern } = testKern();
  await kern.konten.registrieren({ benutzername: 'Anna' });
  await assert.rejects(kern.konten.anmelden({ benutzername: 'Anna', passwort: '' }), fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
  await assert.rejects(kern.konten.anmelden({ benutzername: 'Anna', passwort: 'irgendwas' }), fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
});

test('Sitzung prüfen, abmelden und Ablauf nach 180 Tagen Inaktivität', async () => {
  const { kern, uhr } = testKern();
  const { token } = await kern.konten.registrieren({ benutzername: 'Anna' });
  assert.equal(kern.konten.sitzungPruefen(token).benutzername, 'Anna');
  assert.equal(kern.konten.sitzungPruefen('quatsch'), null);

  uhr.vorspulen(179 * TAG);
  assert.ok(kern.konten.sitzungPruefen(token), 'nach 179 Tagen noch gültig');
  uhr.vorspulen(179 * TAG);
  assert.ok(kern.konten.sitzungPruefen(token), 'Nutzung verlängert die Sitzung');
  uhr.vorspulen(181 * TAG);
  assert.equal(kern.konten.sitzungPruefen(token), null, 'nach 181 Tagen ohne Nutzung abgelaufen');

  const zweites = await kern.konten.registrieren({ benutzername: 'Ben' });
  kern.konten.abmelden(zweites.token);
  assert.equal(kern.konten.sitzungPruefen(zweites.token), null);
});

test('Passwort nachträglich setzen und ändern', async () => {
  const { kern } = testKern();
  const { benutzer, token } = await kern.konten.registrieren({ benutzername: 'Anna' });

  // Erstes Passwort: kein altes nötig, anderes Gerät bleibt angemeldet
  const handy = token;
  const laptop = (await kern.konten.anmelden({ benutzername: 'Anna', passwort: 'x' }).catch(() => null));
  assert.equal(laptop, null);
  await kern.konten.passwortSetzen(benutzer.id, { neuesPasswort: 'anna12345', aktuellerToken: handy });
  const laptopSitzung = await kern.konten.anmelden({ benutzername: 'Anna', passwort: 'anna12345' });

  // Ändern: altes Passwort nötig, andere Geräte werden abgemeldet
  await assert.rejects(
    kern.konten.passwortSetzen(benutzer.id, { altesPasswort: 'falsch123', neuesPasswort: 'neu1234567', aktuellerToken: handy }),
    fehlerCode('ALTES_PASSWORT_FALSCH'));
  await kern.konten.passwortSetzen(benutzer.id, { altesPasswort: 'anna12345', neuesPasswort: 'neu1234567', aktuellerToken: handy });
  assert.ok(kern.konten.sitzungPruefen(handy), 'aktuelles Gerät bleibt');
  assert.equal(kern.konten.sitzungPruefen(laptopSitzung.token), null, 'anderes Gerät abgemeldet');
});

test('Aufräumen löscht nur abgelaufene Sitzungen', async () => {
  const { kern, uhr } = testKern();
  const alt = await kern.konten.registrieren({ benutzername: 'Alt' });
  uhr.vorspulen(100 * TAG);
  const neu = await kern.konten.registrieren({ benutzername: 'Neu' });
  uhr.vorspulen(81 * TAG);
  assert.equal(kern.konten.abgelaufeneSitzungenLoeschen(), 1);
  assert.ok(kern.konten.sitzungPruefen(neu.token));
  assert.equal(kern.konten.sitzungPruefen(alt.token), null);
});

test('Nicht-Text-Eingaben (z. B. Objekte aus JSON) werden sauber abgelehnt', async () => {
  const { kern } = testKern();
  await assert.rejects(kern.konten.registrieren({ benutzername: { a: 1 } }), fehlerCode('BENUTZERNAME_UNGUELTIG'));
  await assert.rejects(kern.konten.registrieren({ benutzername: 'Carla', passwort: ['x'] }), fehlerCode('PASSWORT_UNGUELTIG'));
  const marc = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  assert.throws(() => kern.stufen.stufeAnlegen(marc.benutzer.id, { name: { x: 1 } }), fehlerCode('STUFENNAME_UNGUELTIG'));
  assert.throws(() => kern.stufen.beitreten(marc.benutzer.id, ['ABCD2345']), fehlerCode('CODE_UNGUELTIG'));
});

test('Passwörter werden mit der aktuellen Stärke gespeichert', async () => {
  const { kern } = testKern();
  const { benutzer } = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const hash = kern.db.prepare('SELECT passwort_hash FROM benutzer WHERE id = ?').get(benutzer.id).passwort_hash;

  assert.match(hash, new RegExp(`^scrypt\\$${N}\\$8\\$1\\$`));
  assert.equal(VOLLE_STAERKE, 65536, 'im Betrieb wird mit dieser Stärke gehasht');
  assert.equal(hash.includes('geheim123'), false, 'das Passwort selbst steht nirgends');
  assert.equal(istVeraltet(hash), false);

  // Zwei gleiche Passwörter ergeben verschiedene Hashes (eigenes Salz je Konto)
  const zweiter = await kern.konten.registrieren({ benutzername: 'Anna', passwort: 'geheim123' });
  const hash2 = kern.db.prepare('SELECT passwort_hash FROM benutzer WHERE id = ?').get(zweiter.benutzer.id).passwort_hash;
  assert.notEqual(hash, hash2);
});

test('Alte, schwächere Hashes funktionieren weiter und werden beim Anmelden erneuert', async () => {
  const { kern } = testKern();
  const { benutzer } = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });

  // Einen Hash mit den alten Einstellungen von Hand einsetzen
  const alt = await altenHashBauen('geheim123', N / 2);
  kern.db.prepare('UPDATE benutzer SET passwort_hash = ? WHERE id = ?').run(alt, benutzer.id);
  assert.equal(istVeraltet(alt), true);

  // Anmelden klappt weiterhin
  const angemeldet = await kern.konten.anmelden({ benutzername: 'Marc', passwort: 'geheim123' });
  assert.equal(angemeldet.benutzer.benutzername, 'Marc');

  // …und danach steht der stärkere Hash in der Datenbank
  const jetzt = kern.db.prepare('SELECT passwort_hash FROM benutzer WHERE id = ?').get(benutzer.id).passwort_hash;
  assert.match(jetzt, new RegExp(`^scrypt\\$${N}\\$`));
  assert.notEqual(jetzt, alt);

  // Und das Passwort gilt unverändert
  assert.ok(await kern.konten.anmelden({ benutzername: 'Marc', passwort: 'geheim123' }));
  await assert.rejects(kern.konten.anmelden({ benutzername: 'Marc', passwort: 'falsch123' }), fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
});

test('Ein falsches Passwort erneuert einen alten Hash nicht', async () => {
  const { kern } = testKern();
  const { benutzer } = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const alt = await altenHashBauen('geheim123', N / 2);
  kern.db.prepare('UPDATE benutzer SET passwort_hash = ? WHERE id = ?').run(alt, benutzer.id);

  await assert.rejects(kern.konten.anmelden({ benutzername: 'Marc', passwort: 'falsch123' }), fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'));
  const jetzt = kern.db.prepare('SELECT passwort_hash FROM benutzer WHERE id = ?').get(benutzer.id).passwort_hash;
  assert.equal(jetzt, alt, 'unverändert');
});

test('Kaputte oder manipulierte Hashes führen nicht zum Absturz', async () => {
  const { kern } = testKern();
  const { benutzer } = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const setzen = (wert) => kern.db.prepare('UPDATE benutzer SET passwort_hash = ? WHERE id = ?').run(wert, benutzer.id);

  for (const kaputt of [
    'quatsch',
    'scrypt$4096$8$1$nurdrei',
    'bcrypt$4096$8$1$c2FsdA==$aGFzaA==',
    'scrypt$0$8$1$c2FsdA==$aGFzaA==',
    // Absurd hoher Aufwand: würde den Server sonst für Minuten blockieren
    'scrypt$999999999$8$1$c2FsdA==$aGFzaA==',
    'scrypt$4096$8$1$c2FsdA==$',
  ]) {
    setzen(kaputt);
    await assert.rejects(
      kern.konten.anmelden({ benutzername: 'Marc', passwort: 'geheim123' }),
      fehlerCode('ANMELDUNG_FEHLGESCHLAGEN'), `Hash: ${kaputt}`);
  }
});
