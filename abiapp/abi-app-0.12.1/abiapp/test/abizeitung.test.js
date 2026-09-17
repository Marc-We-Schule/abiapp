import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testKern, stufeMitMitgliedern, rolleGeben } from './hilfen.js';

const fehlerCode = (code) => (e) => e.code === code;

// Sucht einen Namen in allen WERTEN eines Objekts – Feldnamen wie "ueberBenutzerId"
// enthalten zufällig Zeichenfolgen wie "Ben" und sollen nicht mitzählen.
function nenntName(objekt, name) {
  if (typeof objekt === 'string') return objekt.includes(name);
  if (Array.isArray(objekt)) return objekt.some((x) => nenntName(x, name));
  if (objekt && typeof objekt === 'object') return Object.values(objekt).some((x) => nenntName(x, name));
  return false;
}

// Anna wird Redaktionsleitung, Ben und Carla bleiben einfache Mitglieder.
// Marc hat die Stufe angelegt und hält deshalb zunächst die vorläufige Leitung –
// die endet, sobald Anna die echte annimmt.
async function abiStufe() {
  const { kern } = testKern();
  const { admin, stufe, beitrittscode, anna, ben } = await stufeMitMitgliedern(kern);
  const carlaAntwort = await kern.stufen.beitretenMitNeuemKonto({ code: beitrittscode, benutzername: 'Carla' });
  const m = admin.benutzer.id, a = anna.benutzer.id, b = ben.benutzer.id, c = carlaAntwort.benutzer.id, s = stufe.id;
  rolleGeben(kern, m, s, a, 'abizeitung', 'leitung');
  return { kern, m, a, b, c, s };
}

test('Nur die Redaktion legt Fragen und Umfragen an', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;

  assert.ok(z.frageAnlegen(a, s, { text: 'Dein Spitzname?' }));
  assert.throws(() => z.frageAnlegen(b, s, { text: 'Hallo' }), fehlerCode('NUR_REDAKTION'));
  assert.throws(() => z.umfrageAnlegen(b, s, { frage: 'Wer kommt zu spät?' }), fehlerCode('NUR_REDAKTION'));
  assert.throws(() => z.phaseSetzen(b, s, 'pruefen'), fehlerCode('NUR_REDAKTIONSLEITUNG'));
  assert.throws(() => z.meldungen(b, s), fehlerCode('NUR_REDAKTIONSLEITUNG'));
  assert.throws(() => z.steckbriefStand(b, s), fehlerCode('NUR_REDAKTION'));
});

test('Steckbrief: Fragen anlegen, beantworten, ändern und leeren', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const { frage: kurz } = z.frageAnlegen(a, s, { text: 'Dein Spitzname?' });
  const { frage: lang } = z.frageAnlegen(a, s, { text: 'Peinlichster Moment?', typ: 'lang' });

  z.antwortSpeichern(b, s, kurz.id, '  Benny  ');
  z.antwortSpeichern(b, s, lang.id, 'Vor der ganzen Klasse gestolpert.');

  let brief = z.steckbrief(b, s, b);
  assert.equal(brief.eigener, true);
  assert.deepEqual(brief.antworten.map((x) => x.antwort), ['Benny', 'Vor der ganzen Klasse gestolpert.']);

  z.antwortSpeichern(b, s, kurz.id, 'Ben');
  assert.equal(z.steckbrief(b, s, b).antworten[0].antwort, 'Ben');

  // Leerer Text löscht die Antwort
  z.antwortSpeichern(b, s, kurz.id, '');
  assert.equal(z.steckbrief(b, s, b).antworten[0].antwort, '');

  // Steckbriefe anderer darf jedes Mitglied lesen
  brief = z.steckbrief(a, s, b);
  assert.equal(brief.eigener, false);
  assert.equal(brief.antworten[1].antwort, 'Vor der ganzen Klasse gestolpert.');
});

