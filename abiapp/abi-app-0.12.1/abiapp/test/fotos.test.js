import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { erstelleKern } from '../server/kern/index.js';
import { rolleGeben } from './hilfen.js';
import { formatErkennen, dateinameGueltig } from '../server/kern/bilder.js';

const fehlerCode = (code) => (e) => e.code === code;

// Echte, wenn auch winzige Bilddateien
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7), Buffer.from([0xff, 0xd9])]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 3)]);
const HEIC = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic'), Buffer.alloc(100, 1)]);

async function fotoStufe() {
  const ordner = mkdtempSync(join(tmpdir(), 'abi-fotos-'));
  const kern = erstelleKern({ fotoOrdner: ordner });
  const admin = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = kern.stufen.stufeAnlegen(admin.benutzer.id, { name: 'Abi 2027' });
  const anna = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Anna' });
  const ben = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Ben' });
  rolleGeben(kern, admin.benutzer.id, stufe.id, anna.benutzer.id, 'abizeitung', 'leitung');
  return {
    kern, ordner, s: stufe.id,
    m: admin.benutzer.id, a: anna.benutzer.id, b: ben.benutzer.id,
    dateien: () => {
      try { return readdirSync(join(ordner, String(stufe.id))); } catch { return []; }
    },
    aufraeumen: () => rmSync(ordner, { recursive: true, force: true }),
  };
}

test('Bilderkennung prüft den Inhalt, nicht die Endung', () => {
  assert.equal(formatErkennen(JPEG).typ, 'image/jpeg');
  assert.equal(formatErkennen(PNG).typ, 'image/png');
  assert.equal(formatErkennen(HEIC).typ, 'image/heic');

  // Alles, was kein Bild ist, fliegt raus – auch SVG, weil darin Skripte stecken können
  assert.equal(formatErkennen(Buffer.from('<svg onload=alert(1)></svg>')), null);
  assert.equal(formatErkennen(Buffer.from('<?php echo 1; ?>')), null);
  assert.equal(formatErkennen(Buffer.from('MZ\u0090')), null, 'keine Programmdateien');
  assert.equal(formatErkennen(Buffer.alloc(0)), null);
  assert.equal(formatErkennen('kein Buffer'), null);

  assert.equal(dateinameGueltig('../../daten/abi.db'), false);
  assert.equal(dateinameGueltig('z'.repeat(32) + '.jpg'), false, 'nur Hexzeichen');
  assert.equal(dateinameGueltig('0123456789abcdef0123456789abcdef.jpg'), true);
});

test('Foto hochladen, abrufen und in der Galerie sehen', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);

  const { beitrag } = u.kern.abizeitung.fotoHochladen(u.b, u.s, {
    daten: JPEG, beschreibung: 'Unsere Kursfahrt', ueberBenutzerId: u.a,
  });
  assert.equal(beitrag.typ, 'foto');
  assert.equal(beitrag.text, 'Unsere Kursfahrt');
  assert.equal(beitrag.ueber, 'Anna');
  assert.equal(beitrag.dateiTyp, 'image/jpeg');
  assert.equal(beitrag.dateiGroesse, JPEG.length);
  assert.equal(u.dateien().length, 1);

  // Der gespeicherte Name ist zufällig, nicht der ursprüngliche
  assert.match(u.dateien()[0], /^[0-9a-f]{32}\.jpg$/);

  const datei = u.kern.abizeitung.fotoDatei(u.a, u.s, beitrag.id);
  assert.equal(datei.typ, 'image/jpeg');
  assert.equal(datei.groesse, JPEG.length);

  assert.equal(u.kern.abizeitung.fotos(u.m, u.s).fotos.length, 1);
  assert.equal(u.kern.abizeitung.uebersicht(u.m, u.s).anzahlFotos, 1);

  // Fotos tauchen nicht bei Kommentaren oder Zitaten auf
  assert.equal(u.kern.abizeitung.sammlung(u.a, u.s, 'kommentar').beitraege.length, 0);
  assert.equal(u.kern.abizeitung.sammlung(u.a, u.s, 'foto').beitraege.length, 1);
});

test('Ein Gruppenfoto braucht keine Zuordnung, Bildunterschrift ist freiwillig', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);

  const { beitrag } = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: PNG });
  assert.equal(beitrag.ueber, '');
  assert.equal(beitrag.text, '');
  assert.equal(beitrag.dateiTyp, 'image/png');

  // Freier Name geht auch, etwa für eine Lehrkraft
  const mitName = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: HEIC, ueberName: 'Herr Müller' });
  assert.equal(mitName.beitrag.ueber, 'Herr Müller');
  assert.equal(u.dateien().length, 2);
});

