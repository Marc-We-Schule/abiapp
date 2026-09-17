import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { testKern } from './hilfen.js';
import { erstelleApp } from '../server/app.js';

const ORIGIN = 'https://abi.example';

async function starteServer(t, optionen = {}) {
  const { kern, uhr } = testKern();
  let zeitMs = Date.parse('2026-09-11T12:00:00Z');
  const app = erstelleApp({
    kern,
    cookieSicher: false,
    origin: ORIGIN,
    oeffentlichOrdner: fileURLToPath(new URL('../public', import.meta.url)),
    jetzt: () => zeitMs,
    ...optionen,
  });
  const server = await new Promise((fertig) => {
    const s = app.listen(0, '127.0.0.1', () => fertig(s));
  });
  t.after(() => new Promise((fertig) => server.close(fertig)));
  const basis = `http://127.0.0.1:${server.address().port}`;
  return { kern, uhr, basis, limiterVorspulen: (ms) => { zeitMs += ms; } };
}

// Vergibt eine Rolle über die API: vorschlagen und annehmen
async function rolleGebenApi(vorschlagenderGeraet, zielGeraet, stufeId, zielId, modul, rolle) {
  const antwort = await vorschlagenderGeraet.post(
    `/api/stufen/${stufeId}/mitglieder/${zielId}/vorschlaege/${modul}`, { rolle });
  if (antwort.status !== 201) throw new Error(`Vorschlag fehlgeschlagen: ${JSON.stringify(antwort.daten)}`);
  const id = antwort.daten.vorschlag.id;
  const angenommen = await zielGeraet.post(`/api/stufen/${stufeId}/vorschlaege/${id}/antwort`, { antwort: 'annehmen' });
  if (angenommen.status !== 200) throw new Error(`Annahme fehlgeschlagen: ${JSON.stringify(angenommen.daten)}`);
  return angenommen.daten;
}

// Simuliert ein Gerät mit eigenem Cookie
function geraet(basis) {
  let cookie = null;
  async function anfrage(methode, pfad, body, extraHeader = {}) {
    const headers = { ...extraHeader };
    if (cookie) headers.cookie = cookie;
    let daten;
    if (methode !== 'GET') {
      headers['content-type'] ??= 'application/json';
      daten = typeof body === 'string' ? body : JSON.stringify(body ?? {});
    }
    const res = await fetch(basis + pfad, { method: methode, headers, body: daten });
    const setCookie = res.headers.getSetCookie();
    for (const c of setCookie) cookie = /max-age=0/i.test(c) ? null : c.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, daten: json, headers: res.headers, setCookie };
  }
  return {
    get: (pfad, h) => anfrage('GET', pfad, undefined, h),
    post: (pfad, body, h) => anfrage('POST', pfad, body, h),
    put: (pfad, body, h) => anfrage('PUT', pfad, body, h),
    delete: (pfad, body, h) => anfrage('DELETE', pfad, body, h),
    get cookie() { return cookie; },
  };
}

test('Ohne Anmeldung: /api/ich liefert null, geschützte Routen 401', async (t) => {
  const { basis } = await starteServer(t);
  const g = geraet(basis);
  assert.deepEqual((await g.get('/api/ich')).daten, { benutzer: null, stufen: [] });
  const r = await g.get('/api/stufen/1');
  assert.equal(r.status, 401);
  assert.equal(r.daten.fehler.code, 'NICHT_ANGEMELDET');
});

test('Kompletter Ablauf: Stufe anlegen, beitreten, Bearbeiter ernennen, sperren', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const anna = geraet(basis);

  let r = await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  assert.equal(r.status, 201);
  assert.match(r.setCookie[0], /^abi_sitzung=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax$/);
  assert.equal(r.daten.token, undefined, 'Token steht nie im JSON');

  r = await marc.post('/api/stufen', { name: 'Abi 2027' });
  assert.equal(r.status, 201);
  const stufeId = r.daten.stufe.id;
  const code = r.daten.beitrittscode;

  r = await anna.post('/api/beitreten', { code, benutzername: 'Anna' });
  assert.equal(r.status, 201);
  assert.equal(r.daten.benutzer.benutzername, 'Anna');
  assert.equal(r.daten.token, undefined);
  assert.ok(anna.cookie);
  const annaId = r.daten.benutzer.id;

  r = await anna.get(`/api/stufen/${stufeId}`);
  assert.equal(r.daten.beitrittscode, null, 'Zuschauer sehen den Code nicht');
  assert.equal((await anna.get(`/api/stufen/${stufeId}/mitglieder`)).status, 403);

  // Beförderungen gehen nur über einen Vorschlag, den die Person annimmt
  r = await marc.put(`/api/stufen/${stufeId}/mitglieder/${annaId}/rollen/finanzen`, { rolle: 'bearbeiter' });
  assert.equal(r.status, 409);
  assert.equal(r.daten.fehler.code, 'BEFOERDERUNG_VORSCHLAGEN');

  await rolleGebenApi(marc, anna, stufeId, annaId, 'finanzen', 'bearbeiter');
  assert.deepEqual((await anna.get(`/api/stufen/${stufeId}`)).daten.rollen, { finanzen: 'bearbeiter' });

  r = await marc.post(`/api/stufen/${stufeId}/mitglieder/${annaId}/sperren`);
  assert.equal(r.status, 200);
  assert.equal((await anna.get(`/api/stufen/${stufeId}`)).status, 403);
  r = await anna.post('/api/beitreten', { code });
  assert.equal(r.daten.fehler.code, 'GESPERRT');

  r = await marc.get(`/api/stufen/${stufeId}/protokoll`);
  assert.deepEqual(r.daten.eintraege.map((e) => e.aktion), ['gesperrt', 'beigetreten', 'stufe_angelegt']);
});