test('Steckbrief: Antwortlängen und fremde Fragen', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const { frage: kurz } = z.frageAnlegen(a, s, { text: 'Spitzname?' });
  const { frage: lang } = z.frageAnlegen(a, s, { text: 'Erzähl mal', typ: 'lang' });

  assert.throws(() => z.antwortSpeichern(b, s, kurz.id, 'x'.repeat(121)), fehlerCode('TEXT_ZU_LANG'));
  assert.ok(z.antwortSpeichern(b, s, lang.id, 'x'.repeat(600)));
  assert.throws(() => z.antwortSpeichern(b, s, lang.id, 'x'.repeat(601)), fehlerCode('TEXT_ZU_LANG'));
  assert.throws(() => z.antwortSpeichern(b, s, 9999, 'Hallo'), fehlerCode('FRAGE_NICHT_GEFUNDEN'));
  assert.throws(() => z.frageAnlegen(a, s, { text: '   ' }), fehlerCode('FRAGE_LEER'));
  assert.throws(() => z.frageAnlegen(a, s, { text: 'Hm', typ: 'mittel' }), fehlerCode('TYP_UNGUELTIG'));
});

test('Redaktion sieht, wer den Steckbrief noch nicht ausgefüllt hat', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const { frage } = z.frageAnlegen(a, s, { text: 'Spitzname?' });
  z.frageAnlegen(a, s, { text: 'Lieblingsfach?' });
  z.antwortSpeichern(b, s, frage.id, 'Benny');

  const stand = z.steckbriefStand(a, s);
  assert.equal(stand.anzahlFragen, 2);
  assert.equal(stand.mitglieder.find((m) => m.benutzername === 'Ben').beantwortet, 1);
  assert.equal(stand.mitglieder.find((m) => m.benutzername === 'Carla').beantwortet, 0);
});

test('Kommentar über eine Person: Betroffene sehen ihn, ohne den Autor zu erfahren', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;

  z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Immer gut gelaunt.' });

  const beiCarla = z.ueberMich(c, s).beitraege;
  assert.equal(beiCarla.length, 1);
  assert.equal(beiCarla[0].text, 'Immer gut gelaunt.');
  assert.equal(beiCarla[0].autor, undefined, 'der Autor steht nirgends in der Antwort');
  assert.equal(nenntName(beiCarla, 'Ben'), false, 'nirgends steht, dass es von Ben kommt');

  // Ben sieht seinen eigenen Beitrag in seiner Liste
  const beiBen = z.meineBeitraege(b, s).beitraege;
  assert.equal(beiBen.length, 1);
  assert.equal(beiBen[0].ueber, 'Carla');

  // Andere sehen ihn nicht
  assert.equal(z.ueberMich(a, s).beitraege.length, 0);
  assert.equal(z.meineBeitraege(a, s).beitraege.length, 0);

  // Auch die Sammlung für den Druck nennt keine Autoren
  const sammlung = z.sammlung(a, s, 'kommentar');
  assert.equal(sammlung.beitraege.length, 1);
  assert.equal(nenntName(sammlung, 'Ben'), false);
});

test('Kommentar über sich selbst ist nicht möglich, Zitate von Lehrkräften schon', async () => {
  const { kern, b, c, s } = await abiStufe();
  const z = kern.abizeitung;

  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: b, text: 'Ich bin toll.' }),
    fehlerCode('UEBER_SICH_SELBST'));
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'kommentar', text: 'Ohne Ziel' }), fehlerCode('ZIEL_FEHLT'));
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: 9999, text: 'Wer?' }),
    fehlerCode('ZIEL_NICHT_GEFUNDEN'));

  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'zitat', ueberName: 'Herr Müller', text: 'Das steht so im Buch.' });
  assert.equal(beitrag.ueber, 'Herr Müller');
  assert.equal(beitrag.ueberBenutzerId, null);

  // Zitate über Mitglieder gehen auch, und die Person sieht sie
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberBenutzerId: c, text: 'Wo ist mein Stift?' });
  assert.equal(z.ueberMich(c, s).beitraege.length, 1);
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'zitat', text: '   ' }), fehlerCode('TEXT_LEER'));
});

test('Ohne eingestellte Grenze darf man beliebig viele Beiträge schreiben', async () => {
  const { kern, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  assert.equal(z.uebersicht(b, s).maxProZiel, 0, 'Voreinstellung: unbegrenzt');

  for (let i = 0; i < 12; i++) {
    z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: `Kommentar ${i}` });
  }
  assert.equal(z.ueberMich(c, s).beitraege.length, 12);

  // Die Textlänge bleibt trotzdem begrenzt
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'x'.repeat(501) }),
    fehlerCode('TEXT_ZU_LANG'));
});