test('Nur echte Bilder in vernünftiger Größe werden angenommen', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const versuch = (daten) => () => u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten });

  assert.throws(versuch(Buffer.from('<svg onload=alert(1)>')), fehlerCode('FORMAT_UNGUELTIG'));
  assert.throws(versuch(Buffer.alloc(0)), fehlerCode('DATEI_FEHLT'));
  assert.throws(versuch(null), fehlerCode('DATEI_FEHLT'));
  assert.throws(versuch(Buffer.concat([JPEG, Buffer.alloc(9 * 1024 * 1024)])), fehlerCode('DATEI_ZU_GROSS'));
  assert.equal(u.dateien().length, 0, 'abgelehnte Uploads hinterlassen keine Dateien');

  assert.throws(
    () => u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: JPEG, beschreibung: 'x'.repeat(501) }),
    fehlerCode('TEXT_ZU_LANG'));
  assert.equal(u.dateien().length, 0);
});

test('Fotos sehen nur Mitglieder der eigenen Stufe', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const { beitrag } = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: JPEG });

  const fremd = await u.kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  const andere = u.kern.stufen.stufeAnlegen(fremd.benutzer.id, { name: 'Andere Stufe' });

  assert.throws(() => u.kern.abizeitung.fotoDatei(fremd.benutzer.id, u.s, beitrag.id), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => u.kern.abizeitung.fotos(fremd.benutzer.id, u.s), fehlerCode('KEIN_ZUGRIFF'));
  // Auch über die eigene Stufe kommt man nicht an das fremde Bild
  assert.throws(
    () => u.kern.abizeitung.fotoDatei(fremd.benutzer.id, andere.stufe.id, beitrag.id),
    fehlerCode('FOTO_NICHT_GEFUNDEN'));

  // Gesperrte ebenfalls nicht
  u.kern.stufen.mitgliedSperren(u.m, u.s, u.b);
  assert.throws(() => u.kern.abizeitung.fotoDatei(u.b, u.s, beitrag.id), fehlerCode('KEIN_ZUGRIFF'));
});

test('Ein gemeldetes Foto wird beim Entfernen auch von der Platte gelöscht', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const { beitrag } = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: JPEG, ueberBenutzerId: u.a });
  assert.equal(u.dateien().length, 1);

  u.kern.abizeitung.melden(u.a, u.s, beitrag.id, 'Da bin ich drauf, das will ich nicht.');
  const meldung = u.kern.abizeitung.meldungen(u.a, u.s).meldungen[0];
  assert.equal(meldung.typ, 'foto');
  assert.equal(meldung.autor, 'Ben');
  assert.equal(u.dateien().length, 1, 'solange nicht entschieden ist, bleibt das Bild');

  u.kern.abizeitung.meldungEntscheiden(u.a, u.s, beitrag.id, 'entfernen');
  assert.equal(u.dateien().length, 0, 'entferntes Foto ist wirklich weg');
  assert.throws(() => u.kern.abizeitung.fotoDatei(u.a, u.s, beitrag.id), fehlerCode('FOTO_NICHT_GEFUNDEN'));
  assert.equal(u.kern.abizeitung.fotos(u.m, u.s).fotos.length, 0);
});

test('Behaltene Fotos bleiben erhalten, zurückgezogene verschwinden', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);

  const behalten = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: JPEG, ueberBenutzerId: u.a }).beitrag;
  u.kern.abizeitung.melden(u.a, u.s, behalten.id, 'hm');
  u.kern.abizeitung.meldungEntscheiden(u.a, u.s, behalten.id, 'behalten');
  assert.equal(u.dateien().length, 1);
  assert.ok(u.kern.abizeitung.fotoDatei(u.a, u.s, behalten.id));

  const eigenes = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: PNG }).beitrag;
  assert.equal(u.dateien().length, 2);
  u.kern.abizeitung.beitragZurueckziehen(u.b, u.s, eigenes.id);
  assert.equal(u.dateien().length, 1, 'zurückgezogenes Foto ist von der Platte gelöscht');

  // Die Redaktion kann auch ohne Meldung entfernen
  u.kern.abizeitung.beitragEntfernen(u.a, u.s, behalten.id);
  assert.equal(u.dateien().length, 0);
});

test('In der Prüfphase kommen keine neuen Fotos mehr dazu', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const { beitrag } = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: JPEG });

  u.kern.abizeitung.phaseSetzen(u.a, u.s, 'pruefen');
  assert.throws(() => u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: PNG }), fehlerCode('PHASE_PRUEFEN'));
  assert.ok(u.kern.abizeitung.fotoDatei(u.b, u.s, beitrag.id), 'ansehen geht weiter');
  assert.equal(u.dateien().length, 1);
});