test('Anmelden auf zweitem Gerät und Abmelden', async (t) => {
  const { basis } = await starteServer(t);
  const handy = geraet(basis);
  const laptop = geraet(basis);
  await handy.post('/api/konto/registrieren', { benutzername: 'Ben', passwort: 'benben123' });

  let r = await laptop.post('/api/anmelden', { benutzername: 'ben', passwort: 'benben123' });
  assert.equal(r.status, 200);
  assert.equal((await laptop.get('/api/ich')).daten.benutzer.benutzername, 'Ben');

  r = await laptop.post('/api/abmelden');
  assert.equal(laptop.cookie, null);
  assert.equal((await laptop.get('/api/ich')).daten.benutzer, null);
  assert.ok((await handy.get('/api/ich')).daten.benutzer, 'Handy bleibt angemeldet');
});

test('Ungültiges oder abgelaufenes Cookie wird gelöscht', async (t) => {
  const { basis } = await starteServer(t);
  const g = geraet(basis);
  const r = await g.get('/api/ich', { cookie: 'abi_sitzung=' + 'x'.repeat(43) });
  assert.equal(r.daten.benutzer, null);
  assert.match(r.setCookie[0], /Max-Age=0/);
});

test('Passwort-Reset über die API', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const annaAlt = geraet(basis);
  const annaNeu = geraet(basis);

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await annaAlt.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna' })).daten.benutzer.id;

  const { code } = (await marc.post(`/api/stufen/${stufe.id}/mitglieder/${annaId}/reset-code`)).daten;
  const r = await annaNeu.post('/api/reset', { benutzername: 'Anna', code, neuesPasswort: 'anna12345' });
  assert.equal(r.status, 200);
  assert.equal(r.daten.stufen[0].name, 'Abi 2027');
  assert.equal((await annaAlt.get('/api/ich')).daten.benutzer, null, 'altes Gerät abgemeldet');
});

test('Schutz: nur JSON, keine fremde Herkunft, kaputtes JSON, unbekannte Route', async (t) => {
  const { basis } = await starteServer(t);
  const g = geraet(basis);

  let r = await g.post('/api/anmelden', 'benutzername=a', { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal(r.status, 415);

  r = await g.post('/api/konto/registrieren', { benutzername: 'Anna' }, { origin: 'https://boese.mwermke.de' });
  assert.equal(r.status, 403);
  assert.equal(r.daten.fehler.code, 'FALSCHE_HERKUNFT');

  r = await g.post('/api/konto/registrieren', { benutzername: 'Anna' }, { origin: ORIGIN });
  assert.equal(r.status, 201, 'eigene Herkunft ist erlaubt');

  r = await g.post('/api/anmelden', '{kaputt');
  assert.equal(r.status, 400);
  assert.equal(r.daten.fehler.code, 'JSON_UNGUELTIG');

  r = await g.post('/api/anmelden', { benutzername: 'x'.repeat(20_000) });
  assert.equal(r.status, 413);

  r = await g.get('/api/gibtsnicht');
  assert.equal(r.status, 404);
  assert.equal(r.daten.fehler.code, 'NICHT_GEFUNDEN');
});

test('Ungültige IDs und Objekte statt Text führen zu 400, nicht zu Serverfehlern', async (t) => {
  const { basis } = await starteServer(t);
  const g = geraet(basis);
  await g.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });

  assert.equal((await g.get('/api/stufen/abc')).status, 400);
  assert.equal((await g.get('/api/stufen/1.5')).status, 400);
  assert.equal((await g.post('/api/stufen', { name: { $gt: '' } })).status, 400);
  assert.equal((await g.post('/api/anmelden', { benutzername: ['Marc'], passwort: { a: 1 } })).status, 401);
  const { stufe } = (await g.post('/api/stufen', { name: 'Abi' })).daten;
  assert.equal((await g.get(`/api/stufen/${stufe.id}/protokoll?modul=a&modul=b`)).status, 200, 'Mehrfach-Parameter fallen auf Standard zurück');
});

test('Sicherheits-Header und Platzhalterseite', async (t) => {
  const { basis } = await starteServer(t);
  const r = await fetch(basis + '/');
  assert.equal(r.status, 200);
  const seite = await r.text();
  assert.match(seite, /Abi-Kasse/);
  assert.match(seite, /<script type="module" src="\/js\/app\.js">/);

  // Die Oberfläche muss auch wirklich ausgeliefert werden
  for (const datei of ['/stil.css', '/js/app.js', '/js/seiten/finanzen.js']) {
    assert.equal((await fetch(basis + datei)).status, 200, datei);
  }
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-powered-by'), null);

  const api = await fetch(basis + '/api/ich');
  assert.equal(api.headers.get('cache-control'), 'no-store');
});

test('Rate-Limit: 10 falsche Passwörter sperren den Namen, nicht andere Namen', async (t) => {
  const { basis, limiterVorspulen } = await starteServer(t);
  const g = geraet(basis);
  await g.post('/api/konto/registrieren', { benutzername: 'Ben', passwort: 'benben123' });
  await g.post('/api/konto/registrieren', { benutzername: 'Carla', passwort: 'carla1234' });

  for (let i = 0; i < 10; i++) {
    assert.equal((await g.post('/api/anmelden', { benutzername: 'Ben', passwort: 'falsch123' })).status, 401);
  }
  let r = await g.post('/api/anmelden', { benutzername: 'Ben', passwort: 'benben123' });
  assert.equal(r.status, 429, 'auch das richtige Passwort wird jetzt abgewiesen');
  assert.ok(Number(r.headers.get('retry-after')) > 0);

  assert.equal((await g.post('/api/anmelden', { benutzername: 'Carla', passwort: 'carla1234' })).status, 200);

  limiterVorspulen(15 * 60_000);
  assert.equal((await g.post('/api/anmelden', { benutzername: 'Ben', passwort: 'benben123' })).status, 200);
});