test('Die Redaktion kann eine Grenze pro Person setzen und wieder aufheben', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const kommentar = (text) => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text });

  assert.deepEqual(z.maxProZielSetzen(a, s, 2), { maxProZiel: 2, geaendert: true });
  assert.equal(z.uebersicht(b, s).maxProZiel, 2);

  kommentar('eins'); kommentar('zwei');
  assert.throws(() => kommentar('drei'), fehlerCode('ZU_VIELE_PRO_PERSON'));

  // Zitate zählen getrennt von Kommentaren
  assert.ok(z.beitragAnlegen(b, s, { typ: 'zitat', ueberBenutzerId: c, text: 'Zitat' }));

  // Auch derselbe freie Name ist begrenzt
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberName: 'Herr Müller', text: 'Zitat 1' });
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberName: 'Herr Müller', text: 'Zitat 2' });
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'zitat', ueberName: 'Herr Müller', text: 'Zitat 3' }),
    fehlerCode('ZU_VIELE_PRO_PERSON'));

  // Grenze wieder aufheben: bereits geschriebene Beiträge bleiben, neue gehen wieder
  z.maxProZielSetzen(a, s, 0);
  assert.ok(kommentar('drei'));
  assert.equal(z.ueberMich(c, s).beitraege.length, 4);

  // Eine gesenkte Grenze löscht nichts, verhindert nur Neues
  z.maxProZielSetzen(a, s, 1);
  assert.equal(z.ueberMich(c, s).beitraege.length, 4);
  assert.throws(() => kommentar('vier'), fehlerCode('ZU_VIELE_PRO_PERSON'));
});

test('Die Grenze darf nur die Redaktion setzen, und nur sinnvolle Werte', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  assert.throws(() => z.maxProZielSetzen(b, s, 5), fehlerCode('NUR_REDAKTIONSLEITUNG'));
  assert.throws(() => z.maxProZielSetzen(a, s, -1), fehlerCode('GRENZE_UNGUELTIG'));
  assert.throws(() => z.maxProZielSetzen(a, s, 51), fehlerCode('GRENZE_UNGUELTIG'));
  assert.throws(() => z.maxProZielSetzen(a, s, 2.5), fehlerCode('GRENZE_UNGUELTIG'));
  assert.throws(() => z.maxProZielSetzen(a, s, '3'), fehlerCode('GRENZE_UNGUELTIG'));

  z.phaseSetzen(a, s, 'abgeschlossen');
  assert.throws(() => z.maxProZielSetzen(a, s, 3), fehlerCode('PHASE_ABGESCHLOSSEN'));
});

test('Eigene Beiträge ändern und zurückziehen', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Erster Versuch' });

  const geaendert = z.beitragAendern(b, s, beitrag.id, { text: 'Besser formuliert' });
  assert.equal(geaendert.beitrag.text, 'Besser formuliert');
  assert.ok(geaendert.beitrag.geaendertAm);

  // Fremde Beiträge sind tabu, auch für die Redaktion über diesen Weg
  assert.throws(() => z.beitragAendern(c, s, beitrag.id, { text: 'Streich das' }), fehlerCode('BEITRAG_NICHT_GEFUNDEN'));
  assert.throws(() => z.beitragZurueckziehen(a, s, beitrag.id), fehlerCode('BEITRAG_NICHT_GEFUNDEN'));

  z.beitragZurueckziehen(b, s, beitrag.id);
  assert.equal(z.meineBeitraege(b, s).beitraege.length, 0);
  assert.equal(z.ueberMich(c, s).beitraege.length, 0);
});

