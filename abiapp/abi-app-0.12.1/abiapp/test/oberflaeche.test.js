import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

// Baut eine leere Seite auf und stellt die Browser-Objekte global bereit,
// damit die Module aus public/js sich verhalten wie im echten Browser.
function browser() {
  const dom = new JSDOM('<!doctype html><html><body><header id="kopf" hidden><strong id="kopf-stufe"></strong><nav id="kopf-nav"></nav><nav id="kopf-unter"></nav></header><main id="inhalt"></main><div id="meldung" hidden></div></body></html>', {
    url: 'https://abi.example/',
  });
  global.window = dom.window;
  global.document = dom.window.document;
  global.Node = dom.window.Node;
  global.getSelection = () => null;
  global.confirm = () => true;
  global.prompt = () => null;
  return dom;
}

// Ersetzt den Server: liefert vorbereitete Antworten und merkt sich die Aufrufe
function serverAttrappe(antworten) {
  const aufrufe = [];
  global.fetch = async (pfad, optionen = {}) => {
    const methode = optionen.method ?? 'GET';
    aufrufe.push({ methode, pfad, koerper: optionen.body ? JSON.parse(optionen.body) : null });
    const schluessel = Object.keys(antworten).find((s) => {
      const [m, p] = s.split(' ');
      return m === methode && (pfad === p || pfad.startsWith(p + '?'));
    });
    if (!schluessel) {
      return { ok: false, status: 404, text: async () => JSON.stringify({ fehler: { code: 'NICHT_GEFUNDEN', nachricht: `Kein Eintrag für ${methode} ${pfad}` } }) };
    }
    const wert = antworten[schluessel];
    const ergebnis = typeof wert === 'function' ? wert() : wert;
    if (ergebnis?.fehler) {
      return { ok: false, status: ergebnis.status ?? 400, text: async () => JSON.stringify({ fehler: ergebnis.fehler }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(ergebnis) };
  };
  return aufrufe;
}

const text = (knoten) => knoten.textContent.replace(/\u00a0/g, ' ');
const knopfMit = (knoten, beschriftung) =>
  [...knoten.querySelectorAll('button')].find((b) => b.textContent.includes(beschriftung));

const UEBERSICHT = {
  istLeitung: false,
  barCent: 15050, kontoCent: 100000, gesamtCent: 115050, zielCent: 800000,
  prozent: 14.4, fehlendCent: 684950, einnahmenCent: 25000, ausgabenCent: 3549,
  startBarCent: 15050, startKontoCent: 100000, anzahlBuchungen: 2, darfBuchen: true,
  letzteBuchungen: [
    { id: 2, art: 'ausgabe', topf: 'konto', betragCent: 3549, kategorie: 'Material', beschreibung: 'Farbe', datum: '2026-09-05', erfasser: 'Anna', erstelltAm: '2026-09-05T10:00:00Z', geaendertAm: null, geloeschtAm: null, geloeschtVon: null },
    { id: 1, art: 'einnahme', topf: 'bar', betragCent: 25000, kategorie: 'Kuchenverkauf', beschreibung: '', datum: '2026-09-01', erfasser: 'Anna', erstelltAm: '2026-09-01T10:00:00Z', geaendertAm: null, geloeschtAm: null, geloeschtVon: null },
  ],
};

const VERLAUF = {
  zielCent: 800000,
  punkte: [
    { datum: '2026-08-31', barCent: 15050, kontoCent: 100000, gesamtCent: 115050 },
    { datum: '2026-09-01', barCent: 40050, kontoCent: 100000, gesamtCent: 140050 },
    { datum: '2026-09-05', barCent: 40050, kontoCent: 96451, gesamtCent: 136501 },
  ],
};

const ZUSTAND = {
  benutzer: { id: 1, benutzername: 'Marc', hatPasswort: true },
  stufen: [{ id: 3, name: 'Abi 2027', istAdmin: true }],
  stufe: { id: 3, name: 'Abi 2027', istAdmin: true },
};

beforeEach(() => { browser(); });

test('Beträge und Datum werden deutsch formatiert', async () => {
  const { euro, centAlsFeld, datum } = await import('../public/js/dom.js');
  assert.equal(euro(115050).replace(/\u00a0/g, ' '), '1.150,50 €');
  assert.equal(euro(0).replace(/\u00a0/g, ' '), '0,00 €');
  assert.equal(euro(-500).replace(/\u00a0/g, ' '), '-5,00 €');
  assert.equal(centAlsFeld(1250), '12,50');
  assert.equal(centAlsFeld(0), '0,00');
  assert.equal(datum('2026-09-01'), '01.09.2026');
});

test('Texte werden nie als HTML eingefügt', async () => {
  const { el } = await import('../public/js/dom.js');
  const knoten = el('div', { text: '<img src=x onerror=alert(1)>' });
  assert.equal(knoten.querySelector('img'), null);
  assert.equal(knoten.textContent, '<img src=x onerror=alert(1)>');

  const mitKind = el('p', {}, '<b>fett</b>');
  assert.equal(mitKind.querySelector('b'), null);
});

test('Übersicht zeigt Stände, Ziel und letzte Buchungen', async () => {
  serverAttrappe({
    'GET /api/stufen/3/leitungen/finanzen': LEITUNGEN,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
    'GET /api/stufen/3/vorschlaege/finanzen': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/vorschlaege/abizeitung': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/finanzen/uebersicht': UEBERSICHT,
    'GET /api/stufen/3/finanzen/verlauf': VERLAUF,
  });
  const { uebersichtSeite } = await import('../public/js/seiten/finanzen.js');
  const seite = await uebersichtSeite(ZUSTAND);
  const inhalt = text(seite);

  assert.match(inhalt, /1\.150,50 €/, 'Gesamtstand');
  assert.match(inhalt, /150,50 €/, 'Bar');
  assert.match(inhalt, /1\.000,00 €/, 'Konto');
  assert.match(inhalt, /14,4 % von 8\.000,00 €/, 'Prozent mit Komma, nicht mit Punkt');
  assert.match(inhalt, /noch 6\.849,50 €/);
  assert.match(inhalt, /Kuchenverkauf/);
  assert.match(inhalt, /\+250,00 €/, 'Einnahme mit Plus');
  assert.match(inhalt, /−35,49 €/, 'Ausgabe mit Minus');
  assert.equal(seite.querySelector('.balken > div').style.width, '14.4%');
  assert.equal(seite.querySelectorAll('svg.verlauf polyline').length, 1);
});

test('Übersicht ohne Buchungen und ohne Ziel', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/uebersicht': { ...UEBERSICHT, zielCent: 0, prozent: null, fehlendCent: null, anzahlBuchungen: 0, letzteBuchungen: [] },
    'GET /api/stufen/3/finanzen/verlauf': { punkte: [], zielCent: 0 },
  });
  const { uebersichtSeite } = await import('../public/js/seiten/finanzen.js');
  const seite = await uebersichtSeite(ZUSTAND);
  assert.match(text(seite), /Kein Zielbetrag festgelegt/);
  assert.match(text(seite), /Noch keine Buchungen eingetragen/);
  assert.match(text(seite), /Noch zu wenige Buchungen für einen Verlauf/);
  assert.equal(seite.querySelector('.balken'), null);
});