test('Rate-Limit: erfolgreiche Beitritte zählen nicht als Fehlversuche (Schul-WLAN)', async (t) => {
  const { basis } = await starteServer(t, {
    limits: { fehlversucheProIp: { max: 3, fensterMs: 15 * 60_000 } },
  });
  const marc = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;

  // Viele Schüler hinter derselben IP treten erfolgreich bei
  for (let i = 0; i < 10; i++) {
    const r = await geraet(basis).post('/api/beitreten', { code: beitrittscode, benutzername: `Schueler${i}` });
    assert.equal(r.status, 201);
  }

  // Code raten wird nach 3 Fehlversuchen gestoppt
  const rater = geraet(basis);
  for (let i = 0; i < 3; i++) {
    assert.equal((await rater.post('/api/beitreten', { code: 'AAAA-AAAA', benutzername: `Rater${i}` })).status, 404);
  }
  assert.equal((await rater.post('/api/beitreten', { code: beitrittscode, benutzername: 'Rater' })).status, 429);
});

test('Rate-Limit für neue Konten pro IP', async (t) => {
  const { basis } = await starteServer(t, {
    limits: { neueKontenProIp: { max: 2, fensterMs: 60 * 60_000 } },
  });
  assert.equal((await geraet(basis).post('/api/konto/registrieren', { benutzername: 'Eins' })).status, 201);
  assert.equal((await geraet(basis).post('/api/konto/registrieren', { benutzername: 'Zwei' })).status, 201);
  assert.equal((await geraet(basis).post('/api/konto/registrieren', { benutzername: 'Drei' })).status, 429);
});

test('Finanz-API: buchen, sehen, Rechte, Verlauf', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const anna = geraet(basis);
  const ben = geraet(basis);

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await anna.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna' })).daten.benutzer.id;
  await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' });
  await rolleGebenApi(marc, anna, stufe.id, annaId, 'finanzen', 'bearbeiter');
  const f = `/api/stufen/${stufe.id}/finanzen`;

  let r = await marc.put(`${f}/einstellungen`, { ziel: '8000', startBar: '150,50', startKonto: '1.000' });
  assert.equal(r.daten.zielCent, 800000);
  assert.equal(r.daten.gesamtCent, 115050);

  r = await anna.post(`${f}/buchungen`, { art: 'einnahme', topf: 'bar', betrag: '250,00', kategorie: 'Kuchenverkauf', datum: '01.09.2026' });
  assert.equal(r.status, 201);
  assert.equal(r.daten.buchung.betragCent, 25000);
  assert.equal(r.daten.buchung.datum, '2026-09-01');
  assert.equal(r.daten.buchung.erfasser, 'Anna');
  const buchungId = r.daten.buchung.id;

  await anna.post(`${f}/buchungen`, { art: 'umbuchung', topf: 'bar', betrag: '100', datum: '2026-09-02' });

  // Zuschauer sieht alles, darf aber nicht buchen
  r = await ben.get(`${f}/uebersicht`);
  assert.equal(r.daten.gesamtCent, 140050);
  assert.equal(r.daten.barCent, 15050 + 25000 - 10000);
  assert.equal(r.daten.darfBuchen, false);
  assert.equal(r.daten.letzteBuchungen.length, 2);
  assert.equal((await ben.post(`${f}/buchungen`, { art: 'einnahme', topf: 'bar', betrag: '5' })).status, 403);
  assert.equal((await ben.delete(`${f}/buchungen/${buchungId}`)).status, 403);

  r = await anna.get(`${f}/buchungen?art=einnahme&topf=bar`);
  assert.equal(r.daten.buchungen.length, 1);
  assert.equal((await anna.get(`${f}/kategorien`)).daten.kategorien[0].name, 'Kuchenverkauf');
  assert.equal((await anna.get(`${f}/verlauf`)).daten.punkte.at(-1).gesamtCent, 140050);

  r = await anna.put(`${f}/buchungen/${buchungId}`, { betrag: '240' });
  assert.equal(r.daten.staende.gesamtCent, 139050);
  r = await anna.delete(`${f}/buchungen/${buchungId}`);
  assert.equal(r.daten.staende.gesamtCent, 115050);

  r = await ben.get(`/api/stufen/${stufe.id}/protokoll?modul=finanzen`);
  assert.deepEqual(r.daten.eintraege.map((e) => e.aktion),
    ['buchung_geloescht', 'buchung_geaendert', 'buchung_angelegt', 'buchung_angelegt',
      'einstellungen_geaendert', 'vorschlag_angenommen', 'rolle_vorgeschlagen']);
});

test('Finanz-API: fehlerhafte Eingaben und fremde Stufen', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const f = `/api/stufen/${stufe.id}/finanzen`;

  let r = await marc.post(`${f}/buchungen`, { art: 'einnahme', topf: 'bar', betrag: 'viel' });
  assert.equal(r.status, 400);
  assert.equal(r.daten.fehler.code, 'BETRAG_UNGUELTIG');
  assert.equal((await marc.post(`${f}/buchungen`, { art: 'spende', topf: 'bar', betrag: '5' })).status, 400);
  assert.equal((await marc.put(`${f}/buchungen/abc`, { betrag: '5' })).status, 400);
  assert.equal((await marc.delete(`${f}/buchungen/9999`)).status, 404);
  assert.equal((await marc.get('/api/stufen/9999/finanzen/uebersicht')).status, 403);

  const fremd = geraet(basis);
  await fremd.post('/api/konto/registrieren', { benutzername: 'Fremd' });
  assert.equal((await fremd.get(`${f}/uebersicht`)).status, 403);
  assert.equal((await fremd.get(`${f}/buchungen`)).status, 403);
});