test('Melden: Betroffene melden, die Redaktion entscheidet', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Gemeiner Spruch' });

  // Nur die betroffene Person kann melden
  assert.throws(() => z.melden(a, s, beitrag.id, 'gemein'), fehlerCode('BEITRAG_NICHT_GEFUNDEN'));
  assert.throws(() => z.melden(b, s, beitrag.id, 'gemein'), fehlerCode('BEITRAG_NICHT_GEFUNDEN'));

  z.melden(c, s, beitrag.id, 'Das verletzt mich.');
  assert.throws(() => z.melden(c, s, beitrag.id, 'nochmal'), fehlerCode('SCHON_GEMELDET'));

  // Der Autor kann einen gemeldeten Beitrag nicht mehr verändern oder verschwinden lassen
  assert.throws(() => z.beitragAendern(b, s, beitrag.id, { text: 'harmlos' }), fehlerCode('BEITRAG_GEMELDET'));
  assert.throws(() => z.beitragZurueckziehen(b, s, beitrag.id), fehlerCode('BEITRAG_GEMELDET'));

  // Erst hier sieht die Redaktion, wer es geschrieben hat
  const offen = z.meldungen(a, s).meldungen;
  assert.equal(offen.length, 1);
  assert.equal(offen[0].autor, 'Ben');
  assert.equal(offen[0].meldegrund, 'Das verletzt mich.');
  assert.equal(offen[0].ueber, 'Carla');

  z.meldungEntscheiden(a, s, beitrag.id, 'entfernen');
  assert.equal(z.meldungen(a, s).meldungen.length, 0);
  assert.equal(z.ueberMich(c, s).beitraege.length, 0, 'entfernte Beiträge sind weg');
  assert.equal(z.sammlung(a, s, 'kommentar').beitraege.length, 0);
  assert.throws(() => z.meldungEntscheiden(a, s, beitrag.id, 'behalten'), fehlerCode('MELDUNG_NICHT_GEFUNDEN'));
});

test('Melden: Redaktion kann eine Meldung auch ablehnen', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Harmloser Spruch' });
  z.melden(c, s, beitrag.id, 'mag ich nicht');

  z.meldungEntscheiden(a, s, beitrag.id, 'behalten');
  assert.equal(z.meldungen(a, s).meldungen.length, 0);
  const wieder = z.ueberMich(c, s).beitraege;
  assert.equal(wieder.length, 1);
  assert.equal(wieder[0].status, 'neu');
  assert.equal(z.sammlung(a, s, 'kommentar').beitraege.length, 1);

  // Danach kann erneut gemeldet werden, falls es doch eskaliert
  assert.ok(z.melden(c, s, beitrag.id, 'doch nicht ok'));
  assert.throws(() => z.meldungEntscheiden(a, s, beitrag.id, 'egal'), fehlerCode('ENTSCHEIDUNG_UNGUELTIG'));
});

test('Redaktion kann Beiträge auch ohne Meldung entfernen', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Unpassend' });

  assert.throws(() => z.beitragEntfernen(c, s, beitrag.id), fehlerCode('NUR_REDAKTION'));
  z.beitragEntfernen(a, s, beitrag.id);
  assert.equal(z.sammlung(a, s, 'kommentar').beitraege.length, 0);
  assert.throws(() => z.beitragEntfernen(a, s, beitrag.id), fehlerCode('BEITRAG_NICHT_GEFUNDEN'));
});

test('Phasen steuern, was noch geht', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { frage } = z.frageAnlegen(a, s, { text: 'Spitzname?' });
  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Nett' });
  const { umfrage } = z.umfrageAnlegen(a, s, { frage: 'Wer kommt am häufigsten zu spät?' });

  assert.equal(z.uebersicht(b, s).phase, 'sammeln');
  z.phaseSetzen(a, s, 'pruefen');

  // Nichts Neues mehr, aber melden und moderieren geht weiter
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Noch was' }), fehlerCode('PHASE_PRUEFEN'));
  assert.throws(() => z.antwortSpeichern(b, s, frage.id, 'Benny'), fehlerCode('PHASE_PRUEFEN'));
  assert.throws(() => z.stimmen(b, s, umfrage.id, { zielBenutzerId: c }), fehlerCode('PHASE_PRUEFEN'));
  assert.throws(() => z.beitragZurueckziehen(b, s, beitrag.id), fehlerCode('PHASE_PRUEFEN'));
  assert.ok(z.melden(c, s, beitrag.id, 'passt nicht'));
  assert.ok(z.meldungEntscheiden(a, s, beitrag.id, 'behalten'));
  assert.ok(z.ueberMich(c, s).beitraege.length === 1, 'lesen geht immer');

  // Abgeschlossen: gar nichts mehr
  z.phaseSetzen(a, s, 'abgeschlossen');
  assert.throws(() => z.melden(c, s, beitrag.id, 'doch'), fehlerCode('PHASE_ABGESCHLOSSEN'));
  assert.throws(() => z.beitragEntfernen(a, s, beitrag.id), fehlerCode('PHASE_ABGESCHLOSSEN'));
  assert.throws(() => z.frageAnlegen(a, s, { text: 'Noch eine Frage' }), fehlerCode('PHASE_ABGESCHLOSSEN'));
  assert.throws(() => z.umfrageAnlegen(a, s, { frage: 'Noch eine' }), fehlerCode('PHASE_ABGESCHLOSSEN'));
  assert.ok(z.sammlung(a, s, 'kommentar'), 'die Redaktion kann weiterhin alles für den Druck abrufen');

  assert.throws(() => z.phaseSetzen(a, s, 'irgendwas'), fehlerCode('PHASE_UNGUELTIG'));
  assert.deepEqual(z.phaseSetzen(a, s, 'abgeschlossen'), { phase: 'abgeschlossen', geaendert: false });
});