test('Umbuchung wird als Verschiebung dargestellt, nicht als Einnahme', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/uebersicht': {
      ...UEBERSICHT,
      letzteBuchungen: [{ id: 5, art: 'umbuchung', topf: 'bar', betragCent: 10000, kategorie: '', beschreibung: 'eingezahlt', datum: '2026-09-06', erfasser: 'Anna', erstelltAm: '2026-09-06T10:00:00Z', geaendertAm: null, geloeschtAm: null, geloeschtVon: null }],
    },
    'GET /api/stufen/3/finanzen/verlauf': VERLAUF,
  });
  const { uebersichtSeite } = await import('../public/js/seiten/finanzen.js');
  const inhalt = text(await uebersichtSeite(ZUSTAND));
  assert.match(inhalt, /Bar → Konto/);
  assert.doesNotMatch(inhalt, /\+100,00 €/);
});

test('Buchungsformular schickt die eingegebenen Werte an den Server', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/finanzen/buchungen': { buchungen: UEBERSICHT.letzteBuchungen },
    'GET /api/stufen/3/finanzen/kategorien': { kategorien: [{ name: 'Material', anzahl: 1, saldoCent: -3549 }] },
    'GET /api/stufen/3/finanzen/uebersicht': UEBERSICHT,
    'POST /api/stufen/3/finanzen/buchungen': { buchung: {}, staende: UEBERSICHT },
  });
  const { buchungenSeite } = await import('../public/js/seiten/finanzen.js');
  let neuGezeichnet = 0;
  const seite = await buchungenSeite(ZUSTAND, { neuZeichnen: async () => { neuGezeichnet++; } });
  document.getElementById('inhalt').append(seite);

  const form = seite.querySelector('form');
  form.querySelector('[name=betrag]').value = '12,50';
  form.querySelector('[name=kategorie]').value = 'Kuchenverkauf';
  form.querySelector('[name=beschreibung]').value = 'Pausenverkauf';
  form.querySelector('[name=art]').value = 'ausgabe';
  form.querySelector('[name=datum]').value = '2026-09-07';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));

  const gesendet = aufrufe.find((a) => a.methode === 'POST');
  assert.deepEqual(gesendet.koerper, {
    art: 'ausgabe', topf: 'bar', betrag: '12,50',
    kategorie: 'Kuchenverkauf', beschreibung: 'Pausenverkauf', datum: '2026-09-07',
  });
  assert.equal(neuGezeichnet, 1);
});

test('Fehler vom Server erscheinen im Formular statt die Seite zu zerstören', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/buchungen': { buchungen: [] },
    'GET /api/stufen/3/finanzen/kategorien': { kategorien: [] },
    'GET /api/stufen/3/finanzen/uebersicht': UEBERSICHT,
    'POST /api/stufen/3/finanzen/buchungen': { status: 400, fehler: { code: 'BETRAG_UNGUELTIG', nachricht: 'Der Betrag muss größer als 0 sein, z. B. 12,50.' } },
  });
  const { buchungenSeite } = await import('../public/js/seiten/finanzen.js');
  const seite = await buchungenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const form = seite.querySelector('form');
  form.querySelector('[name=betrag]').value = 'viel';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));

  const fehler = form.querySelector('.fehler');
  assert.equal(fehler.hidden, false);
  assert.match(fehler.textContent, /Betrag muss größer als 0/);
  assert.equal(form.querySelector('button[type=submit]').disabled, false, 'Knopf ist wieder benutzbar');
});

test('Zuschauer sehen kein Formular und keine Knöpfe zum Ändern', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/buchungen': { buchungen: UEBERSICHT.letzteBuchungen },
    'GET /api/stufen/3/finanzen/kategorien': { kategorien: [] },
    'GET /api/stufen/3/finanzen/uebersicht': { ...UEBERSICHT, darfBuchen: false },
  });
  const { buchungenSeite } = await import('../public/js/seiten/finanzen.js');
  const seite = await buchungenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  assert.equal(seite.querySelector('form'), null, 'kein Buchungsformular');
  assert.equal(knopfMit(seite, 'Löschen'), undefined);
  assert.equal(knopfMit(seite, 'Ändern'), undefined);
  assert.match(text(seite), /Kuchenverkauf/, 'die Buchungen sieht er trotzdem');
});

test('Gelöschte Buchungen werden durchgestrichen angezeigt', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/buchungen': {
      buchungen: [{ ...UEBERSICHT.letzteBuchungen[0], geloeschtAm: '2026-09-06T09:00:00Z', geloeschtVon: 'Marc' }],
    },
    'GET /api/stufen/3/finanzen/kategorien': { kategorien: [] },
    'GET /api/stufen/3/finanzen/uebersicht': UEBERSICHT,
  });
  const { buchungenSeite } = await import('../public/js/seiten/finanzen.js');
  const seite = await buchungenSeite(ZUSTAND, { neuZeichnen: async () => {} });
  const zeile = seite.querySelector('tbody tr');
  assert.match(zeile.className, /geloescht/);
  assert.equal(knopfMit(zeile, 'Löschen'), undefined, 'gelöschte Buchungen kann man nicht nochmal löschen');
});