test('Abizeitung-API: Steckbrief, Kommentar, Meldung, Umfrage', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);   // Admin
  const anna = geraet(basis);   // Redaktion
  const ben = geraet(basis);    // normales Mitglied

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await anna.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna' })).daten.benutzer.id;
  const benId = (await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' })).daten.benutzer.id;
  await rolleGebenApi(marc, anna, stufe.id, annaId, 'abizeitung', 'leitung');
  const z = `/api/stufen/${stufe.id}/abizeitung`;

  // Namensliste braucht jedes Mitglied, um jemanden auszuwählen
  let r = await ben.get(`/api/stufen/${stufe.id}/mitglieder-namen`);
  assert.deepEqual(r.daten.mitglieder.map((m) => m.benutzername), ['Anna', 'Ben', 'Marc']);
  assert.equal(r.daten.mitglieder[0].hatPasswort, undefined, 'keine Kontodetails in der Namensliste');

  // Steckbrief
  r = await anna.post(`${z}/fragen`, { text: 'Dein Spitzname?' });
  assert.equal(r.status, 201);
  const frageId = r.daten.frage.id;
  assert.equal((await ben.post(`${z}/fragen`, { text: 'Darf ich das?' })).status, 403);

  await ben.put(`${z}/steckbrief/${frageId}`, { antwort: 'Benny' });
  r = await anna.get(`${z}/steckbriefe/${benId}`);
  assert.equal(r.daten.antworten[0].antwort, 'Benny');

  // Kommentar über Anna
  r = await ben.post(`${z}/beitraege`, { typ: 'kommentar', ueberBenutzerId: annaId, text: 'Immer hilfsbereit.' });
  assert.equal(r.status, 201);
  const beitragId = r.daten.beitrag.id;

  r = await anna.get(`${z}/beitraege/ueber-mich`);
  assert.equal(r.daten.beitraege.length, 1);
  assert.equal(r.daten.beitraege[0].autor, undefined, 'Betroffene erfahren den Autor nicht');
  assert.equal((await marc.get(`${z}/beitraege/ueber-mich`)).daten.beitraege.length, 0);

  // Melden und moderieren
  await anna.post(`${z}/beitraege/${beitragId}/melden`, { grund: 'stimmt so nicht' });
  r = await anna.get(`${z}/meldungen`);
  assert.equal(r.daten.meldungen[0].autor, 'Ben', 'die Redaktion sieht den Autor erst nach der Meldung');
  assert.equal((await ben.get(`${z}/meldungen`)).status, 403);

  await anna.post(`${z}/meldungen/${beitragId}`, { entscheidung: 'entfernen' });
  assert.equal((await anna.get(`${z}/beitraege/ueber-mich`)).daten.beitraege.length, 0);
  assert.equal((await anna.get(`${z}/sammlung/kommentar`)).daten.beitraege.length, 0);

  // Umfrage
  r = await anna.post(`${z}/umfragen`, { frage: 'Wer kommt am häufigsten zu spät?' });
  const umfrageId = r.daten.umfrage.id;
  await ben.post(`${z}/umfragen/${umfrageId}/stimme`, { zielBenutzerId: annaId });
  assert.equal((await ben.get(`${z}/umfragen`)).daten.umfragen[0].ergebnis, null);

  await anna.put(`${z}/umfragen/${umfrageId}`, { geschlossen: true });
  r = await ben.get(`${z}/umfragen`);
  assert.deepEqual(r.daten.umfragen[0].ergebnis, [{ name: 'Anna', stimmen: 1 }]);

  // Phase umschalten sperrt neue Beiträge
  await anna.put(`${z}/phase`, { phase: 'pruefen' });
  r = await ben.post(`${z}/beitraege`, { typ: 'kommentar', ueberBenutzerId: annaId, text: 'Noch was' });
  assert.equal(r.status, 409);
  assert.equal(r.daten.fehler.code, 'PHASE_PRUEFEN');

  // Protokoll der Abizeitung ist nur für die Redaktion
  assert.equal((await ben.get(`/api/stufen/${stufe.id}/protokoll?modul=abizeitung`)).status, 403);
  assert.ok((await anna.get(`/api/stufen/${stufe.id}/protokoll?modul=abizeitung`)).daten.eintraege.length > 0);
});

test('Abizeitung-API: fehlerhafte Eingaben', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const z = `/api/stufen/${stufe.id}/abizeitung`;

  assert.equal((await marc.post(`${z}/fragen`, { text: '' })).status, 400);
  assert.equal((await marc.post(`${z}/beitraege`, { typ: 'brief', text: 'Hallo' })).status, 400);
  assert.equal((await marc.post(`${z}/beitraege`, { typ: 'kommentar', ueberBenutzerId: 9999, text: 'Hi' })).status, 404);
  assert.equal((await marc.put(`${z}/phase`, { phase: 'irgendwas' })).status, 400);
  assert.equal((await marc.get(`${z}/sammlung/quatsch`)).status, 400);
  assert.equal((await marc.delete(`${z}/fragen/abc`)).status, 400);
  assert.equal((await marc.post(`${z}/umfragen`, { frage: 'Was?', typ: 'option', optionen: ['nur eins'] })).status, 400);

  const fremd = geraet(basis);
  await fremd.post('/api/konto/registrieren', { benutzername: 'Fremd' });
  assert.equal((await fremd.get(`${z}/uebersicht`)).status, 403);
  assert.equal((await fremd.get(`${z}/beitraege/ueber-mich`)).status, 403);
});

test('Abizeitung-API: Grenze pro Person einstellen', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const ben = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const marcId = (await marc.get('/api/ich')).daten.benutzer.id;
  await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' });
  const z = `/api/stufen/${stufe.id}/abizeitung`;

  assert.equal((await ben.get(`${z}/uebersicht`)).daten.maxProZiel, 0);
  const schreiben = () => ben.post(`${z}/beitraege`, { typ: 'kommentar', ueberBenutzerId: marcId, text: 'Hallo' });
  for (let i = 0; i < 5; i++) assert.equal((await schreiben()).status, 201);

  assert.equal((await ben.put(`${z}/grenze`, { maxProZiel: 6 })).status, 403, 'nur die Redaktion');
  assert.equal((await marc.put(`${z}/grenze`, { maxProZiel: 99 })).status, 400);
  assert.equal((await marc.put(`${z}/grenze`, { maxProZiel: 6 })).daten.maxProZiel, 6);

  assert.equal((await schreiben()).status, 201, 'die sechste geht noch');
  const zuviel = await schreiben();
  assert.equal(zuviel.status, 409);
  assert.match(zuviel.daten.fehler.nachricht, /höchstens 6/);

  assert.equal((await marc.put(`${z}/grenze`, { maxProZiel: 0 })).daten.maxProZiel, 0);
  assert.equal((await schreiben()).status, 201, 'ohne Grenze wieder frei');
});