test('Umfrage über Personen: eine Stimme pro Person, Ergebnis erst am Ende', async () => {
  const { kern, a, b, c, m, s } = await abiStufe();
  const z = kern.abizeitung;
  const { umfrage } = z.umfrageAnlegen(a, s, { frage: 'Wer kommt am häufigsten zu spät?' });

  z.stimmen(b, s, umfrage.id, { zielBenutzerId: c });
  z.stimmen(m, s, umfrage.id, { zielBenutzerId: c });
  z.stimmen(c, s, umfrage.id, { zielBenutzerId: b });

  // Stimme ändern überschreibt die alte, statt doppelt zu zählen
  z.stimmen(c, s, umfrage.id, { zielBenutzerId: a });

  const fuerBen = z.umfragen(b, s).umfragen[0];
  assert.equal(fuerBen.ergebnis, null, 'vor dem Schließen sieht niemand Zwischenstände');
  assert.equal(fuerBen.abgegebeneStimmen, 3);
  assert.equal(fuerBen.meineStimme.zielBenutzerId, c);

  const fuerRedaktion = z.umfragen(a, s).umfragen[0];
  assert.deepEqual(fuerRedaktion.ergebnis, [
    { name: 'Carla', stimmen: 2 },
    { name: 'Anna', stimmen: 1 },
  ]);

  z.umfrageSchliessen(a, s, umfrage.id);
  const nachher = z.umfragen(b, s).umfragen[0];
  assert.equal(nachher.geschlossen, true);
  assert.equal(nachher.ergebnis[0].name, 'Carla');
  assert.throws(() => z.stimmen(b, s, umfrage.id, { zielBenutzerId: a }), fehlerCode('UMFRAGE_GESCHLOSSEN'));

  // Wer gewählt hat, steht nirgends in der Antwort
  assert.equal(nenntName(nachher, 'Ben'), false, 'wer gewählt hat, steht nicht im Ergebnis');
});

test('Umfrage mit festen Antwortmöglichkeiten', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { umfrage } = z.umfrageAnlegen(a, s, {
    frage: 'Bestes Motto?', typ: 'option', optionen: ['ABIrakadabra', 'ABInce Stufe', '  '],
  });
  assert.equal(umfrage.optionen.length, 2, 'leere Optionen fallen weg');

  z.stimmen(b, s, umfrage.id, { optionId: umfrage.optionen[0].id });
  z.stimmen(c, s, umfrage.id, { optionId: umfrage.optionen[0].id });
  z.umfrageSchliessen(a, s, umfrage.id);

  const ergebnis = z.umfragen(b, s).umfragen[0].ergebnis;
  assert.deepEqual(ergebnis, [
    { name: 'ABIrakadabra', stimmen: 2 },
    { name: 'ABInce Stufe', stimmen: 0 },
  ]);

  assert.throws(() => z.umfrageAnlegen(a, s, { frage: 'Nur eine?', typ: 'option', optionen: ['eins'] }),
    fehlerCode('ZU_WENIG_OPTIONEN'));
  assert.throws(() => z.stimmen(b, s, umfrage.id, { zielBenutzerId: c }), fehlerCode('UMFRAGE_GESCHLOSSEN'));
});

test('Falsche Stimmen werden abgelehnt', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const personen = z.umfrageAnlegen(a, s, { frage: 'Wer?' }).umfrage;
  const optionen = z.umfrageAnlegen(a, s, { frage: 'Was?', typ: 'option', optionen: ['A', 'B'] }).umfrage;

  assert.throws(() => z.stimmen(b, s, personen.id, { optionId: optionen.optionen[0].id }), fehlerCode('EINGABE_UNGUELTIG'));
  assert.throws(() => z.stimmen(b, s, personen.id, { zielBenutzerId: 9999 }), fehlerCode('ZIEL_NICHT_GEFUNDEN'));
  assert.throws(() => z.stimmen(b, s, optionen.id, { optionId: 9999 }), fehlerCode('OPTION_NICHT_GEFUNDEN'));
  assert.throws(() => z.stimmen(b, s, 9999, { zielBenutzerId: a }), fehlerCode('UMFRAGE_NICHT_GEFUNDEN'));
});