test('Verwaltung: Admins vergeben keine Bereichsrollen mehr', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3': { id: 3, name: 'Abi 2027', istAdmin: true, rollen: {}, vorlaeufig: {}, beitrittscode: 'ABCD-2345' },
    'GET /api/stufen/3/mitglieder': {
      mitglieder: [
        { benutzerId: 1, benutzername: 'Marc', hatPasswort: true, istAdmin: true, gesperrt: false, beigetretenAm: '2026-09-01T10:00:00Z', rollen: {}, vorlaeufig: {} },
        { benutzerId: 2, benutzername: 'Anna', hatPasswort: false, istAdmin: false, gesperrt: false, beigetretenAm: '2026-09-02T10:00:00Z', rollen: { finanzen: 'leitung' }, vorlaeufig: {} },
      ],
    },
    'GET /api/stufen/3/protokoll': { eintraege: [] },
    'GET /api/stufen/3/leitungen/finanzen': { leitungen: [{ benutzerId: 2, benutzername: 'Anna', vorlaeufig: false }] },
    'GET /api/stufen/3/leitungen/abizeitung': { leitungen: [] },
    'POST /api/stufen/3/mitglieder/2/notleitung/abizeitung': { gesetzt: true },
    'POST /api/stufen/3/mitglieder/2/admin-vorschlag': { vorschlag: { id: 9 } },
  });
  const { verwaltungSeite } = await import('../public/js/seiten/verwaltung.js');
  const seite = await verwaltungSeite(ZUSTAND, { neuZeichnen: async () => {}, neuLaden: async () => {} });

  const annaZeile = [...seite.querySelectorAll('tbody tr')].find((z) => z.textContent.includes('Anna'));
  assert.match(text(annaZeile), /Finanzleitung/, 'die Rolle steht in der Zeile');
  assert.equal(knopfMit(annaZeile, 'Kasse: Bearbeiter'), undefined, 'Bereichsrollen vergibt der Admin nicht mehr');
  assert.equal(knopfMit(annaZeile, 'Kasse: Leitung bestimmen'), undefined, 'die Kasse hat eine Leitung');

  // Die Abizeitung ist führungslos – hier darf der Admin ausnahmsweise einspringen
  assert.match(text(seite), /Ohne Leitung: Abizeitung/);
  knopfMit(annaZeile, 'Abizeitung: Leitung bestimmen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.at(-1).pfad, '/api/stufen/3/mitglieder/2/notleitung/abizeitung');

  // Admin wird vorgeschlagen, nicht gesetzt
  knopfMit(annaZeile, 'Als Admin vorschlagen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.at(-1).pfad, '/api/stufen/3/mitglieder/2/admin-vorschlag');
  assert.equal(aufrufe.at(-1).methode, 'POST');
});

test('Verwaltung: Nicht-Admins sehen nur den Austritt', async () => {
  serverAttrappe({});
  const { verwaltungSeite } = await import('../public/js/seiten/verwaltung.js');
  const zustand = { ...ZUSTAND, stufe: { id: 3, name: 'Abi 2027', istAdmin: false } };
  const seite = await verwaltungSeite(zustand, { neuZeichnen: async () => {}, neuLaden: async () => {} });
  assert.match(text(seite), /nur Admins/);
  assert.ok(knopfMit(seite, 'Stufe verlassen'));
});

test('Startseite: Beitreten mit Code schickt die Eingaben', async () => {
  const aufrufe = serverAttrappe({ 'POST /api/beitreten': { stufe: { id: 3, name: 'Abi 2027' }, neu: true, benutzer: {} } });
  const { startSeite } = await import('../public/js/seiten/start.js');
  let geladen = 0;
  const seite = startSeite({ benutzer: null }, { neuLaden: async () => { geladen++; } });

  seite.querySelector('[name=code]').value = 'abcd-2345';
  seite.querySelector('[name=benutzername]').value = 'Ben';
  seite.querySelector('[name=passwort]').value = '';
  seite.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));

  // Ein leeres Passwortfeld wird gar nicht erst mitgeschickt
  assert.deepEqual(aufrufe[0].koerper, { code: 'abcd-2345', benutzername: 'Ben' });
  assert.equal(geladen, 1);
});

test('Startseite: Umschalten zwischen Beitreten, Anmelden und Registrieren', async () => {
  serverAttrappe({});
  const { startSeite } = await import('../public/js/seiten/start.js');
  const seite = startSeite({ benutzer: null }, { neuLaden: async () => {} });

  assert.match(text(seite), /Mit Code beitreten/);
  knopfMit(seite, 'anmelden').click();
  assert.match(text(seite), /Mit Konto anmelden/);
  knopfMit(seite, 'Reset-Code').click();
  assert.match(text(seite), /Reset-Code einlösen/);
});

test('Konto ohne Passwort: Hinweis und kein Feld für das alte Passwort', async () => {
  serverAttrappe({});
  const { kontoSeite } = await import('../public/js/seiten/verwaltung.js');
  const zustand = { ...ZUSTAND, benutzer: { id: 1, benutzername: 'Anna', hatPasswort: false } };
  const seite = await kontoSeite(zustand, { neuLaden: async () => {} });

  assert.match(text(seite), /nur auf diesem Gerät angemeldet/);
  assert.equal(seite.querySelectorAll('input[type=password]').length, 1);
  assert.ok(knopfMit(seite, 'Passwort setzen'));
  assert.equal(knopfMit(seite, 'Alle anderen Geräte abmelden'), undefined);
});

test('Protokollseite erklärt Änderungen in Worten', async () => {
  serverAttrappe({
    'GET /api/stufen/3/protokoll': {
      eintraege: [
        { id: 3, modul: 'finanzen', aktion: 'buchung_geaendert', akteur: 'Anna', ziel: null, zeit: '2026-09-06T10:00:00Z', details: { buchungId: 1, aenderungen: { betragCent: { von: 5000, zu: 4550 } } } },
        { id: 2, modul: 'finanzen', aktion: 'buchung_angelegt', akteur: 'Anna', ziel: null, zeit: '2026-09-05T10:00:00Z', details: { buchungId: 1, art: 'ausgabe', topf: 'bar', betragCent: 5000, beschreibung: 'Farbe' } },
      ],
    },
  });
  const { protokollSeite } = await import('../public/js/seiten/finanzen.js');
  const inhalt = text(await protokollSeite(ZUSTAND));
  assert.match(inhalt, /Buchung geändert/);
  assert.match(inhalt, /betrag: 50,00 € → 45,50 €/);
  assert.match(inhalt, /Ausgabe · 50,00 € · Farbe/);
});