test('Foto-API: hochladen, abrufen, Fremdzugriff verwehren', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { erstelleKern } = await import('../server/kern/index.js');
  const { erstelleApp } = await import('../server/app.js');

  const bildOrdner = mkdtempSync(join(tmpdir(), 'abi-webfotos-'));
  const kern = erstelleKern({ fotoOrdner: bildOrdner });
  const app = erstelleApp({ kern, cookieSicher: false, origin: ORIGIN });
  const server = await new Promise((fertig) => {
    const s = app.listen(0, '127.0.0.1', () => fertig(s));
  });
  t.after(() => {
    server.close();
    rmSync(bildOrdner, { recursive: true, force: true });
  });
  const basis = `http://127.0.0.1:${server.address().port}`;

  const marc = geraet(basis);
  const ben = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const marcId = (await marc.get('/api/ich')).daten.benutzer.id;
  await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' });
  const z = `/api/stufen/${stufe.id}/abizeitung`;

  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 5)]);

  // Rohes Bild im Anfragekörper, Angaben in der Adresse
  const hochladen = async (koerper, typ, frage = '') => {
    const antwort = await fetch(`${basis}${z}/fotos${frage}`, {
      method: 'POST',
      headers: { 'content-type': typ, cookie: ben.cookie, origin: ORIGIN },
      body: koerper,
    });
    return { status: antwort.status, daten: await antwort.json().catch(() => null) };
  };

  let r = await hochladen(JPEG, 'image/jpeg', `?beschreibung=${encodeURIComponent('Unsere Kursfahrt')}&ueberBenutzerId=${marcId}`);
  assert.equal(r.status, 201);
  assert.equal(r.daten.beitrag.text, 'Unsere Kursfahrt');
  assert.equal(r.daten.beitrag.ueber, 'Marc');
  const fotoId = r.daten.beitrag.id;

  // Die Datei selbst kommt mit dem richtigen Typ zurück
  const bild = await fetch(`${basis}${z}/fotos/${fotoId}/datei`, { headers: { cookie: marc.cookie } });
  assert.equal(bild.status, 200);
  assert.equal(bild.headers.get('content-type'), 'image/jpeg');
  assert.equal(bild.headers.get('cache-control'), 'private, max-age=3600');
  assert.equal(Buffer.from(await bild.arrayBuffer()).length, JPEG.length);

  // Ohne Anmeldung und für Fremde nicht
  assert.equal((await fetch(`${basis}${z}/fotos/${fotoId}/datei`)).status, 401);
  const fremd = geraet(basis);
  await fremd.post('/api/konto/registrieren', { benutzername: 'Fremd' });
  const fremdBild = await fetch(`${basis}${z}/fotos/${fotoId}/datei`, { headers: { cookie: fremd.cookie } });
  assert.equal(fremdBild.status, 403);

  // Was kein Bild ist, wird abgelehnt
  assert.equal((await hochladen(Buffer.from('<svg onload=alert(1)>'), 'image/png')).status, 415);
  // Als JSON deklarierte Bilddaten scheitern schon beim Auspacken
  assert.equal((await hochladen(JPEG, 'application/json')).status, 400);
  assert.equal((await hochladen(Buffer.alloc(0), 'image/jpeg')).status, 400);

  assert.equal((await ben.get(`${z}/fotos`)).daten.fotos.length, 1);
  assert.equal((await ben.get(`${z}/uebersicht`)).daten.anzahlFotos, 1);
  assert.equal((await marc.get(`${z}/fotos/99999/datei`)).status, 404);
});

test('Rechtstexte werden ausgeliefert und sind aus der App verlinkt', async (t) => {
  const { basis } = await starteServer(t);

  const seiten = {
    '/rechtliches/impressum.html': /Angaben gemäß § 5 DDG/,
    '/rechtliches/datenschutz.html': /Datenschutzerklärung/,
    '/rechtliches/nutzungsbedingungen.html': /Nutzungsbedingungen/,
  };
  for (const [pfad, muster] of Object.entries(seiten)) {
    const antwort = await fetch(basis + pfad);
    assert.equal(antwort.status, 200, pfad);
    const inhalt = await antwort.text();
    assert.match(inhalt, muster, pfad);
    assert.match(inhalt, /href="\/stil\.css"/, `${pfad} nutzt das Stylesheet`);
    assert.match(inhalt, /← Zurück zur App/, `${pfad} hat einen Rückweg`);
  }

  const start = await (await fetch(basis + '/')).text();
  for (const pfad of Object.keys(seiten)) {
    assert.ok(start.includes(`href="${pfad}"`), `Startseite verlinkt ${pfad}`);
  }

  // Ohne Anmeldung erreichbar – sonst wäre ein Impressum sinnlos
  const ohneKonto = await fetch(basis + '/rechtliches/impressum.html', { headers: { cookie: '' } });
  assert.equal(ohneKonto.status, 200);
});

test('Die Datenschutzerklärung beschreibt, was die App wirklich tut', async (t) => {
  const { basis } = await starteServer(t);
  const text = await (await fetch(basis + '/rechtliches/datenschutz.html')).text();

  // Stichproben auf Angaben, die zum Code passen müssen
  assert.match(text, /abi_sitzung/, 'nennt das Cookie beim Namen');
  assert.match(text, /scrypt/, 'beschreibt die Passwortspeicherung');
  assert.match(text, /180 Tage/, 'nennt die Gültigkeit der Anmeldung');
  assert.match(text, /24 Stunden/, 'nennt die Gültigkeit der Reset-Codes');
  assert.match(text, /Hetzner/, 'nennt den Hoster');
  assert.match(text, /Erst wenn die betroffene Person/, 'erklärt die Offenlegung bei Meldungen');
});