test('Umfrage löschen und wieder öffnen', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { umfrage } = z.umfrageAnlegen(a, s, { frage: 'Wer?' });
  z.stimmen(b, s, umfrage.id, { zielBenutzerId: c });
  z.umfrageSchliessen(a, s, umfrage.id);

  z.umfrageSchliessen(a, s, umfrage.id, false);
  assert.equal(z.umfragen(b, s).umfragen[0].geschlossen, false);
  assert.ok(z.stimmen(c, s, umfrage.id, { zielBenutzerId: b }));

  assert.throws(() => z.umfrageLoeschen(b, s, umfrage.id), fehlerCode('NUR_REDAKTION'));
  z.umfrageLoeschen(a, s, umfrage.id);
  assert.equal(z.umfragen(b, s).umfragen.length, 0);
});

test('Übersicht zeigt jedem das Passende', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  const { frage } = z.frageAnlegen(a, s, { text: 'Spitzname?' });
  z.frageAnlegen(a, s, { text: 'Lieblingsfach?' });
  z.antwortSpeichern(b, s, frage.id, 'Benny');
  z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Nett' });
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberName: 'Herr Müller', text: 'Steht im Buch.' });
  const { umfrage } = z.umfrageAnlegen(a, s, { frage: 'Wer?' });
  z.melden(c, s, z.ueberMich(c, s).beitraege[0].id, 'nein');

  const fuerBen = z.uebersicht(b, s);
  assert.deepEqual(
    { anzahlFragen: fuerBen.anzahlFragen, meineAntworten: fuerBen.meineAntworten, ueberMich: fuerBen.ueberMich },
    { anzahlFragen: 2, meineAntworten: 1, ueberMich: 0 });
  assert.equal(fuerBen.istRedaktion, false);
  assert.equal(fuerBen.ungelesenGemeldet, null, 'Meldungen gehen Ben nichts an');
  assert.equal(fuerBen.offeneUmfragen, 1);

  const fuerAnna = z.uebersicht(a, s);
  assert.equal(fuerAnna.istRedaktion, true);
  assert.equal(fuerAnna.ungelesenGemeldet, 1);
  assert.equal(fuerAnna.anzahlZitate, 1);
  assert.equal(fuerAnna.anzahlKommentare, 1);

  z.stimmen(b, s, umfrage.id, { zielBenutzerId: c });
  assert.equal(z.uebersicht(b, s).offeneUmfragen, 0);
});

test('Abizeitung ist zwischen Stufen getrennt', async () => {
  const { kern, a, b, c, s } = await abiStufe();
  const z = kern.abizeitung;
  z.frageAnlegen(a, s, { text: 'Spitzname?' });
  z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Nett' });

  const fremd = await kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  const andere = kern.stufen.stufeAnlegen(fremd.benutzer.id, { name: 'Andere Stufe' });
  const zId = fremd.benutzer.id, aId = andere.stufe.id;

  assert.equal(z.fragen(zId, aId).fragen.length, 0);
  assert.equal(z.sammlung(zId, aId, 'kommentar').beitraege.length, 0);
  assert.equal(z.umfragen(zId, aId).umfragen.length, 0);
  assert.throws(() => z.fragen(zId, s), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => z.ueberMich(zId, s), fehlerCode('KEIN_ZUGRIFF'));

  // Ein Kommentar über ein Mitglied einer fremden Stufe geht nicht
  assert.throws(() => z.beitragAnlegen(zId, aId, { typ: 'kommentar', ueberBenutzerId: c, text: 'Hallo' }),
    fehlerCode('ZIEL_NICHT_GEFUNDEN'));
});