test('Serverfehler beim Laden zeigt eine Meldung statt einer leeren Seite', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/uebersicht': { status: 403, fehler: { code: 'KEIN_ZUGRIFF', nachricht: 'Du hast keinen Zugriff auf diese Stufe.' } },
    'GET /api/stufen/3/finanzen/verlauf': VERLAUF,
  });
  const { uebersichtSeite } = await import('../public/js/seiten/finanzen.js');
  await assert.rejects(() => uebersichtSeite(ZUSTAND), (f) => f.code === 'KEIN_ZUGRIFF' && f.status === 403);
});

// ===== Abizeitung =====

const ABI_UEBERSICHT = {
  phase: 'sammeln', maxProZiel: 0, istRedaktion: false, istLeitung: false,
  anzahlFragen: 2, meineAntworten: 1, ueberMich: 2, ungelesenGemeldet: null,
  anzahlKommentare: 5, anzahlZitate: 3, offeneUmfragen: 1, anzahlUmfragen: 2,
};

const LEITUNGEN = { leitungen: [{ benutzerId: 1, benutzername: 'Marc', vorlaeufig: false }] };
const KEINE_VORSCHLAEGE = { vorschlaege: [] };

const LEHRER = {
  lehrer: [
    { id: 4, name: 'Herr Haag', fach: 'Mathe' },
    { id: 5, name: 'Frau Meier', fach: '' },
  ],
};

const MITGLIEDER = {
  mitglieder: [
    { benutzerId: 1, benutzername: 'Marc' },
    { benutzerId: 2, benutzername: 'Anna' },
    { benutzerId: 3, benutzername: 'Ben' },
  ],
};

test('Abizeitung-Übersicht zeigt den eigenen Stand und führt weiter', async () => {
  serverAttrappe({ 'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT });
  const { abiUebersichtSeite } = await import('../public/js/seiten/abizeitung.js');
  const ziele = [];
  const seite = await abiUebersichtSeite(ZUSTAND, { geheZu: (p) => ziele.push(p) });

  assert.match(text(seite), /Sammelphase/);
  assert.match(text(seite), /1\/2/, 'Steckbrief-Stand');
  assert.match(text(seite), /noch nicht fertig/);
  assert.doesNotMatch(text(seite), /Zur Redaktion/, 'ohne Redaktionsrolle kein Redaktionsbereich');

  knopfMit(seite, 'Über mich').click();
  assert.deepEqual(ziele, ['/stufe/3/abizeitung/ueber-mich']);
});

test('Abizeitung-Übersicht weist die Redaktion auf offene Meldungen hin', async () => {
  serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, istRedaktion: true, ungelesenGemeldet: 2 },
  });
  const { abiUebersichtSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await abiUebersichtSeite(ZUSTAND, { geheZu: () => {} });
  assert.match(text(seite), /2 gemeldete Beiträge/);
});

test('Steckbrief speichert eine Antwort beim Verlassen des Feldes', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/steckbriefe/1': {
      benutzerId: 1, eigener: true,
      antworten: [
        { id: 7, text: 'Dein Spitzname?', typ: 'kurz', position: 0, antwort: '' },
        { id: 8, text: 'Peinlichster Moment?', typ: 'lang', position: 1, antwort: 'Gestolpert.' },
      ],
    },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'PUT /api/stufen/3/abizeitung/steckbrief/7': { frageId: 7, antwort: 'Marcy' },
  });
  const { steckbriefSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await steckbriefSeite(ZUSTAND, { neuZeichnen: async () => {} });

  // Die Datei-Auswahl fürs Porträt steht davor und gehört nicht zu den Antworten
  const felder = seite.querySelectorAll('input:not([type=file]), textarea');
  assert.equal(felder[1].tagName, 'TEXTAREA', 'lange Antworten bekommen ein großes Feld');
  assert.equal(felder[1].value, 'Gestolpert.');

  felder[0].value = 'Marcy';
  felder[0].dispatchEvent(new window.Event('blur'));
  await new Promise((f) => setTimeout(f, 10));
  const gesendet = aufrufe.find((a) => a.methode === 'PUT');
  assert.deepEqual(gesendet.koerper, { antwort: 'Marcy' });

  // Ohne Änderung wird nicht erneut gespeichert
  felder[0].dispatchEvent(new window.Event('blur'));
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.filter((a) => a.methode === 'PUT').length, 1);
});

test('Steckbrief ist in der Prüfphase gesperrt', async () => {
  serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, phase: 'pruefen' },
    'GET /api/stufen/3/abizeitung/steckbriefe/1': {
      benutzerId: 1, eigener: true,
      antworten: [{ id: 7, text: 'Spitzname?', typ: 'kurz', position: 0, antwort: 'Marcy' }],
    },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
  });
  const { steckbriefSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await steckbriefSeite(ZUSTAND, { neuZeichnen: async () => {} });
  assert.equal(seite.querySelector('input').disabled, true);
  assert.match(text(seite), /Prüfphase/);
});

test('Schreiben: Kommentar über eine Person abschicken', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/abizeitung/beitraege/meine': { beitraege: [] },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'POST /api/stufen/3/abizeitung/beitraege': { beitrag: { id: 1 } },
  });
  const { schreibenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await schreibenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const auswahl = seite.querySelectorAll('select')[1];
  assert.deepEqual([...auswahl.options].map((o) => o.textContent), ['Person auswählen…', 'Anna', 'Ben'],
    'sich selbst kann man nicht auswählen');

  auswahl.value = '3';
  seite.querySelector('textarea').value = 'Immer gut gelaunt.';
  seite.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));

  assert.deepEqual(aufrufe.at(-1).koerper, { typ: 'kommentar', ueberBenutzerId: 3, text: 'Immer gut gelaunt.' });
});