test('Export-API: Dateien kommen als Download und nur für Berechtigte', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const ben = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const benId = (await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' })).daten.benutzer.id;
  const e = `/api/stufen/${stufe.id}/abizeitung/export`;

  const frageId = (await marc.post(`/api/stufen/${stufe.id}/abizeitung/fragen`, { text: 'Spitzname?' })).daten.frage.id;
  await ben.put(`/api/stufen/${stufe.id}/abizeitung/steckbrief/${frageId}`, { antwort: 'Benny' });
  await ben.post(`/api/stufen/${stufe.id}/abizeitung/beitraege`, {
    typ: 'kommentar', ueberBenutzerId: (await marc.get('/api/ich')).daten.benutzer.id, text: 'Hilfsbereit.',
  });

  const holen = async (pfad, cookie) => {
    const antwort = await fetch(basis + pfad, { headers: cookie ? { cookie } : {} });
    return {
      status: antwort.status,
      typ: antwort.headers.get('content-type'),
      name: antwort.headers.get('content-disposition'),
      text: async () => antwort.text(),
      bytes: async () => Buffer.from(await antwort.arrayBuffer()),
    };
  };

  const csv = await holen(`${e}/steckbriefe.csv`, marc.cookie);
  assert.equal(csv.status, 200);
  assert.match(csv.typ, /text\/csv/);
  assert.match(csv.name, /attachment; filename="steckbriefe\.csv"/);
  // Die Bytes prüfen, nicht den Text: fetch entfernt beim Dekodieren die Kennung
  const rohbytes = await csv.bytes();
  assert.deepEqual([...rohbytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'Excel-taugliche Kennung am Anfang');
  assert.match(rohbytes.toString('utf8'), /"Benny"/);

  const html = await holen(`${e}/abizeitung.html`, marc.cookie);
  assert.match(html.name, /abizeitung-abi-2027\.html/, 'Dateiname enthält die Stufe');
  assert.match(await html.text(), /Hilfsbereit\./);

  const json = await holen(`${e}/alles.json`, marc.cookie);
  assert.equal(JSON.parse(await json.text()).stufe, 'Abi 2027');

  const zip = await holen(`${e}/fotos.zip`, marc.cookie);
  assert.equal(zip.status, 200);
  assert.equal(zip.typ, 'application/zip');

  // Ben ist weder Admin noch Redaktion
  assert.equal((await holen(`${e}/steckbriefe.csv`, ben.cookie)).status, 403);
  assert.equal((await holen(`${e}/fotos.zip`, ben.cookie)).status, 403);
  assert.equal((await holen(`${e}/steckbriefe.csv`)).status, 401);

  // Die Kasse darf er herunterladen
  const kasse = await holen(`/api/stufen/${stufe.id}/finanzen/export/buchungen.csv`, ben.cookie);
  assert.equal(kasse.status, 200);
  assert.match(kasse.name, /kasse\.csv/);

  // Nach der Ernennung zur Redaktion klappt auch der Rest
  await rolleGebenApi(marc, ben, stufe.id, benId, 'abizeitung', 'redaktion');
  assert.equal((await holen(`${e}/steckbriefe.csv`, ben.cookie)).status, 200);
});

test('Die Rechtstexte erwähnen den Export', async (t) => {
  const { basis } = await starteServer(t);
  const datenschutz = await (await fetch(basis + '/rechtliches/datenschutz.html')).text();
  const regeln = await (await fetch(basis + '/rechtliches/nutzungsbedingungen.html')).text();

  assert.match(datenschutz, /Herunterladen der Inhalte/);
  assert.match(datenschutz, /keine Angabe darüber, wer einen Beitrag geschrieben/);
  assert.match(regeln, /Herunterladen der Inhalte/);

  // Die Abschnitte müssen durchgehend nummeriert sein
  for (const text of [datenschutz, regeln]) {
    const nummern = [...text.matchAll(/<h2>(\d+)\./g)].map((m) => Number(m[1]));
    assert.deepEqual(nummern, nummern.map((_, i) => i + 1), 'lückenlose Nummerierung');
  }
});

test('Rollen-API: Vorschlag, Annahme und die Trennung der Bereiche', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);   // Gründer und Stufen-Admin
  const anna = geraet(basis);
  const ben = geraet(basis);

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await anna.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna' })).daten.benutzer.id;
  const benId = (await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' })).daten.benutzer.id;
  const s = stufe.id;

  // Der Gründer hält beide Leitungen vorläufig
  let r = await marc.get(`/api/stufen/${s}`);
  assert.deepEqual(r.daten.rollen, { finanzen: 'leitung', abizeitung: 'leitung' });
  assert.deepEqual(r.daten.vorlaeufig, { finanzen: true, abizeitung: true });

  // Anna wird Finanzleitung – erst nach ihrer Zustimmung
  r = await marc.post(`/api/stufen/${s}/mitglieder/${annaId}/vorschlaege/finanzen`, { rolle: 'leitung' });
  assert.equal(r.status, 201);
  const vorschlagId = r.daten.vorschlag.id;

  assert.deepEqual((await anna.get(`/api/stufen/${s}`)).daten.rollen, {}, 'vor der Annahme ändert sich nichts');
  r = await anna.get(`/api/stufen/${s}/vorschlaege/meine`);
  assert.equal(r.daten.vorschlaege.length, 1);
  assert.equal(r.daten.vorschlaege[0].gibtAb, null, 'Anna hat noch keine Leitung abzugeben');
  assert.equal((await ben.get(`/api/stufen/${s}/vorschlaege/meine`)).daten.vorschlaege.length, 0);

  assert.equal((await ben.post(`/api/stufen/${s}/vorschlaege/${vorschlagId}/antwort`, { antwort: 'annehmen' })).status, 404,
    'fremde Vorschläge lassen sich nicht annehmen');

  r = await anna.post(`/api/stufen/${s}/vorschlaege/${vorschlagId}/antwort`, { antwort: 'annehmen' });
  assert.equal(r.daten.angenommen, true);
  assert.equal(r.daten.vorlaeufigeBeendet, 'Marc');

  // Marcs vorläufige Finanzleitung ist weg, die Abizeitung bleibt
  r = await marc.get(`/api/stufen/${s}`);
  assert.deepEqual(r.daten.rollen, { abizeitung: 'leitung' });
  assert.equal(r.daten.istAdmin, true);

  // Jetzt vergibt Anna die Finanzrollen, Marc nicht mehr
  assert.equal((await marc.post(`/api/stufen/${s}/mitglieder/${benId}/vorschlaege/finanzen`, { rolle: 'bearbeiter' })).status, 403);
  assert.equal((await anna.post(`/api/stufen/${s}/mitglieder/${benId}/vorschlaege/finanzen`, { rolle: 'bearbeiter' })).status, 201);
  // …und sie hat in der Abizeitung nichts zu sagen
  assert.equal((await anna.post(`/api/stufen/${s}/mitglieder/${benId}/vorschlaege/abizeitung`, { rolle: 'redaktion' })).status, 403);

  // Marc kann als Admin nicht mehr buchen
  assert.equal((await marc.post(`/api/stufen/${s}/finanzen/buchungen`, { art: 'einnahme', topf: 'bar', betrag: '10' })).status, 403);
  assert.equal((await anna.post(`/api/stufen/${s}/finanzen/buchungen`, { art: 'einnahme', topf: 'bar', betrag: '10', datum: '2026-09-01' })).status, 201);

  // Leitungen sind für alle einsehbar
  r = await ben.get(`/api/stufen/${s}/leitungen/finanzen`);
  assert.deepEqual(r.daten.leitungen.map((l) => l.benutzername), ['Anna']);
  assert.equal(r.daten.leitungen[0].vorlaeufig, false);
});