test('Das Protokoll der Abizeitung dürfen nur Redaktion und Admin lesen', async () => {
  const { kern, a, b, c, m, s } = await abiStufe();
  const z = kern.abizeitung;
  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Nett' });
  z.melden(c, s, beitrag.id, 'nein');
  z.meldungEntscheiden(a, s, beitrag.id, 'entfernen');

  assert.throws(() => kern.stufen.protokollLesen(b, s, { modul: 'abizeitung' }), fehlerCode('NUR_REDAKTION'));
  assert.throws(() => kern.stufen.protokollLesen(m, s, { modul: 'abizeitung' }), fehlerCode('NUR_REDAKTION'),
    'seit der Trennung auch für Stufen-Admins nicht mehr');
  const eintraege = kern.stufen.protokollLesen(a, s, { modul: 'abizeitung' });
  // Die Rollenvergabe steht ebenfalls im Protokoll des Bereichs
  assert.deepEqual(eintraege.map((e) => e.aktion),
    ['meldung_entschieden', 'beitrag_gemeldet', 'vorschlag_angenommen', 'rolle_vorgeschlagen']);


  // Beim Finanzmodul bleibt es dabei, dass alle mitlesen dürfen
  assert.ok(kern.stufen.protokollLesen(b, s, { modul: 'finanzen' }));
});

test('Gesperrte Mitglieder sind aus der Abizeitung draußen', async () => {
  const { kern, a, b, c, m, s } = await abiStufe();
  const z = kern.abizeitung;
  z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Nett' });
  kern.stufen.mitgliedSperren(m, s, b);

  assert.throws(() => z.uebersicht(b, s), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberBenutzerId: c, text: 'Doch noch' }), fehlerCode('KEIN_ZUGRIFF'));
  assert.throws(() => z.beitragAnlegen(c, s, { typ: 'kommentar', ueberBenutzerId: b, text: 'Über Ben' }), fehlerCode('ZIEL_NICHT_GEFUNDEN'));
  assert.equal(z.ueberMich(c, s).beitraege.length, 1, 'was schon geschrieben wurde, bleibt');
});

// ===== Lehrkräfte =====

test('Nur die Redaktion legt Lehrkräfte an', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;

  const { lehrer } = z.lehrerAnlegen(a, s, { name: 'Herr Haag', fach: 'Mathe' });
  assert.deepEqual(lehrer, { id: lehrer.id, name: 'Herr Haag', fach: 'Mathe' });
  assert.throws(() => z.lehrerAnlegen(b, s, { name: 'Frau Meier' }), fehlerCode('NUR_REDAKTION'));
  assert.throws(() => z.lehrerLoeschen(b, s, lehrer.id), fehlerCode('NUR_REDAKTION'));

  // Sehen darf die Liste jedes Mitglied – sonst könnte niemand zitieren
  assert.equal(z.lehrer(b, s).lehrer.length, 1);

  assert.throws(() => z.lehrerAnlegen(a, s, { name: '  ' }), fehlerCode('NAME_LEER'));
  assert.throws(() => z.lehrerAnlegen(a, s, { name: 'herr haag' }), fehlerCode('LEHRER_VORHANDEN'));
  assert.ok(z.lehrerAnlegen(a, s, { name: 'Frau Haag' }), 'ähnliche Namen gehen');
});

test('Lehrkräfte ändern und löschen, Zitate behalten den Namen', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const { lehrer } = z.lehrerAnlegen(a, s, { name: 'Herr Hag', fach: 'Mathe' });

  const geaendert = z.lehrerAendern(a, s, lehrer.id, { name: 'Herr Haag' });
  assert.equal(geaendert.lehrer.name, 'Herr Haag');
  assert.equal(geaendert.lehrer.fach, 'Mathe', 'nicht angegebene Felder bleiben');

  z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: lehrer.id, text: 'Das steht so im Buch.' });
  assert.equal(z.sammlung(a, s, 'zitat').beitraege[0].ueber, 'Herr Haag');

  // Beim Löschen bleibt das Zitat erhalten und behält den Namen
  z.lehrerLoeschen(a, s, lehrer.id);
  assert.equal(z.lehrer(a, s).lehrer.length, 0);
  const zitate = z.sammlung(a, s, 'zitat').beitraege;
  assert.equal(zitate.length, 1);
  assert.equal(zitate[0].ueber, 'Herr Haag');
  assert.equal(zitate[0].ueberLehrerId, null);
});