test('Schreiben: Namen außerhalb der Stufe gibt es nur bei Zitaten', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/abizeitung/beitraege/meine': { beitraege: [] },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'POST /api/stufen/3/abizeitung/beitraege': { beitrag: { id: 1 } },
  });
  const { schreibenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await schreibenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const typ = seite.querySelectorAll('select')[0];
  const person = seite.querySelectorAll('select')[1];
  const namensFeld = seite.querySelectorAll('label')[2];
  const werte = () => [...person.options].map((o) => o.value);

  assert.equal(werte().includes('ausserhalb'), false, 'bei Kommentaren keine Außenstehenden');
  assert.equal(namensFeld.hidden, true);

  typ.value = 'zitat';
  typ.dispatchEvent(new window.Event('change'));
  assert.equal(werte().includes('ausserhalb'), true);
  assert.equal(namensFeld.hidden, true, 'das Namensfeld kommt erst, wenn man es auswählt');

  person.value = 'ausserhalb';
  person.dispatchEvent(new window.Event('change'));
  assert.equal(namensFeld.hidden, false);

  namensFeld.querySelector('input').value = 'Herr Müller';
  seite.querySelector('textarea').value = 'Das steht so im Buch.';
  seite.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { typ: 'zitat', ueberName: 'Herr Müller', text: 'Das steht so im Buch.' });
});

test('Schreiben: kein widersprüchlicher Zustand mit Lehrername und Kommentar', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/abizeitung/beitraege/meine': { beitraege: [] },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'POST /api/stufen/3/abizeitung/beitraege': { beitrag: { id: 1 } },
  });
  const { schreibenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await schreibenSeite(ZUSTAND, { neuZeichnen: async () => {} });
  const form = seite.querySelector('form');
  const typ = seite.querySelectorAll('select')[0];
  const person = seite.querySelectorAll('select')[1];
  const namensFeld = seite.querySelectorAll('label')[2].querySelector('input');

  // Zitat mit Lehrername anfangen, dann doch auf Kommentar umschalten
  typ.value = 'zitat';
  typ.dispatchEvent(new window.Event('change'));
  person.value = 'ausserhalb';
  person.dispatchEvent(new window.Event('change'));
  namensFeld.value = 'Herr Haag';

  typ.value = 'kommentar';
  typ.dispatchEvent(new window.Event('change'));
  assert.equal(person.value, '', 'die Auswahl fällt zurück');
  assert.equal(namensFeld.value, '', 'der Name wird mit ausgeblendet gelöscht');

  // Abschicken ohne Ziel wird gleich hier erklärt, nicht erst vom Server
  form.querySelector('textarea').value = 'Ein Kommentar';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));
  assert.match(form.querySelector('.fehler').textContent, /über wen der Kommentar geht/);
  assert.equal(aufrufe.filter((a) => a.methode === 'POST').length, 0);

  // Und ein Zitat von außerhalb ohne Namen ebenso
  typ.value = 'zitat';
  typ.dispatchEvent(new window.Event('change'));
  person.value = 'ausserhalb';
  person.dispatchEvent(new window.Event('change'));
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));
  assert.match(form.querySelector('.fehler').textContent, /Namen ein/);
  assert.equal(aufrufe.filter((a) => a.methode === 'POST').length, 0);
});

test('Über mich: melden, und gemeldete Beiträge nicht doppelt', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/beitraege/ueber-mich': {
      beitraege: [
        { id: 5, typ: 'kommentar', text: 'Gemeiner Spruch', ueber: '', status: 'neu', meldegrund: null, gemeldetAm: null, erstelltAm: '2026-09-05T10:00:00Z', geaendertAm: null },
        { id: 6, typ: 'zitat', text: 'Schon gemeldet', ueber: '', status: 'gemeldet', meldegrund: 'nein', gemeldetAm: '2026-09-06T10:00:00Z', erstelltAm: '2026-09-05T10:00:00Z', geaendertAm: null },
      ],
    },
    'POST /api/stufen/3/abizeitung/beitraege/5/melden': { gemeldet: true },
  });
  const { ueberMichSeite } = await import('../public/js/seiten/abizeitung.js');
  global.prompt = () => 'Das verletzt mich.';
  const seite = await ueberMichSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const zeilen = seite.querySelectorAll('tbody tr');
  assert.equal(knopfMit(zeilen[1], 'Melden'), undefined, 'schon gemeldet');
  assert.match(text(zeilen[1]), /Die Redaktion entscheidet/);
  assert.equal(text(seite).includes('Autor'), false);

  knopfMit(zeilen[0], 'Melden').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { grund: 'Das verletzt mich.' });
});

test('Umfragen: abstimmen, kein Zwischenstand, Ergebnis nach dem Schließen', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/abizeitung/umfragen': {
      phase: 'sammeln', istRedaktion: false,
      umfragen: [
        { id: 1, frage: 'Wer kommt zu spät?', typ: 'person', geschlossen: false, optionen: [], meineStimme: null, abgegebeneStimmen: 4, ergebnis: null },
        { id: 2, frage: 'Bestes Motto?', typ: 'option', geschlossen: true, optionen: [{ id: 9, text: 'ABIrakadabra' }], meineStimme: { optionId: 9 }, abgegebeneStimmen: 1, ergebnis: [{ name: 'ABIrakadabra', stimmen: 1 }] },
      ],
    },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'POST /api/stufen/3/abizeitung/umfragen/1/stimme': { umfrage: {} },
  });
  const { umfragenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await umfragenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  assert.match(text(seite), /Bisher 4 Stimmen/);
  assert.doesNotMatch(text(seite), /Zwischenstand/);
  assert.match(text(seite), /ABIrakadabra/);
  assert.match(text(seite), /Geschlossen · 1 Stimme(?!n)/, 'Einzahl bei einer Stimme');
  assert.equal(knopfMit(seite, 'Abstimmung schließen'), undefined, 'nur die Redaktion darf schließen');

  seite.querySelector('select').value = '2';
  knopfMit(seite, 'Abstimmen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { zielBenutzerId: 2 });
});