test('Rollen-API: Notausgang und Reset-Sperre für Leitungen', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const anna = geraet(basis);
  const ben = geraet(basis);

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await anna.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna', passwort: 'anna12345' })).daten.benutzer.id;
  const benId = (await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben', passwort: 'benben123' })).daten.benutzer.id;
  const s = stufe.id;
  await rolleGebenApi(marc, anna, s, annaId, 'finanzen', 'leitung');

  // Solange es eine Leitung gibt, darf der Admin keine bestimmen
  assert.equal((await marc.post(`/api/stufen/${s}/mitglieder/${benId}/notleitung/finanzen`)).status, 409);
  // Und keinen Reset-Code für sie erzeugen
  let r = await marc.post(`/api/stufen/${s}/mitglieder/${annaId}/reset-code`);
  assert.equal(r.status, 409);
  assert.equal(r.daten.fehler.code, 'RESET_FUER_LEITUNG');
  assert.equal((await marc.post(`/api/stufen/${s}/mitglieder/${benId}/reset-code`)).status, 201, 'für Mitglieder schon');

  // Anna sperren macht die Kasse führungslos – dann greift der Notausgang
  await marc.post(`/api/stufen/${s}/mitglieder/${annaId}/sperren`);
  assert.deepEqual((await marc.get(`/api/stufen/${s}/leitungen/finanzen`)).daten.leitungen, []);
  assert.equal((await marc.post(`/api/stufen/${s}/mitglieder/${benId}/notleitung/finanzen`)).status, 200);
  assert.deepEqual((await ben.get(`/api/stufen/${s}`)).daten.rollen, { finanzen: 'leitung' });
});

test('Die Rechtstexte beschreiben die getrennten Rollen', async (t) => {
  const { basis } = await starteServer(t);
  const datenschutz = await (await fetch(basis + '/rechtliches/datenschutz.html')).text();
  const regeln = await (await fetch(basis + '/rechtliches/nutzungsbedingungen.html')).text();

  for (const begriff of ['Stufen-Admin', 'Finanzleitung', 'Redaktionsleitung']) {
    assert.ok(datenschutz.includes(begriff), `Datenschutz nennt ${begriff}`);
    assert.ok(regeln.includes(begriff), `Nutzungsbedingungen nennen ${begriff}`);
  }
  assert.match(datenschutz, /sieht die <em>Redaktionsleitung<\/em>, wer ihn verfasst hat/);
  assert.match(datenschutz, /Stufen-Admins sehen weder die Meldungen/);
  assert.match(regeln, /gilt erst,\s*wenn die betroffene Person zustimmt/);
});

test('Lösch-API: Konto und Stufe', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const anna = geraet(basis);
  const ben = geraet(basis);

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await anna.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna', passwort: 'anna12345' })).daten.benutzer.id;
  await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' });
  const s = stufe.id;

  // Falsche Bestätigung ändert nichts
  assert.equal((await anna.post('/api/konto/loeschen', { passwort: 'falsch123' })).status, 403);
  assert.ok((await anna.get('/api/ich')).daten.benutzer, 'noch angemeldet');

  // Der einzige Admin kommt nicht weg
  let r = await marc.post('/api/konto/loeschen', { passwort: 'geheim123' });
  assert.equal(r.status, 409);
  assert.equal(r.daten.fehler.code, 'LETZTER_ADMIN_STUFE');

  // Anna löscht ihr Konto und ist danach abgemeldet
  r = await anna.post('/api/konto/loeschen', { passwort: 'anna12345' });
  assert.equal(r.status, 200);
  assert.equal((await anna.get('/api/ich')).daten.benutzer, null, 'Cookie ist weg');
  assert.equal((await anna.post('/api/anmelden', { benutzername: 'Anna', passwort: 'anna12345' })).status, 401);
  assert.deepEqual((await marc.get(`/api/stufen/${s}/mitglieder-namen`)).daten.mitglieder.map((m) => m.benutzername),
    ['Ben', 'Marc']);
  assert.equal(annaId > 0, true);

  // Stufe löschen: nur mit genauem Namen und nur als Admin
  assert.equal((await ben.delete(`/api/stufen/${s}`, { name: 'Abi 2027' })).status, 403);
  assert.equal((await marc.delete(`/api/stufen/${s}`, { name: 'Abi 2026' })).status, 400);

  r = await marc.delete(`/api/stufen/${s}`, { name: 'Abi 2027' });
  assert.equal(r.status, 200);
  assert.deepEqual((await marc.get('/api/ich')).daten.stufen, [], 'die Stufe ist weg');
  assert.ok((await marc.get('/api/ich')).daten.benutzer, 'das Konto bleibt');
});