test('Zitate und Fotos gehen an Lehrkräfte, Kommentare nicht', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const { lehrer } = z.lehrerAnlegen(a, s, { name: 'Herr Haag' });

  const { beitrag } = z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: lehrer.id, text: 'Wer denkt er hat 15 Punkte?' });
  assert.equal(beitrag.ueber, 'Herr Haag');
  assert.equal(beitrag.ueberLehrerId, lehrer.id);

  assert.throws(
    () => z.beitragAnlegen(b, s, { typ: 'kommentar', ueberLehrerId: lehrer.id, text: 'Nervig' }),
    fehlerCode('LEHRER_KOMMENTAR'));
  assert.throws(
    () => z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: 9999, text: 'Wer?' }),
    fehlerCode('LEHRER_NICHT_GEFUNDEN'));

  // Lehrkräfte einer anderen Stufe zählen nicht
  const fremd = await kern.konten.registrieren({ benutzername: 'Zora', passwort: 'zora12345' });
  const andere = kern.stufen.stufeAnlegen(fremd.benutzer.id, { name: 'Andere Stufe' });
  assert.throws(
    () => z.beitragAnlegen(fremd.benutzer.id, andere.stufe.id, { typ: 'zitat', ueberLehrerId: lehrer.id, text: 'Hallo' }),
    fehlerCode('LEHRER_NICHT_GEFUNDEN'));
});

test('Die Grenze pro Person gilt auch je Lehrkraft getrennt', async () => {
  const { kern, a, b, s } = await abiStufe();
  const z = kern.abizeitung;
  const haag = z.lehrerAnlegen(a, s, { name: 'Herr Haag' }).lehrer;
  const meier = z.lehrerAnlegen(a, s, { name: 'Frau Meier' }).lehrer;
  z.maxProZielSetzen(a, s, 2);

  z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: haag.id, text: 'eins' });
  z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: haag.id, text: 'zwei' });
  assert.throws(
    () => z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: haag.id, text: 'drei' }),
    fehlerCode('ZU_VIELE_PRO_PERSON'));

  assert.ok(z.beitragAnlegen(b, s, { typ: 'zitat', ueberLehrerId: meier.id, text: 'eins' }),
    'andere Lehrkraft zählt getrennt');
});

test('Ranking über Lehrkräfte', async () => {
  const { kern, a, b, c, m, s } = await abiStufe();
  const z = kern.abizeitung;

  assert.throws(() => z.umfrageAnlegen(a, s, { frage: 'Wer gibt die meisten Hausaufgaben?', typ: 'lehrer' }),
    fehlerCode('KEINE_LEHRER'));

  const haag = z.lehrerAnlegen(a, s, { name: 'Herr Haag' }).lehrer;
  const meier = z.lehrerAnlegen(a, s, { name: 'Frau Meier' }).lehrer;
  const { umfrage } = z.umfrageAnlegen(a, s, { frage: 'Wer gibt die meisten Hausaufgaben?', typ: 'lehrer' });
  assert.equal(umfrage.typ, 'lehrer');

  z.stimmen(b, s, umfrage.id, { zielLehrerId: haag.id });
  z.stimmen(c, s, umfrage.id, { zielLehrerId: haag.id });
  z.stimmen(m, s, umfrage.id, { zielLehrerId: meier.id });

  assert.equal(z.umfragen(b, s).umfragen[0].meineStimme.zielLehrerId, haag.id);
  assert.equal(z.umfragen(b, s).umfragen[0].ergebnis, null, 'kein Zwischenstand');

  z.umfrageSchliessen(a, s, umfrage.id);
  assert.deepEqual(z.umfragen(b, s).umfragen[0].ergebnis, [
    { name: 'Herr Haag', stimmen: 2 },
    { name: 'Frau Meier', stimmen: 1 },
  ]);

  // Falsche Angaben werden abgelehnt
  z.umfrageSchliessen(a, s, umfrage.id, false);
  assert.throws(() => z.stimmen(b, s, umfrage.id, { zielBenutzerId: c }), fehlerCode('EINGABE_UNGUELTIG'));
  assert.throws(() => z.stimmen(b, s, umfrage.id, { zielLehrerId: 9999 }), fehlerCode('LEHRER_NICHT_GEFUNDEN'));

  // Wird die Lehrkraft gelöscht, verschwinden ihre Stimmen aus dem Ergebnis
  z.lehrerLoeschen(a, s, haag.id);
  z.umfrageSchliessen(a, s, umfrage.id);
  assert.deepEqual(z.umfragen(b, s).umfragen[0].ergebnis, [{ name: 'Frau Meier', stimmen: 1 }]);
});