test('Ohne eingerichteten Speicherort gibt es eine klare Meldung', async () => {
  const kern = erstelleKern(); // ohne fotoOrdner
  const admin = await kern.konten.registrieren({ benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe } = kern.stufen.stufeAnlegen(admin.benutzer.id, { name: 'Abi 2027' });
  assert.throws(
    () => kern.abizeitung.fotoHochladen(admin.benutzer.id, stufe.id, { daten: JPEG }),
    fehlerCode('FOTOS_AUS'));
});

test('Eine fehlende Bilddatei führt nicht zum Absturz', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const { beitrag } = u.kern.abizeitung.fotoHochladen(u.b, u.s, { daten: JPEG });

  // Datei von Hand löschen, Eintrag bleibt – etwa nach einem unvollständigen Backup
  rmSync(join(u.ordner, String(u.s), u.dateien()[0]));
  assert.throws(() => u.kern.abizeitung.fotoDatei(u.b, u.s, beitrag.id), fehlerCode('FOTO_NICHT_GEFUNDEN'));
});

test('Fotos werden über die Foto-Funktion hochgeladen, nicht über Beiträge', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  assert.throws(
    () => u.kern.abizeitung.beitragAnlegen(u.b, u.s, { typ: 'foto', text: 'Bild', ueberBenutzerId: u.a }),
    fehlerCode('FOTO_ANDERS'));
});

test('Porträt für den Steckbrief: eines pro Person, ersetzbar', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const z = u.kern.abizeitung;

  assert.equal(z.steckbrief(u.b, u.s, u.b).portraetId, null);

  const { portraet } = z.portraetHochladen(u.b, u.s, { daten: JPEG });
  assert.equal(portraet.dateiTyp, 'image/jpeg');
  assert.equal(z.steckbrief(u.b, u.s, u.b).portraetId, portraet.id);
  assert.equal(u.dateien().length, 1);

  // Alle Mitglieder sehen das Porträt, es gehört zum Steckbrief
  assert.equal(z.steckbrief(u.a, u.s, u.b).portraetId, portraet.id);
  assert.ok(z.fotoDatei(u.a, u.s, portraet.id));

  // Ein neues ersetzt das alte samt Datei
  const alteDatei = u.dateien()[0];
  const zweites = z.portraetHochladen(u.b, u.s, { daten: PNG }).portraet;
  assert.equal(zweites.dateiTyp, 'image/png');
  assert.equal(z.steckbrief(u.b, u.s, u.b).portraetId, zweites.id);
  assert.equal(u.dateien().length, 1, 'es bleibt bei genau einem Bild');
  assert.notEqual(u.dateien()[0], alteDatei, 'das alte Bild ist von der Platte verschwunden');
  assert.equal(z.fotoDatei(u.a, u.s, zweites.id).typ, 'image/png');

  // Porträts sind keine Beiträge und tauchen nicht in der Galerie auf
  assert.equal(z.fotos(u.a, u.s).fotos.length, 0);
  assert.equal(z.uebersicht(u.b, u.s).anzahlFotos, 0);
  assert.equal(z.ueberMich(u.b, u.s).beitraege.length, 0, 'sein eigenes Bild muss er nicht melden können');

  // Löschen
  z.portraetLoeschen(u.b, u.s);
  assert.equal(z.steckbrief(u.b, u.s, u.b).portraetId, null);
  assert.equal(u.dateien().length, 0);
  assert.throws(() => z.portraetLoeschen(u.b, u.s), fehlerCode('KEIN_PORTRAET'));
});

test('Porträts folgen denselben Regeln wie Fotos', async (t) => {
  const u = await fotoStufe();
  t.after(u.aufraeumen);
  const z = u.kern.abizeitung;

  assert.throws(() => z.portraetHochladen(u.b, u.s, { daten: Buffer.from('<svg/>') }), fehlerCode('FORMAT_UNGUELTIG'));
  assert.throws(() => z.portraetHochladen(u.b, u.s, {}), fehlerCode('DATEI_FEHLT'));
  assert.equal(u.dateien().length, 0);

  z.portraetHochladen(u.b, u.s, { daten: JPEG });
  z.phaseSetzen(u.a, u.s, 'pruefen');
  assert.throws(() => z.portraetHochladen(u.b, u.s, { daten: PNG }), fehlerCode('PHASE_PRUEFEN'));
  assert.throws(() => z.portraetLoeschen(u.b, u.s), fehlerCode('PHASE_PRUEFEN'));

  // Fremde kommen nicht heran
  const fremd = await u.kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  assert.throws(() => z.portraetHochladen(fremd.benutzer.id, u.s, { daten: JPEG }), fehlerCode('KEIN_ZUGRIFF'));
});