test('Porträt-API: hochladen, ansehen, ersetzen, löschen', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { erstelleKern } = await import('../server/kern/index.js');
  const { erstelleApp } = await import('../server/app.js');

  const bildOrdner = mkdtempSync(join(tmpdir(), 'abi-portraet-'));
  const kern = erstelleKern({ fotoOrdner: bildOrdner });
  const app = erstelleApp({ kern, cookieSicher: false, origin: ORIGIN });
  const server = await new Promise((fertig) => {
    const s = app.listen(0, '127.0.0.1', () => fertig(s));
  });
  t.after(() => {
    server.close();
    rmSync(bildOrdner, { recursive: true, force: true });
  });
  const basis = `http://127.0.0.1:${server.address().port}`;

  const marc = geraet(basis);
  const ben = geraet(basis);
  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const benId = (await ben.post('/api/beitreten', { code: beitrittscode, benutzername: 'Ben' })).daten.benutzer.id;
  const z = `/api/stufen/${stufe.id}/abizeitung`;
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 5)]);

  const senden = async (koerper, typ) => {
    const antwort = await fetch(`${basis}${z}/portraet`, {
      method: 'POST', headers: { 'content-type': typ, cookie: ben.cookie, origin: ORIGIN }, body: koerper,
    });
    return { status: antwort.status, daten: await antwort.json().catch(() => null) };
  };

  let r = await senden(JPEG, 'image/jpeg');
  assert.equal(r.status, 201);
  const portraetId = r.daten.portraet.id;

  // Alle in der Stufe sehen es beim Steckbrief
  assert.equal((await marc.get(`${z}/steckbriefe/${benId}`)).daten.portraetId, portraetId);
  const bild = await fetch(`${basis}${z}/fotos/${portraetId}/datei`, { headers: { cookie: marc.cookie } });
  assert.equal(bild.status, 200);
  assert.equal(bild.headers.get('content-type'), 'image/jpeg');

  // Es zählt nicht als Foto der Zeitung
  assert.equal((await marc.get(`${z}/fotos`)).daten.fotos.length, 0);
  assert.equal((await ben.get(`${z}/beitraege/ueber-mich`)).daten.beitraege.length, 0);

  assert.equal((await senden(Buffer.from('<svg/>'), 'image/png')).status, 415);
  assert.equal((await ben.delete(`${z}/portraet`)).status, 200);
  assert.equal((await marc.get(`${z}/steckbriefe/${benId}`)).daten.portraetId, null);
  assert.equal((await ben.delete(`${z}/portraet`)).status, 404);
});

test('Die Rechtstexte beschreiben Löschen und Porträt', async (t) => {
  const { basis } = await starteServer(t);
  const datenschutz = await (await fetch(basis + '/rechtliches/datenschutz.html')).text();
  const regeln = await (await fetch(basis + '/rechtliches/nutzungsbedingungen.html')).text();

  assert.match(datenschutz, /dein Konto endgültig löschen/);
  assert.match(datenschutz, /auch von der Festplatte entfernt/);
  assert.match(datenschutz, /Porträtfoto für den eigenen Steckbrief/);
  assert.match(regeln, /Porträt hinterlegen/);
  assert.match(regeln, /dein Konto unter „Konto“ selbst endgültig\s*löschen/);
});

test('Lösch-API: Stufe nur als einziger Admin, Admins nicht entfernbar', async (t) => {
  const { basis } = await starteServer(t);
  const marc = geraet(basis);
  const anna = geraet(basis);

  await marc.post('/api/konto/registrieren', { benutzername: 'Marc', passwort: 'geheim123' });
  const { stufe, beitrittscode } = (await marc.post('/api/stufen', { name: 'Abi 2027' })).daten;
  const annaId = (await anna.post('/api/beitreten', { code: beitrittscode, benutzername: 'Anna', passwort: 'anna12345' })).daten.benutzer.id;
  const s = stufe.id;

  const v = await marc.post(`/api/stufen/${s}/mitglieder/${annaId}/admin-vorschlag`);
  await anna.post(`/api/stufen/${s}/vorschlaege/${v.daten.vorschlag.id}/antwort`, { antwort: 'annehmen' });

  let r = await marc.delete(`/api/stufen/${s}`, { name: 'Abi 2027' });
  assert.equal(r.status, 409);
  assert.equal(r.daten.fehler.code, 'WEITERE_ADMINS');

  // Der Umweg über das Hinauswerfen ist versperrt
  assert.equal((await marc.delete(`/api/stufen/${s}/mitglieder/${annaId}`)).status, 403);
  assert.equal((await marc.post(`/api/stufen/${s}/mitglieder/${annaId}/sperren`)).status, 403);

  // Erst wenn Anna selbst zurücktritt
  assert.equal((await anna.post(`/api/stufen/${s}/admin-zurueckgeben`)).status, 200);
  assert.equal((await marc.delete(`/api/stufen/${s}`, { name: 'Abi 2027' })).status, 200);
});