test('Umfragen: die Redaktion kann anlegen, schließen und löschen', async () => {
  serverAttrappe({
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/abizeitung/umfragen': {
      phase: 'sammeln', istRedaktion: true,
      umfragen: [{ id: 1, frage: 'Wer kommt zu spät?', typ: 'person', geschlossen: false, optionen: [], meineStimme: null, abgegebeneStimmen: 4, ergebnis: [{ name: 'Ben', stimmen: 4 }] }],
    },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
  });
  const { umfragenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await umfragenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  assert.ok(knopfMit(seite, 'Umfrage anlegen'));
  assert.ok(knopfMit(seite, 'Abstimmung schließen'));
  assert.ok(knopfMit(seite, 'Löschen'));
  assert.match(text(seite), /Zwischenstand – nur die Redaktion sieht ihn/);
});

test('Redaktionsseite: Meldung mit Autor, Phase und Fragen', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, istRedaktion: true, istLeitung: true, ungelesenGemeldet: 1 },
    'GET /api/stufen/3/leitungen/finanzen': LEITUNGEN,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
    'GET /api/stufen/3/vorschlaege/finanzen': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/vorschlaege/abizeitung': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/abizeitung/fragen': { fragen: [{ id: 7, text: 'Spitzname?', typ: 'kurz', position: 0 }] },
    'GET /api/stufen/3/abizeitung/meldungen': {
      meldungen: [{ id: 5, typ: 'kommentar', text: 'Gemeiner Spruch', ueber: 'Anna', autor: 'Ben', status: 'gemeldet', meldegrund: 'verletzend', gemeldetAm: '2026-09-06T10:00:00Z', erstelltAm: '2026-09-05T10:00:00Z', geaendertAm: null }],
    },
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
    'GET /api/stufen/3/vorschlaege/abizeitung': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'GET /api/stufen/3/abizeitung/steckbrief-stand': {
      anzahlFragen: 1,
      mitglieder: [{ benutzerId: 2, benutzername: 'Anna', beantwortet: 1 }, { benutzerId: 3, benutzername: 'Ben', beantwortet: 0 }],
    },
    'POST /api/stufen/3/abizeitung/meldungen/5': { entscheidung: 'entfernen' },
  });
  const { redaktionSeite } = await import('../public/js/seiten/redaktion.js');
  const seite = await redaktionSeite(ZUSTAND, { neuZeichnen: async () => {} });

  assert.match(text(seite), /geschrieben von Ben/, 'erst hier steht der Autor');
  assert.match(text(seite), /verletzend/);
  assert.match(text(seite), /1 von 2 sind fertig/);

  knopfMit(seite, 'Entfernen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { entscheidung: 'entfernen' });
});

test('Redaktionsseite bleibt für alle anderen zu', async () => {
  serverAttrappe({ 'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT });
  const { redaktionSeite } = await import('../public/js/seiten/redaktion.js');
  const seite = await redaktionSeite(ZUSTAND, { neuZeichnen: async () => {} });
  assert.match(text(seite), /nur die Redaktion/);
  assert.equal(seite.querySelector('form'), null);
});

test('Fotoseite: Galerie und Upload-Formular', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, anzahlFotos: 2, istRedaktion: true },
    'GET /api/stufen/3/abizeitung/fotos': {
      fotos: [
        { id: 11, typ: 'foto', text: 'Kursfahrt', ueber: 'Anna', ueberBenutzerId: 2, status: 'neu', dateiTyp: 'image/jpeg', dateiGroesse: 1234, meldegrund: null, gemeldetAm: null, erstelltAm: '2026-09-05T10:00:00Z', geaendertAm: null },
        { id: 12, typ: 'foto', text: '', ueber: '', ueberBenutzerId: null, status: 'neu', dateiTyp: 'image/png', dateiGroesse: 999, meldegrund: null, gemeldetAm: null, erstelltAm: '2026-09-06T10:00:00Z', geaendertAm: null },
      ],
    },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'DELETE /api/stufen/3/abizeitung/moderation/beitraege/11': { entfernt: true },
  });
  const { fotosSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await fotosSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const bilder = seite.querySelectorAll('.galerie img');
  assert.equal(bilder.length, 2);
  assert.equal(bilder[0].getAttribute('src'), '/api/stufen/3/abizeitung/fotos/11/datei');
  assert.equal(bilder[0].getAttribute('alt'), 'Kursfahrt');
  assert.equal(bilder[1].getAttribute('alt'), 'Foto aus der Abizeitung', 'auch ohne Unterschrift ein Alt-Text');
  assert.match(text(seite), /mit Anna/);

  assert.equal(seite.querySelector('input[type=file]').accept, 'image/jpeg,image/png,image/webp,image/heic');

  assert.ok(seite.querySelector('form .fehler'), 'Fehlermeldungen stehen im Formular');
  assert.ok(seite.querySelectorAll('.fehler').length >= 2, 'Galerie hat ein eigenes Fehlerfeld');

  knopfMit(seite, 'Entfernen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.at(-1).methode, 'DELETE');
  assert.equal(aufrufe.at(-1).pfad, '/api/stufen/3/abizeitung/moderation/beitraege/11');
});

test('Fotoseite: zu große und falsche Dateien werden vor dem Senden abgefangen', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/fotos': { fotos: [] },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
  });
  const { fotosSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await fotosSeite(ZUSTAND, { neuZeichnen: async () => {} });
  const form = seite.querySelector('form');
  const feld = form.querySelector('input[type=file]');
  const fehler = form.querySelector('.fehler');
  const absenden = async () => {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((f) => setTimeout(f, 10));
  };

  await absenden();
  assert.match(fehler.textContent, /Bitte wähle zuerst ein Bild/);

  Object.defineProperty(feld, 'files', { value: [{ size: 9 * 1024 * 1024, type: 'image/jpeg' }], configurable: true });
  await absenden();
  assert.match(fehler.textContent, /zu groß/);

  Object.defineProperty(feld, 'files', { value: [{ size: 1000, type: 'image/svg+xml' }], configurable: true });
  await absenden();
  assert.match(fehler.textContent, /kein unterstütztes Bild/);

  assert.equal(aufrufe.filter((a) => a.methode === 'POST').length, 0, 'nichts davon geht an den Server');
});

