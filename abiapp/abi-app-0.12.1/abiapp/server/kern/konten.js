import { KernFehler } from './fehler.js';
import { transaktion } from './db.js';
import { passwortHashen, passwortVergleichen, istVeraltet, dummyHash, tokenErzeugen, sha256 } from './sicherheit.js';
import { benutzernamePruefen, passwortFormatPruefen, optionalesPasswort, idPruefen } from './validierung.js';

export const SITZUNG_INAKTIV_TAGE = 180;
const TAG_MS = 86_400_000;
const ANFASSEN_MS = 3_600_000; // "zuletzt_am" höchstens stündlich schreiben

export function erstelleKonten({ db, jetzt, fotos = null }) {
  const iso = () => jetzt().toISOString();

  const q = {
    benutzerNachId: db.prepare('SELECT * FROM benutzer WHERE id = ?'),
    benutzerNachSchluessel: db.prepare('SELECT * FROM benutzer WHERE schluessel = ?'),
    benutzerEinfuegen: db.prepare(
      'INSERT INTO benutzer (benutzername, schluessel, passwort_hash, erstellt_am) VALUES (?, ?, ?, ?)'),
    passwortSetzen: db.prepare('UPDATE benutzer SET passwort_hash = ? WHERE id = ?'),
    sitzungEinfuegen: db.prepare(
      'INSERT INTO sitzungen (benutzer_id, token_hash, erstellt_am, zuletzt_am) VALUES (?, ?, ?, ?)'),
    sitzungMitBenutzer: db.prepare(`
      SELECT s.id AS sitzung_id, s.zuletzt_am, b.id AS benutzer_id, b.benutzername, b.passwort_hash
      FROM sitzungen s JOIN benutzer b ON b.id = s.benutzer_id
      WHERE s.token_hash = ?`),
    sitzungAnfassen: db.prepare('UPDATE sitzungen SET zuletzt_am = ? WHERE id = ?'),
    sitzungLoeschenId: db.prepare('DELETE FROM sitzungen WHERE id = ?'),
    sitzungLoeschenHash: db.prepare('DELETE FROM sitzungen WHERE token_hash = ?'),
    sitzungenLoeschenAlle: db.prepare('DELETE FROM sitzungen WHERE benutzer_id = ?'),
    sitzungenLoeschenAusser: db.prepare('DELETE FROM sitzungen WHERE benutzer_id = ? AND token_hash <> ?'),
    sitzungenAbgelaufenLoeschen: db.prepare('DELETE FROM sitzungen WHERE zuletzt_am < ?'),
    benutzerLoeschen: db.prepare('DELETE FROM benutzer WHERE id = ?'),
    // Stufen, in denen diese Person der einzige Admin ist
    alleinAdmin: db.prepare(`
      SELECT s.id, s.name FROM mitgliedschaften m JOIN stufen s ON s.id = m.stufe_id
      WHERE m.benutzer_id = ? AND m.ist_admin = 1 AND m.gesperrt = 0
        AND (SELECT COUNT(*) FROM mitgliedschaften a
             WHERE a.stufe_id = m.stufe_id AND a.ist_admin = 1 AND a.gesperrt = 0) = 1`),
  };

  const oeffentlich = (zeile) => ({
    id: zeile.id,
    benutzername: zeile.benutzername,
    hatPasswort: zeile.passwort_hash !== null,
  });

  // ---------- intern & synchron (für Transaktionen, auch aus stufen.js) ----------

  function benutzerAnlegen(name, schluessel, hash) {
    if (q.benutzerNachSchluessel.get(schluessel)) {
      throw new KernFehler('BENUTZERNAME_VERGEBEN', 409, 'Dieser Benutzername ist schon vergeben.');
    }
    return Number(q.benutzerEinfuegen.run(name, schluessel, hash, iso()).lastInsertRowid);
  }

  function sitzungErstellen(benutzerId) {
    const token = tokenErzeugen();
    const zeit = iso();
    q.sitzungEinfuegen.run(benutzerId, sha256(token), zeit, zeit);
    return token;
  }

  const intern = {
    benutzerAnlegen,
    sitzungErstellen,
    benutzerZeile: (id) => q.benutzerNachId.get(id),
    benutzerNachSchluessel: (schluessel) => q.benutzerNachSchluessel.get(schluessel),
    benutzerOeffentlich: (id) => oeffentlich(q.benutzerNachId.get(id)),
    passwortHashSetzen: (id, hash) => q.passwortSetzen.run(hash, id),
    alleSitzungenLoeschen: (id) => q.sitzungenLoeschenAlle.run(id),
  };

  // ---------- öffentliche Funktionen ----------

  async function registrieren({ benutzername, passwort } = {}) {
    const { name, schluessel } = benutzernamePruefen(benutzername);
    const pw = optionalesPasswort(passwort);
    if (q.benutzerNachSchluessel.get(schluessel)) {
      throw new KernFehler('BENUTZERNAME_VERGEBEN', 409, 'Dieser Benutzername ist schon vergeben.');
    }
    const hash = pw ? await passwortHashen(pw) : null;
    return transaktion(db, () => {
      const id = benutzerAnlegen(name, schluessel, hash);
      return { benutzer: intern.benutzerOeffentlich(id), token: sitzungErstellen(id) };
    });
  }

  async function anmelden({ benutzername, passwort } = {}) {
    const fehlgeschlagen = () =>
      new KernFehler('ANMELDUNG_FEHLGESCHLAGEN', 401, 'Benutzername oder Passwort ist falsch.');

    if (typeof passwort !== 'string' || passwort.length === 0 || passwort.length > 200) throw fehlgeschlagen();

    let zeile;
    try {
      zeile = q.benutzerNachSchluessel.get(benutzernamePruefen(benutzername).schluessel);
    } catch {
      zeile = undefined;
    }
    // Immer einmal hashen, damit man an der Antwortzeit nicht erkennt, ob es den Namen gibt
    const ok = await passwortVergleichen(passwort, zeile?.passwort_hash ?? await dummyHash());
    if (!zeile || zeile.passwort_hash === null || !ok) throw fehlgeschlagen();

    // Stammt der Hash aus einer Zeit mit schwächeren Einstellungen, wird er jetzt
    // erneuert – das Passwort liegt hier ja gerade vor und ist geprüft.
    if (istVeraltet(zeile.passwort_hash)) {
      const neuerHash = await passwortHashen(passwort);
      q.passwortSetzen.run(neuerHash, zeile.id);
    }

    return { benutzer: oeffentlich(zeile), token: sitzungErstellen(zeile.id) };
  }

  // Liefert den Benutzer zum Gerätetoken oder null
  function sitzungPruefen(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const zeile = q.sitzungMitBenutzer.get(sha256(token));
    if (!zeile) return null;

    const jetztMs = jetzt().getTime();
    const inaktivMs = jetztMs - Date.parse(zeile.zuletzt_am);
    if (inaktivMs > SITZUNG_INAKTIV_TAGE * TAG_MS) {
      q.sitzungLoeschenId.run(zeile.sitzung_id);
      return null;
    }
    if (inaktivMs > ANFASSEN_MS) q.sitzungAnfassen.run(iso(), zeile.sitzung_id);

    return { id: zeile.benutzer_id, benutzername: zeile.benutzername, hatPasswort: zeile.passwort_hash !== null };
  }

  function abmelden(token) {
    if (typeof token === 'string') q.sitzungLoeschenHash.run(sha256(token));
  }

  function andereGeraeteAbmelden(benutzerId, aktuellerToken) {
    idPruefen(benutzerId, 'Benutzer-ID');
    q.sitzungenLoeschenAusser.run(benutzerId, sha256(String(aktuellerToken ?? '')));
  }

  // Erstes Passwort setzen oder bestehendes ändern (dann altes Passwort nötig)
  async function passwortSetzen(benutzerId, { altesPasswort, neuesPasswort, aktuellerToken } = {}) {
    idPruefen(benutzerId, 'Benutzer-ID');
    const zeile = q.benutzerNachId.get(benutzerId);
    if (!zeile) throw new KernFehler('KONTO_NICHT_GEFUNDEN', 404, 'Konto nicht gefunden.');
    passwortFormatPruefen(neuesPasswort);

    const hatteSchonPasswort = zeile.passwort_hash !== null;
    if (hatteSchonPasswort) {
      const ok = typeof altesPasswort === 'string' && altesPasswort.length <= 200
        && await passwortVergleichen(altesPasswort, zeile.passwort_hash);
      if (!ok) throw new KernFehler('ALTES_PASSWORT_FALSCH', 403, 'Das bisherige Passwort stimmt nicht.');
    }

    const hash = await passwortHashen(neuesPasswort);
    transaktion(db, () => {
      q.passwortSetzen.run(hash, benutzerId);
      // Bei einer Änderung alle anderen Geräte abmelden
      if (hatteSchonPasswort) q.sitzungenLoeschenAusser.run(benutzerId, sha256(String(aktuellerToken ?? '')));
    });
    return intern.benutzerOeffentlich(benutzerId);
  }

  // Für einen täglichen Aufräum-Lauf im Server
  function abgelaufeneSitzungenLoeschen() {
    const grenze = new Date(jetzt().getTime() - SITZUNG_INAKTIV_TAGE * TAG_MS).toISOString();
    return q.sitzungenAbgelaufenLoeschen.run(grenze).changes;
  }

  /**
   * Löscht das Konto endgültig. Damit verschwinden Anmeldungen, Mitgliedschaften,
   * Steckbrief-Antworten, Stimmen und alles, was über diese Person geschrieben wurde.
   * Eigene Beiträge über andere bleiben – sie gehören inhaltlich zur Zeitung und
   * nennen ohnehin keinen Verfasser.
   */
  async function kontoLoeschen(benutzerId, { passwort, benutzername } = {}) {
    idPruefen(benutzerId, 'Benutzer-ID');
    const zeile = q.benutzerNachId.get(benutzerId);
    if (!zeile) throw new KernFehler('KONTO_NICHT_GEFUNDEN', 404, 'Konto nicht gefunden.');

    // Bestätigung: mit Passwort dieses, sonst der eigene Name
    if (zeile.passwort_hash !== null) {
      const ok = typeof passwort === 'string' && passwort.length <= 200
        && await passwortVergleichen(passwort, zeile.passwort_hash);
      if (!ok) throw new KernFehler('PASSWORT_FALSCH', 403, 'Das Passwort stimmt nicht.');
    } else if (String(benutzername ?? '').trim().toLocaleLowerCase('de-DE') !== zeile.schluessel) {
      throw new KernFehler('BESTAETIGUNG_FEHLT', 400,
        'Tipp zur Bestätigung deinen Benutzernamen ein.');
    }

    // Ohne Admin wäre eine Stufe nicht mehr zu verwalten
    const verwaist = q.alleinAdmin.all(benutzerId);
    if (verwaist.length > 0) {
      throw new KernFehler('LETZTER_ADMIN_STUFE', 409,
        `Du bist der einzige Stufen-Admin von „${verwaist[0].name}“. Mach zuerst jemand anderen zum Admin oder lösche die Stufe.`);
    }

    return transaktion(db, () => {
      const bilder = fotos ? fotos.fuerBenutzer(benutzerId) : 0;
      q.benutzerLoeschen.run(benutzerId);
      return { geloescht: true, bilder };
    });
  }

  return { registrieren, anmelden, abgelaufeneSitzungenLoeschen, kontoLoeschen, sitzungPruefen, abmelden, andereGeraeteAbmelden, passwortSetzen, intern };
}