test('Über mich zeigt Fotos als Bild, nicht als Text', async () => {
  serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/beitraege/ueber-mich': {
      beitraege: [{ id: 11, typ: 'foto', text: 'Kursfahrt', ueber: '', status: 'neu', dateiTyp: 'image/jpeg', dateiGroesse: 1234, meldegrund: null, gemeldetAm: null, erstelltAm: '2026-09-05T10:00:00Z', geaendertAm: null }],
    },
  });
  const { ueberMichSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await ueberMichSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const bild = seite.querySelector('img.foto-klein');
  assert.ok(bild, 'Foto wird angezeigt');
  assert.equal(bild.getAttribute('src'), '/api/stufen/3/abizeitung/fotos/11/datei');
  assert.match(text(seite), /Foto/);
  assert.ok(knopfMit(seite, 'Melden'), 'auch Fotos kann man melden');
});

test('Schreiben: Lehrkräfte stehen nur bei Zitaten zur Auswahl', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/abizeitung/beitraege/meine': { beitraege: [] },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'POST /api/stufen/3/abizeitung/beitraege': { beitrag: { id: 1 } },
  });
  const { schreibenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await schreibenSeite(ZUSTAND, { neuZeichnen: async () => {} });
  const typ = seite.querySelectorAll('select')[0];
  const person = seite.querySelectorAll('select')[1];
  const werte = () => [...person.options].map((o) => o.value);

  assert.equal(werte().includes('lehrer:4'), false, 'bei Kommentaren keine Lehrkräfte');

  typ.value = 'zitat';
  typ.dispatchEvent(new window.Event('change'));
  assert.equal(werte().includes('lehrer:4'), true);
  assert.match(text(seite), /Herr Haag \(Mathe\)/, 'Fach steht dabei');
  assert.match(text(seite), /Frau Meier/);

  person.value = 'lehrer:4';
  seite.querySelector('textarea').value = 'Wer denkt er hat 15 Punkte?';
  seite.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, {
    typ: 'zitat', ueberLehrerId: 4, text: 'Wer denkt er hat 15 Punkte?',
  });
});

test('Ranking über Lehrkräfte: Auswahl und Stimme', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/umfragen': {
      phase: 'sammeln', istRedaktion: false,
      umfragen: [{ id: 7, frage: 'Wer gibt die meisten Hausaufgaben?', typ: 'lehrer', geschlossen: false, optionen: [], meineStimme: null, abgegebeneStimmen: 2, ergebnis: null }],
    },
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'POST /api/stufen/3/abizeitung/umfragen/7/stimme': { umfrage: {} },
  });
  const { umfragenSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await umfragenSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const auswahl = seite.querySelector('select');
  assert.deepEqual([...auswahl.options].map((o) => o.textContent),
    ['Lehrkraft auswählen…', 'Herr Haag (Mathe)', 'Frau Meier'], 'Lehrkräfte statt Mitglieder');

  auswahl.value = '5';
  knopfMit(seite, 'Abstimmen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { zielLehrerId: 5 });
});

test('Redaktionsseite: Lehrkräfte anlegen und löschen', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, istRedaktion: true, istLeitung: true },
    'GET /api/stufen/3/abizeitung/fragen': { fragen: [] },
    'GET /api/stufen/3/abizeitung/meldungen': { meldungen: [] },
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
    'GET /api/stufen/3/vorschlaege/abizeitung': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'GET /api/stufen/3/abizeitung/steckbrief-stand': { anzahlFragen: 0, mitglieder: [] },
    'POST /api/stufen/3/abizeitung/lehrer': { lehrer: { id: 6, name: 'Frau Schmidt', fach: 'Deutsch' } },
    'DELETE /api/stufen/3/abizeitung/lehrer/4': { geloescht: true },
  });
  const { redaktionSeite } = await import('../public/js/seiten/redaktion.js');
  const seite = await redaktionSeite(ZUSTAND, { neuZeichnen: async () => {} });

  assert.match(text(seite), /Lehrkräfte \(2\)/);
  assert.match(text(seite), /Herr Haag/);

  const form = [...seite.querySelectorAll('form')].find((f) => f.textContent.includes('Lehrkraft hinzufügen'));
  form.querySelectorAll('input')[0].value = 'Frau Schmidt';
  form.querySelectorAll('input')[1].value = 'Deutsch';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { name: 'Frau Schmidt', fach: 'Deutsch' });

  const haagZeile = [...seite.querySelectorAll('tbody tr')].find((z) => z.textContent.includes('Herr Haag'));
  knopfMit(haagZeile, 'Löschen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.at(-1).pfad, '/api/stufen/3/abizeitung/lehrer/4');
  assert.equal(aufrufe.at(-1).methode, 'DELETE');
});

test('Redaktionsseite bietet alle Download-Formate an', async () => {
  serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, istRedaktion: true, istLeitung: true },
    'GET /api/stufen/3/abizeitung/fragen': { fragen: [] },
    'GET /api/stufen/3/abizeitung/meldungen': { meldungen: [] },
    'GET /api/stufen/3/abizeitung/lehrer': LEHRER,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
    'GET /api/stufen/3/vorschlaege/abizeitung': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'GET /api/stufen/3/abizeitung/steckbrief-stand': { anzahlFragen: 0, mitglieder: [] },
  });
  const { redaktionSeite } = await import('../public/js/seiten/redaktion.js');
  const seite = await redaktionSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const verweise = [...seite.querySelectorAll('.download a')].map((a) => a.getAttribute('href'));
  for (const datei of ['abizeitung.html', 'steckbriefe.csv', 'kommentare.csv', 'zitate.csv', 'umfragen.csv', 'fotos.zip', 'alles.json']) {
    assert.ok(verweise.includes(`/api/stufen/3/abizeitung/export/${datei}`), datei);
  }
  assert.match(text(seite), /In keiner dieser Dateien steht, wer einen Beitrag geschrieben hat/);
});

test('Die Kasse lässt sich als CSV herunterladen', async () => {
  serverAttrappe({
    'GET /api/stufen/3/finanzen/uebersicht': { ...UEBERSICHT, istLeitung: true },
    'GET /api/stufen/3/leitungen/finanzen': LEITUNGEN,
    'GET /api/stufen/3/vorschlaege/finanzen': KEINE_VORSCHLAEGE,
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
  });
  const { einstellungenSeite } = await import('../public/js/seiten/finanzen.js');
  const seite = await einstellungenSeite(ZUSTAND, { neuZeichnen: async () => {} });
  const verweis = seite.querySelector('.download a');
  assert.equal(verweis.getAttribute('href'), '/api/stufen/3/finanzen/export/buchungen.csv');
});

test('Steckbrief: Porträt hochladen und ersetzen', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': ABI_UEBERSICHT,
    'GET /api/stufen/3/abizeitung/steckbriefe/1': {
      benutzerId: 1, eigener: true, portraetId: 42,
      antworten: [{ id: 7, text: 'Spitzname?', typ: 'kurz', position: 0, antwort: 'Marcy' }],
    },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
    'DELETE /api/stufen/3/abizeitung/portraet': { geloescht: true },
  });
  const { steckbriefSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await steckbriefSeite(ZUSTAND, { neuZeichnen: async () => {} });

  const bild = seite.querySelector('img.portraet');
  assert.ok(bild, 'das Porträt wird angezeigt');
  assert.equal(bild.getAttribute('src'), '/api/stufen/3/abizeitung/fotos/42/datei');
  assert.ok(knopfMit(seite, 'Anderes Bild wählen'));

  knopfMit(seite, 'Entfernen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.at(-1).methode, 'DELETE');
  assert.equal(aufrufe.at(-1).pfad, '/api/stufen/3/abizeitung/portraet');
});

test('Steckbrief ohne Porträt zeigt den Hinweis', async () => {
  serverAttrappe({
    'GET /api/stufen/3/abizeitung/uebersicht': { ...ABI_UEBERSICHT, phase: 'pruefen' },
    'GET /api/stufen/3/abizeitung/steckbriefe/1': { benutzerId: 1, eigener: true, portraetId: null, antworten: [] },
    'GET /api/stufen/3/mitglieder-namen': MITGLIEDER,
  });
  const { steckbriefSeite } = await import('../public/js/seiten/abizeitung.js');
  const seite = await steckbriefSeite(ZUSTAND, { neuZeichnen: async () => {} });

  assert.equal(seite.querySelector('img.portraet'), null);
  assert.match(text(seite), /Noch kein Bild hinterlegt/);
  assert.equal(seite.querySelector('input[type=file]').disabled, true, 'in der Prüfphase gesperrt');
});

test('Konto löschen fragt nach einer Bestätigung', async () => {
  const aufrufe = serverAttrappe({ 'POST /api/konto/loeschen': { geloescht: true } });
  const { kontoSeite } = await import('../public/js/seiten/verwaltung.js');
  const seite = await kontoSeite(ZUSTAND, { neuLaden: async () => {} });

  assert.match(text(seite), /Was du selbst über andere geschrieben hast, bleibt anonym/);
  const felder = seite.querySelectorAll('input[type=password]');
  felder[felder.length - 1].value = 'geheim123';
  knopfMit(seite, 'Konto endgültig löschen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.deepEqual(aufrufe.at(-1).koerper, { passwort: 'geheim123' });
});

test('Stufe löschen verlangt den genauen Namen', async () => {
  const aufrufe = serverAttrappe({
    'GET /api/stufen/3': { id: 3, name: 'Abi 2027', istAdmin: true, rollen: {}, vorlaeufig: {}, beitrittscode: 'ABCD-2345' },
    'GET /api/stufen/3/mitglieder': {
      mitglieder: [{ benutzerId: 1, benutzername: 'Marc', hatPasswort: true, istAdmin: true, gesperrt: false, beigetretenAm: '2026-09-01T10:00:00Z', rollen: {}, vorlaeufig: {} }],
    },
    'GET /api/stufen/3/protokoll': { eintraege: [] },
    'GET /api/stufen/3/leitungen/finanzen': LEITUNGEN,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
    'DELETE /api/stufen/3': { geloescht: true, name: 'Abi 2027' },
  });
  const { verwaltungSeite } = await import('../public/js/seiten/verwaltung.js');
  const seite = await verwaltungSeite(ZUSTAND, { neuZeichnen: async () => {}, neuLaden: async () => {} });

  assert.match(text(seite), /Ladet vorher/, 'warnt vor dem Datenverlust');
  const karte = [...seite.querySelectorAll('.karte')].find((k) => k.textContent.includes('Stufe löschen'));
  karte.querySelector('input').value = 'Abi 2027';
  knopfMit(karte, 'Stufe endgültig löschen').click();
  await new Promise((f) => setTimeout(f, 10));
  assert.equal(aufrufe.at(-1).methode, 'DELETE');
  assert.deepEqual(aufrufe.at(-1).koerper, { name: 'Abi 2027' });
});

test('Mit einem zweiten Admin lässt sich die Stufe nicht löschen', async () => {
  serverAttrappe({
    'GET /api/stufen/3': { id: 3, name: 'Abi 2027', istAdmin: true, rollen: {}, vorlaeufig: {}, beitrittscode: 'ABCD-2345' },
    'GET /api/stufen/3/mitglieder': {
      mitglieder: [
        { benutzerId: 1, benutzername: 'Marc', hatPasswort: true, istAdmin: true, gesperrt: false, beigetretenAm: '2026-09-01T10:00:00Z', rollen: {}, vorlaeufig: {} },
        { benutzerId: 2, benutzername: 'Anna', hatPasswort: true, istAdmin: true, gesperrt: false, beigetretenAm: '2026-09-02T10:00:00Z', rollen: {}, vorlaeufig: {} },
      ],
    },
    'GET /api/stufen/3/protokoll': { eintraege: [] },
    'GET /api/stufen/3/leitungen/finanzen': LEITUNGEN,
    'GET /api/stufen/3/leitungen/abizeitung': LEITUNGEN,
  });
  const { verwaltungSeite } = await import('../public/js/seiten/verwaltung.js');
  const seite = await verwaltungSeite(ZUSTAND, { neuZeichnen: async () => {}, neuLaden: async () => {} });

  assert.equal(knopfMit(seite, 'Stufe endgültig löschen'), undefined, 'kein Knopf');
  assert.match(text(seite), /nur, wenn du der einzige Stufen-Admin bist/);
  assert.match(text(seite), /Anna/);

  // Und Anna lässt sich auch nicht hinauswerfen
  const annaZeile = [...seite.querySelectorAll('tbody tr')].find((z) => z.textContent.includes('Anna'));
  assert.equal(knopfMit(annaZeile, 'Entfernen'), undefined);
  assert.equal(knopfMit(annaZeile, 'Sperren'), undefined);
});
