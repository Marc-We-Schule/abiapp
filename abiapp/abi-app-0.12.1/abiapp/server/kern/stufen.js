import { KernFehler, keinZugriff, nurAdmin } from './fehler.js';
import { transaktion } from './db.js';
import { passwortHashen, codeErzeugen, codeNormalisieren, codeFormatieren, sha256 } from './sicherheit.js';
import {
  benutzernamePruefen, optionalesPasswort, passwortFormatPruefen, stufennamePruefen, idPruefen,
} from './validierung.js';

// Welche Rollen es pro Modul gibt. Keine Rolle = Zuschauer.
// protokollFuerAlle: dürfen alle Mitglieder das Protokoll des Moduls lesen?
// Bei der Abizeitung nicht – sonst wäre erkennbar, wer worüber geschrieben hat.
export const MODULE = Object.freeze({
  finanzen: Object.freeze({
    rollen: Object.freeze(['leitung', 'bearbeiter']),
    mitarbeit: 'bearbeiter',
    protokollFuerAlle: true,
  }),
  abizeitung: Object.freeze({
    rollen: Object.freeze(['leitung', 'redaktion']),
    mitarbeit: 'redaktion',
    protokollFuerAlle: false,
  }),
});

// Rangfolge je Bereich. Nach oben ist eine Beförderung und braucht Zustimmung,
// nach unten wirkt sofort.
export const RANG = Object.freeze({ leitung: 2, bearbeiter: 1, redaktion: 1 });
const rang = (rolle) => (rolle === null || rolle === undefined ? 0 : RANG[rolle] ?? 0);

export const VORSCHLAG_TAGE = 14;

export const BEITRITTSCODE_LAENGE = 8;
export const RESET_CODE_LAENGE = 12;
export const RESET_GUELTIG_STUNDEN = 24;

export function erstelleStufen({ db, jetzt, konten, fotos = null }) {
  const iso = () => jetzt().toISOString();

  const q = {
    stufeNachId: db.prepare('SELECT * FROM stufen WHERE id = ?'),
    stufeNachCode: db.prepare('SELECT * FROM stufen WHERE beitrittscode = ?'),
    stufeEinfuegen: db.prepare(
      'INSERT INTO stufen (name, beitrittscode, erstellt_von, erstellt_am) VALUES (?, ?, ?, ?)'),
    codeSetzen: db.prepare('UPDATE stufen SET beitrittscode = ? WHERE id = ?'),
    stufeLoeschen: db.prepare('DELETE FROM stufen WHERE id = ?'),

    mitgliedschaft: db.prepare('SELECT * FROM mitgliedschaften WHERE stufe_id = ? AND benutzer_id = ?'),
    mitgliedEinfuegen: db.prepare(
      'INSERT INTO mitgliedschaften (stufe_id, benutzer_id, ist_admin, beigetreten_am) VALUES (?, ?, ?, ?)'),
    mitgliedLoeschen: db.prepare('DELETE FROM mitgliedschaften WHERE id = ?'),
    mitgliedSperren: db.prepare('UPDATE mitgliedschaften SET gesperrt = 1, ist_admin = 0 WHERE id = ?'),
    adminSetzen: db.prepare('UPDATE mitgliedschaften SET ist_admin = ? WHERE id = ?'),
    adminAnzahl: db.prepare(
      'SELECT COUNT(*) AS anzahl FROM mitgliedschaften WHERE stufe_id = ? AND ist_admin = 1 AND gesperrt = 0'),
    andereAdmins: db.prepare(`
      SELECT b.benutzername FROM mitgliedschaften m JOIN benutzer b ON b.id = m.benutzer_id
      WHERE m.stufe_id = ? AND m.ist_admin = 1 AND m.gesperrt = 0 AND m.benutzer_id <> ?
      ORDER BY b.schluessel`),
    andereMitgliedschaften: db.prepare(
      'SELECT COUNT(*) AS anzahl FROM mitgliedschaften WHERE benutzer_id = ? AND stufe_id <> ?'),
    meineStufen: db.prepare(`
      SELECT s.id, s.name, m.ist_admin FROM mitgliedschaften m JOIN stufen s ON s.id = m.stufe_id
      WHERE m.benutzer_id = ? AND m.gesperrt = 0 ORDER BY s.name`),
    mitgliederNamen: db.prepare(`
      SELECT b.id, b.benutzername FROM mitgliedschaften m JOIN benutzer b ON b.id = m.benutzer_id
      WHERE m.stufe_id = ? AND m.gesperrt = 0 ORDER BY b.schluessel`),
    mitgliederListe: db.prepare(`
      SELECT m.id AS mitgliedschaft_id, b.id AS benutzer_id, b.benutzername,
             b.passwort_hash IS NOT NULL AS hat_passwort, m.ist_admin, m.gesperrt, m.beigetreten_am
      FROM mitgliedschaften m JOIN benutzer b ON b.id = m.benutzer_id
      WHERE m.stufe_id = ? ORDER BY m.gesperrt, b.schluessel`),

    rolle: db.prepare('SELECT rolle FROM rollen WHERE mitgliedschaft_id = ? AND modul = ?'),
    rollenVon: db.prepare('SELECT modul, rolle, vorlaeufig FROM rollen WHERE mitgliedschaft_id = ?'),
    rollenDerStufe: db.prepare(`
      SELECT r.mitgliedschaft_id, r.modul, r.rolle, r.vorlaeufig FROM rollen r
      JOIN mitgliedschaften m ON m.id = r.mitgliedschaft_id WHERE m.stufe_id = ?`),
    rolleSetzen: db.prepare(`
      INSERT INTO rollen (mitgliedschaft_id, modul, rolle, vorlaeufig) VALUES (?, ?, ?, ?)
      ON CONFLICT (mitgliedschaft_id, modul) DO UPDATE SET
        rolle = excluded.rolle, vorlaeufig = excluded.vorlaeufig`),
    leitungen: db.prepare(`
      SELECT m.benutzer_id, b.benutzername, r.vorlaeufig FROM rollen r
      JOIN mitgliedschaften m ON m.id = r.mitgliedschaft_id
      JOIN benutzer b ON b.id = m.benutzer_id
      WHERE m.stufe_id = ? AND r.modul = ? AND r.rolle = 'leitung' AND m.gesperrt = 0
      ORDER BY b.schluessel`),
    // Alle Leitungsrollen einer Person in dieser Stufe, inklusive Admin
    leitungVon: db.prepare(`
      SELECT r.modul, r.vorlaeufig FROM rollen r
      WHERE r.mitgliedschaft_id = ? AND r.rolle = 'leitung'`),
    rolleLoeschen: db.prepare('DELETE FROM rollen WHERE mitgliedschaft_id = ? AND modul = ?'),
    rollenLoeschen: db.prepare('DELETE FROM rollen WHERE mitgliedschaft_id = ?'),

    resetEinfuegen: db.prepare(`
      INSERT INTO reset_codes (stufe_id, benutzer_id, code_hash, erstellt_von, gueltig_bis)
      VALUES (?, ?, ?, ?, ?)`),
    resetOffenLoeschen: db.prepare('DELETE FROM reset_codes WHERE benutzer_id = ? AND eingeloest_am IS NULL'),
    resetOffen: db.prepare(`
      SELECT * FROM reset_codes
      WHERE code_hash = ? AND benutzer_id = ? AND eingeloest_am IS NULL AND gueltig_bis > ?`),
    resetAbgelaufenLoeschen: db.prepare(
      'DELETE FROM reset_codes WHERE eingeloest_am IS NOT NULL OR gueltig_bis <= ?'),
    resetEinloesen: db.prepare(`
      UPDATE reset_codes SET eingeloest_am = ?
      WHERE id = ? AND eingeloest_am IS NULL AND gueltig_bis > ?`),

    vorschlagEinfuegen: db.prepare(`
      INSERT INTO rollen_vorschlaege
        (stufe_id, modul, benutzer_id, rolle, vorgeschlagen_von, erstellt_am, gueltig_bis)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
    vorschlagOffenFuer: db.prepare(`
      SELECT * FROM rollen_vorschlaege
      WHERE stufe_id = ? AND modul = ? AND benutzer_id = ? AND status = 'offen'`),
    vorschlag: db.prepare('SELECT * FROM rollen_vorschlaege WHERE id = ? AND stufe_id = ?'),
    vorschlaegeFuer: db.prepare(`
      SELECT v.*, b.benutzername AS vorschlagender FROM rollen_vorschlaege v
      LEFT JOIN benutzer b ON b.id = v.vorgeschlagen_von
      WHERE v.stufe_id = ? AND v.benutzer_id = ? AND v.status = 'offen' AND v.gueltig_bis > ?
      ORDER BY v.id`),
    vorschlaegeOffen: db.prepare(`
      SELECT v.*, z.benutzername AS ziel, b.benutzername AS vorschlagender FROM rollen_vorschlaege v
      JOIN benutzer z ON z.id = v.benutzer_id
      LEFT JOIN benutzer b ON b.id = v.vorgeschlagen_von
      WHERE v.stufe_id = ? AND v.modul = ? AND v.status = 'offen' AND v.gueltig_bis > ?
      ORDER BY v.id`),
    vorschlagStatus: db.prepare(
      'UPDATE rollen_vorschlaege SET status = ?, entschieden_am = ? WHERE id = ?'),
    vorschlaegeSchliessen: db.prepare(`
      UPDATE rollen_vorschlaege SET status = ?, entschieden_am = ?
      WHERE stufe_id = ? AND status = 'offen' AND (benutzer_id = ? OR vorgeschlagen_von = ?)`),
    vorschlaegeVerfallen: db.prepare(`
      UPDATE rollen_vorschlaege SET status = 'verfallen', entschieden_am = ?
      WHERE status = 'offen' AND gueltig_bis <= ?`),

    protokollEinfuegen: db.prepare(`
      INSERT INTO protokoll (stufe_id, modul, aktion, akteur_id, ziel_benutzer_id, details, zeit)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
    protokollLesen: db.prepare(`
      SELECT p.id, p.modul, p.aktion, p.details, p.zeit, a.benutzername AS akteur, z.benutzername AS ziel
      FROM protokoll p
      LEFT JOIN benutzer a ON a.id = p.akteur_id
      LEFT JOIN benutzer z ON z.id = p.ziel_benutzer_id
      WHERE p.stufe_id = ? AND p.modul = ? AND (? IS NULL OR p.id < ?)
      ORDER BY p.id DESC LIMIT ?`),
  };

  // ---------- Hilfsfunktionen ----------

  function protokollieren(stufeId, modul, aktion, akteurId, zielId = null, details = null) {
    q.protokollEinfuegen.run(
      stufeId, modul, aktion, akteurId ?? null, zielId ?? null,
      details === null ? null : JSON.stringify(details), iso());
  }

  // Prüft, ob jemand (nicht gesperrtes) Mitglied ist. Grundlage für JEDE Anfrage an eine Stufe.
  function zugriff(benutzerId, stufeId) {
    idPruefen(benutzerId, 'Benutzer-ID');
    idPruefen(stufeId, 'Stufen-ID');
    const m = q.mitgliedschaft.get(stufeId, benutzerId);
    if (!m || m.gesperrt) throw keinZugriff();
    const rollen = {};
    const vorlaeufig = {};
    for (const r of q.rollenVon.all(m.id)) {
      rollen[r.modul] = r.rolle;
      if (r.vorlaeufig === 1) vorlaeufig[r.modul] = true;
    }
    return { stufeId, benutzerId, mitgliedschaftId: m.id, istAdmin: m.ist_admin === 1, rollen, vorlaeufig };
  }

  function adminPruefen(benutzerId, stufeId) {
    const z = zugriff(benutzerId, stufeId);
    if (!z.istAdmin) throw nurAdmin();
    return z;
  }

  function zielMitglied(stufeId, zielId) {
    idPruefen(zielId, 'Mitglieds-ID');
    const m = q.mitgliedschaft.get(stufeId, zielId);
    if (!m) throw new KernFehler('MITGLIED_NICHT_GEFUNDEN', 404, 'Diese Person ist kein Mitglied der Stufe.');
    return m;
  }

  function nichtLetzterAdmin(stufeId) {
    if (q.adminAnzahl.get(stufeId).anzahl <= 1) {
      throw new KernFehler('LETZTER_ADMIN', 409, 'Die Stufe braucht mindestens einen Admin. Ernenne vorher einen weiteren.');
    }
  }

  function freienCode(laenge) {
    for (let i = 0; i < 20; i++) {
      const code = codeErzeugen(laenge);
      if (!q.stufeNachCode.get(code)) return code;
    }
    throw new KernFehler('CODE_ERZEUGUNG', 500, 'Es konnte kein freier Code erzeugt werden.');
  }

  function stufeNachCode(eingabe) {
    const code = codeNormalisieren(eingabe);
    const stufe = code.length === BEITRITTSCODE_LAENGE ? q.stufeNachCode.get(code) : undefined;
    if (!stufe) throw new KernFehler('CODE_UNGUELTIG', 404, 'Dieser Beitrittscode ist ungültig.');
    return stufe;
  }

  function beitretenIntern(benutzerId, stufe) {
    const m = q.mitgliedschaft.get(stufe.id, benutzerId);
    if (m?.gesperrt) throw new KernFehler('GESPERRT', 403, 'Du wurdest aus dieser Stufe gesperrt.');
    if (m) return { stufe: { id: stufe.id, name: stufe.name }, neu: false };
    q.mitgliedEinfuegen.run(stufe.id, benutzerId, 0, iso());
    protokollieren(stufe.id, 'stufe', 'beigetreten', benutzerId);
    return { stufe: { id: stufe.id, name: stufe.name }, neu: true };
  }

  // ---------- Stufe anlegen & beitreten ----------

  function stufeAnlegen(akteurId, { name } = {}) {
    idPruefen(akteurId, 'Benutzer-ID');
    const stufenname = stufennamePruefen(name);
    const akteur = konten.intern.benutzerZeile(akteurId);
    if (!akteur) throw new KernFehler('KONTO_NICHT_GEFUNDEN', 404, 'Konto nicht gefunden.');
    if (akteur.passwort_hash === null) {
      throw new KernFehler('PASSWORT_ERFORDERLICH', 403, 'Um eine Stufe anzulegen, brauchst du ein Passwort.');
    }
    return transaktion(db, () => {
      const code = freienCode(BEITRITTSCODE_LAENGE);
      const stufeId = Number(q.stufeEinfuegen.run(stufenname, code, akteurId, iso()).lastInsertRowid);
      const mitgliedschaftId = Number(q.mitgliedEinfuegen.run(stufeId, akteurId, 1, iso()).lastInsertRowid);
      // Vorläufige Leitung in beiden Bereichen, damit der Gründer sofort arbeiten kann.
      // Sie endet automatisch, sobald dort jemand die echte Leitung annimmt.
      for (const modul of Object.keys(MODULE)) q.rolleSetzen.run(mitgliedschaftId, modul, 'leitung', 1);
      protokollieren(stufeId, 'stufe', 'stufe_angelegt', akteurId, null, { name: stufenname });
      return { stufe: { id: stufeId, name: stufenname }, beitrittscode: codeFormatieren(code) };
    });
  }

  // Für angemeldete Personen
  function beitreten(akteurId, code) {
    idPruefen(akteurId, 'Benutzer-ID');
    const stufe = stufeNachCode(code);
    return transaktion(db, () => beitretenIntern(akteurId, stufe));
  }

  // Für neue Geräte ohne Konto: Konto + Mitgliedschaft + Sitzung in einem Schritt
  async function beitretenMitNeuemKonto({ code, benutzername, passwort } = {}) {
    stufeNachCode(code); // Früh prüfen, damit bei falschem Code kein Konto entsteht
    const { name, schluessel } = benutzernamePruefen(benutzername);
    const pw = optionalesPasswort(passwort);
    if (konten.intern.benutzerNachSchluessel(schluessel)) {
      throw new KernFehler('BENUTZERNAME_VERGEBEN', 409, 'Dieser Benutzername ist schon vergeben.');
    }
    const hash = pw ? await passwortHashen(pw) : null;

    return transaktion(db, () => {
      const stufe = stufeNachCode(code); // Code könnte während des Hashens erneuert worden sein
      const id = konten.intern.benutzerAnlegen(name, schluessel, hash);
      const ergebnis = beitretenIntern(id, stufe);
      return { ...ergebnis, benutzer: konten.intern.benutzerOeffentlich(id), token: konten.intern.sitzungErstellen(id) };
    });
  }

  // ---------- Ansichten ----------

  function meineStufen(benutzerId) {
    idPruefen(benutzerId, 'Benutzer-ID');
    return q.meineStufen.all(benutzerId).map((s) => ({ id: s.id, name: s.name, istAdmin: s.ist_admin === 1 }));
  }

  function stufeDetails(akteurId, stufeId) {
    const z = zugriff(akteurId, stufeId);
    const stufe = q.stufeNachId.get(stufeId);
    return {
      id: stufe.id,
      name: stufe.name,
      istAdmin: z.istAdmin,
      rollen: z.rollen,
      vorlaeufig: z.vorlaeufig,
      beitrittscode: z.istAdmin ? codeFormatieren(stufe.beitrittscode) : null,
    };
  }

  // Nur Name und ID – das braucht die Oberfläche, um jemanden auszuwählen.
  // Anders als mitgliederListe enthält das keine Rollen oder Kontodetails.
  function mitgliederNamen(akteurId, stufeId) {
    zugriff(akteurId, stufeId);
    return {
      mitglieder: q.mitgliederNamen.all(stufeId)
        .map((m) => ({ benutzerId: m.id, benutzername: m.benutzername })),
    };
  }

  // Admins brauchen sie für die Verwaltung, Leitungen für die Rollenvergabe
  function mitgliederListe(akteurId, stufeId) {
    const z = zugriff(akteurId, stufeId);
    if (!z.istAdmin && !Object.values(z.rollen).includes('leitung')) throw nurAdmin();
    const rollenNachMitglied = new Map();
    const vorlaeufigNachMitglied = new Map();
    for (const r of q.rollenDerStufe.all(stufeId)) {
      if (!rollenNachMitglied.has(r.mitgliedschaft_id)) rollenNachMitglied.set(r.mitgliedschaft_id, {});
      rollenNachMitglied.get(r.mitgliedschaft_id)[r.modul] = r.rolle;
      if (r.vorlaeufig === 1) {
        if (!vorlaeufigNachMitglied.has(r.mitgliedschaft_id)) vorlaeufigNachMitglied.set(r.mitgliedschaft_id, {});
        vorlaeufigNachMitglied.get(r.mitgliedschaft_id)[r.modul] = true;
      }
    }
    return q.mitgliederListe.all(stufeId).map((m) => ({
      benutzerId: m.benutzer_id,
      benutzername: m.benutzername,
      hatPasswort: m.hat_passwort === 1,
      istAdmin: m.ist_admin === 1,
      gesperrt: m.gesperrt === 1,
      beigetretenAm: m.beigetreten_am,
      rollen: rollenNachMitglied.get(m.mitgliedschaft_id) ?? {},
      vorlaeufig: vorlaeufigNachMitglied.get(m.mitgliedschaft_id) ?? {},
    }));
  }

  // ---------- Rollen ----------

  const modulPruefen = (modul) => {
    if (typeof modul !== 'string' || !Object.hasOwn(MODULE, modul)) {
      throw new KernFehler('MODUL_UNBEKANNT', 400, 'Unbekannten Bereich.');
    }
    return modul;
  };

  const rollePruefen = (modul, rolle) => {
    const neu = rolle === 'zuschauer' || rolle === 'mitglied' ? null : rolle;
    if (neu !== null && !MODULE[modul].rollen.includes(neu)) {
      throw new KernFehler('ROLLE_UNBEKANNT', 400, 'Unbekannte Rolle.');
    }
    return neu;
  };

  // Nur die Leitung eines Bereichs vergibt dort Rollen – ein Stufen-Admin nicht.
  function leitungPruefen(akteurId, stufeId, modul) {
    const z = zugriff(akteurId, stufeId);
    if (z.rollen[modul] !== 'leitung') {
      throw new KernFehler('NUR_LEITUNG', 403,
        modul === 'finanzen'
          ? 'Das darf nur die Finanzleitung.'
          : 'Das darf nur die Redaktionsleitung.');
    }
    return z;
  }

  const leitungAnzahl = (stufeId, modul) => q.leitungen.all(stufeId, modul).length;

  function leitungen(akteurId, stufeId, modul) {
    zugriff(akteurId, stufeId);
    modulPruefen(modul);
    return {
      leitungen: q.leitungen.all(stufeId, modul).map((l) => ({
        benutzerId: l.benutzer_id, benutzername: l.benutzername, vorlaeufig: l.vorlaeufig === 1,
      })),
    };
  }

  // Jede Person hält höchstens eine Leitungsrolle: Stufen-Admin, Finanz- oder
  // Redaktionsleitung. Vorläufige Rollen des Gründers zählen dabei nicht mit.
  function bestehendeLeitung(mitgliedschaft, ausserModul) {
    if (mitgliedschaft.ist_admin === 1 && ausserModul !== 'stufe') return 'stufe';
    for (const r of q.leitungVon.all(mitgliedschaft.id)) {
      if (r.modul !== ausserModul && r.vorlaeufig === 0) return r.modul;
    }
    return null;
  }

  const LEITUNG_NAME = { stufe: 'Stufen-Admin', finanzen: 'Finanzleitung', abizeitung: 'Redaktionsleitung' };

  // Nimmt einer Person alle Leitungsrollen ab – beim Annehmen einer neuen
  function leitungenAbgeben(mitgliedschaft, ausserModul) {
    const abgegeben = [];
    if (mitgliedschaft.ist_admin === 1 && ausserModul !== 'stufe') {
      q.adminSetzen.run(0, mitgliedschaft.id);
      abgegeben.push('stufe');
    }
    for (const r of q.leitungVon.all(mitgliedschaft.id)) {
      if (r.modul === ausserModul) continue;
      q.rolleLoeschen.run(mitgliedschaft.id, r.modul);
      abgegeben.push(r.modul);
    }
    return abgegeben;
  }

  function vorschlagNachAussen(v) {
    return {
      id: v.id,
      modul: v.modul,
      rolle: v.rolle,
      bereich: v.modul === 'stufe' ? 'Stufe' : (v.modul === 'finanzen' ? 'Kasse' : 'Abizeitung'),
      benutzerId: v.benutzer_id,
      ziel: v.ziel ?? null,
      vorschlagender: v.vorschlagender ?? null,
      erstelltAm: v.erstellt_am,
      gueltigBis: v.gueltig_bis,
    };
  }

  function vorschlagAnlegen(stufeId, modul, zielId, rolle, akteurId) {
    const offen = q.vorschlagOffenFuer.get(stufeId, modul, zielId);
    // Ein neuer Vorschlag ersetzt einen alten für dieselbe Person im selben Bereich
    if (offen) q.vorschlagStatus.run('ersetzt', iso(), offen.id);
    const gueltigBis = new Date(jetzt().getTime() + VORSCHLAG_TAGE * 86_400_000).toISOString();
    const id = Number(q.vorschlagEinfuegen.run(
      stufeId, modul, zielId, rolle, akteurId, iso(), gueltigBis).lastInsertRowid);
    protokollieren(stufeId, modul === 'stufe' ? 'stufe' : modul, 'rolle_vorgeschlagen', akteurId, zielId,
      { rolle });
    return vorschlagNachAussen(q.vorschlag.get(id, stufeId));
  }

  // Setzt eine Rolle ohne Rückfrage. Für Herabsetzungen und für angenommene Vorschläge.
  function rolleAnwenden(stufeId, mitgliedschaft, modul, neu, { vorlaeufig = false } = {}) {
    if (modul === 'stufe') {
      q.adminSetzen.run(neu === 'admin' ? 1 : 0, mitgliedschaft.id);
      return;
    }
    if (neu === null) q.rolleLoeschen.run(mitgliedschaft.id, modul);
    else q.rolleSetzen.run(mitgliedschaft.id, modul, neu, vorlaeufig ? 1 : 0);
  }

  /**
   * Herabsetzen oder Gleichstellung ohne Beförderung. Wirkt sofort.
   * Für Beförderungen gibt es rolleVorschlagen().
   */
  function rolleHerabsetzen(akteurId, stufeId, zielId, modul, rolle) {
    modulPruefen(modul);
    const neu = rollePruefen(modul, rolle);
    const z = leitungPruefen(akteurId, stufeId, modul);

    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) throw new KernFehler('MITGLIED_GESPERRT', 409, 'Diese Person ist gesperrt.');
      const alt = q.rolle.get(m.id, modul)?.rolle ?? null;
      if (alt === neu) return { geaendert: false };
      if (rang(neu) > rang(alt)) {
        throw new KernFehler('BEFOERDERUNG_VORSCHLAGEN', 409,
          'Höhere Rollen müssen vorgeschlagen und angenommen werden.');
      }
      // Eine Leitung darf keine gleichrangige Leitung absetzen – nur sich selbst
      if (alt === 'leitung' && zielId !== akteurId) {
        throw new KernFehler('LEITUNG_NICHT_ABSETZBAR', 403,
          'Eine Leitung kann eine andere Leitung nicht absetzen. Das geht nur über einen Stufen-Admin, der die Person entfernt oder sperrt.');
      }
      if (alt === 'leitung' && zielId === akteurId && leitungAnzahl(stufeId, modul) <= 1) {
        throw new KernFehler('LETZTE_LEITUNG', 409,
          'Du bist die einzige Leitung dieses Bereichs. Bestimme zuerst jemand anderen.');
      }

      rolleAnwenden(stufeId, m, modul, neu);
      protokollieren(stufeId, modul, 'rolle_geaendert', akteurId, zielId, { von: alt, zu: neu });
      return { geaendert: true, von: alt, zu: neu };
    });
  }

  /** Beförderung: erzeugt einen Vorschlag, den die Person annehmen muss. */
  function rolleVorschlagen(akteurId, stufeId, zielId, modul, rolle) {
    modulPruefen(modul);
    const neu = rollePruefen(modul, rolle);
    if (neu === null) throw new KernFehler('ROLLE_UNBEKANNT', 400, 'Unbekannte Rolle.');
    leitungPruefen(akteurId, stufeId, modul);

    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) throw new KernFehler('MITGLIED_GESPERRT', 409, 'Diese Person ist gesperrt.');
      if (zielId === akteurId) {
        throw new KernFehler('SELBST_VORSCHLAGEN', 400, 'Dich selbst kannst du nicht vorschlagen.');
      }
      const alt = q.rolle.get(m.id, modul)?.rolle ?? null;
      if (rang(neu) <= rang(alt)) {
        throw new KernFehler('KEINE_BEFOERDERUNG', 409,
          'Das ist keine Beförderung. Niedrigere Rollen lassen sich direkt setzen.');
      }
      return { vorschlag: vorschlagAnlegen(stufeId, modul, zielId, neu, akteurId) };
    });
  }

  /** Stufen-Admin vorschlagen. Auch das ist eine Beförderung. */
  function adminVorschlagen(akteurId, stufeId, zielId) {
    adminPruefen(akteurId, stufeId);
    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) throw new KernFehler('MITGLIED_GESPERRT', 409, 'Diese Person ist gesperrt.');
      if (m.ist_admin === 1) throw new KernFehler('SCHON_ADMIN', 409, 'Diese Person ist bereits Stufen-Admin.');
      return { vorschlag: vorschlagAnlegen(stufeId, 'stufe', zielId, 'admin', akteurId) };
    });
  }

  /** Die eigene Admin-Rolle zurückgeben. Andere Admins absetzen geht nicht. */
  function adminZurueckgeben(akteurId, stufeId) {
    const z = zugriff(akteurId, stufeId);
    if (!z.istAdmin) throw new KernFehler('NICHT_ADMIN', 409, 'Du bist kein Stufen-Admin.');
    return transaktion(db, () => {
      nichtLetzterAdmin(stufeId);
      q.adminSetzen.run(0, z.mitgliedschaftId);
      protokollieren(stufeId, 'stufe', 'admin_zurueckgegeben', akteurId, akteurId);
      return { geaendert: true };
    });
  }

  /**
   * Notausgang: Ist ein Bereich ohne Leitung, darf ein Stufen-Admin dort eine
   * bestimmen – ohne Vorschlag, sonst wäre der Bereich blockiert.
   */
  function notleitungBestimmen(akteurId, stufeId, zielId, modul) {
    modulPruefen(modul);
    adminPruefen(akteurId, stufeId);
    return transaktion(db, () => {
      if (leitungAnzahl(stufeId, modul) > 0) {
        throw new KernFehler('LEITUNG_VORHANDEN', 409,
          'Dieser Bereich hat eine Leitung. Nur sie kann dort Rollen vergeben.');
      }
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) throw new KernFehler('MITGLIED_GESPERRT', 409, 'Diese Person ist gesperrt.');
      const abgegeben = leitungenAbgeben(m, modul);
      q.rolleSetzen.run(m.id, modul, 'leitung', 0);
      protokollieren(stufeId, modul, 'notleitung_bestimmt', akteurId, zielId, { abgegeben });
      return { gesetzt: true, abgegeben };
    });
  }

  // ---------- Vorschläge beantworten ----------

  function meineVorschlaege(akteurId, stufeId) {
    const z = zugriff(akteurId, stufeId);
    return {
      vorschlaege: q.vorschlaegeFuer.all(stufeId, akteurId, iso()).map((v) => {
        const aussen = vorschlagNachAussen(v);
        // Was gibt die Person dabei ab?
        const abgeben = bestehendeLeitung({ id: z.mitgliedschaftId, ist_admin: z.istAdmin ? 1 : 0 },
          v.modul === 'stufe' ? 'stufe' : v.modul);
        return {
          ...aussen,
          gibtAb: v.rolle === 'leitung' || v.rolle === 'admin'
            ? (abgeben ? LEITUNG_NAME[abgeben] : null)
            : null,
        };
      }),
    };
  }

  function offeneVorschlaege(akteurId, stufeId, modul) {
    modulPruefen(modul);
    leitungPruefen(akteurId, stufeId, modul);
    return { vorschlaege: q.vorschlaegeOffen.all(stufeId, modul, iso()).map(vorschlagNachAussen) };
  }

  function vorschlagBeantworten(akteurId, stufeId, vorschlagId, antwort) {
    const z = zugriff(akteurId, stufeId);
    idPruefen(vorschlagId, 'Vorschlags-ID');
    if (antwort !== 'annehmen' && antwort !== 'ablehnen') {
      throw new KernFehler('ANTWORT_UNGUELTIG', 400, 'Antwort muss "annehmen" oder "ablehnen" sein.');
    }

    return transaktion(db, () => {
      const v = q.vorschlag.get(vorschlagId, stufeId);
      if (!v || v.benutzer_id !== akteurId || v.status !== 'offen' || v.gueltig_bis <= iso()) {
        throw new KernFehler('VORSCHLAG_NICHT_GEFUNDEN', 404, 'Diesen Vorschlag gibt es nicht mehr.');
      }

      if (antwort === 'ablehnen') {
        q.vorschlagStatus.run('abgelehnt', iso(), v.id);
        protokollieren(stufeId, v.modul === 'stufe' ? 'stufe' : v.modul, 'vorschlag_abgelehnt', akteurId, akteurId,
          { rolle: v.rolle });
        return { angenommen: false };
      }

      const m = zielMitglied(stufeId, akteurId);
      let abgegeben = [];
      if (v.rolle === 'leitung' || v.rolle === 'admin') {
        abgegeben = leitungenAbgeben(m, v.modul === 'stufe' ? 'stufe' : v.modul);
      }
      rolleAnwenden(stufeId, m, v.modul, v.rolle === 'admin' ? 'admin' : v.rolle);

      // Die vorläufige Leitung des Gründers endet, sobald es eine echte gibt
      let vorlaeufigeBeendet = null;
      if (v.rolle === 'leitung') {
        for (const l of q.leitungen.all(stufeId, v.modul)) {
          if (l.vorlaeufig === 1 && l.benutzer_id !== akteurId) {
            const andere = q.mitgliedschaft.get(stufeId, l.benutzer_id);
            q.rolleLoeschen.run(andere.id, v.modul);
            vorlaeufigeBeendet = l.benutzername;
          }
        }
      }

      q.vorschlagStatus.run('angenommen', iso(), v.id);
      protokollieren(stufeId, v.modul === 'stufe' ? 'stufe' : v.modul, 'vorschlag_angenommen', akteurId, akteurId,
        { rolle: v.rolle, abgegeben, vorlaeufigeBeendet });
      return { angenommen: true, abgegeben, vorlaeufigeBeendet };
    });
  }

  function vorschlagZurueckziehen(akteurId, stufeId, vorschlagId) {
    zugriff(akteurId, stufeId);
    idPruefen(vorschlagId, 'Vorschlags-ID');
    return transaktion(db, () => {
      const v = q.vorschlag.get(vorschlagId, stufeId);
      if (!v || v.status !== 'offen') {
        throw new KernFehler('VORSCHLAG_NICHT_GEFUNDEN', 404, 'Diesen Vorschlag gibt es nicht mehr.');
      }
      if (v.vorgeschlagen_von !== akteurId) {
        throw new KernFehler('NICHT_DEIN_VORSCHLAG', 403, 'Zurückziehen kann nur, wer den Vorschlag gemacht hat.');
      }
      q.vorschlagStatus.run('zurueckgezogen', iso(), v.id);
      return { zurueckgezogen: true };
    });
  }

  function abgelaufeneVorschlaegeLoeschen() {
    return q.vorschlaegeVerfallen.run(iso(), iso()).changes;
  }

  // Admin entfernt jemanden – oder jemand verlässt die Stufe selbst. Wiederbeitritt per Code möglich.
  function mitgliedEntfernen(akteurId, stufeId, zielId) {
    const z = zugriff(akteurId, stufeId);
    const selbst = zielId === akteurId;
    if (!selbst && !z.istAdmin) throw nurAdmin();
    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) {
        throw new KernFehler('MITGLIED_GESPERRT', 409, 'Gesperrte Personen werden über „Entsperren“ verwaltet.');
      }
      // Ein Admin kann einen anderen nicht hinauswerfen. Sonst könnte er sich zum
      // einzigen machen und danach die ganze Stufe löschen.
      if (m.ist_admin === 1 && !selbst) {
        throw new KernFehler('ADMIN_NICHT_ENTFERNBAR', 403,
          'Stufen-Admins lassen sich nicht entfernen. Die Person muss ihre Admin-Rolle selbst abgeben.');
      }
      if (m.ist_admin === 1) nichtLetzterAdmin(stufeId);
      q.mitgliedLoeschen.run(m.id);
      q.resetOffenLoeschen.run(zielId);
      q.vorschlaegeSchliessen.run('hinfaellig', iso(), stufeId, zielId, zielId);
      protokollieren(stufeId, 'stufe', selbst ? 'verlassen' : 'entfernt', akteurId, selbst ? null : zielId);
      return { entfernt: true };
    });
  }

  // Gesperrt = kein Zugriff und kein Wiederbeitritt mit diesem Konto
  function mitgliedSperren(akteurId, stufeId, zielId) {
    adminPruefen(akteurId, stufeId);
    if (zielId === akteurId) throw new KernFehler('SELBST_SPERREN', 400, 'Du kannst dich nicht selbst sperren.');
    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) return { geaendert: false };
      if (m.ist_admin === 1) {
        throw new KernFehler('ADMIN_NICHT_ENTFERNBAR', 403,
          'Stufen-Admins lassen sich nicht sperren. Die Person muss ihre Admin-Rolle selbst abgeben.');
      }
      q.mitgliedSperren.run(m.id);
      q.rollenLoeschen.run(m.id);
      q.resetOffenLoeschen.run(zielId);
      q.vorschlaegeSchliessen.run('hinfaellig', iso(), stufeId, zielId, zielId);
      protokollieren(stufeId, 'stufe', 'gesperrt', akteurId, zielId);
      return { geaendert: true };
    });
  }

  // Hebt die Sperre auf – die Person ist danach kein Mitglied mehr, kann aber wieder beitreten
  function mitgliedEntsperren(akteurId, stufeId, zielId) {
    adminPruefen(akteurId, stufeId);
    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (!m.gesperrt) throw new KernFehler('NICHT_GESPERRT', 409, 'Diese Person ist nicht gesperrt.');
      q.mitgliedLoeschen.run(m.id);
      protokollieren(stufeId, 'stufe', 'entsperrt', akteurId, zielId);
      return { geaendert: true };
    });
  }

  function beitrittscodeErneuern(akteurId, stufeId) {
    adminPruefen(akteurId, stufeId);
    return transaktion(db, () => {
      const code = freienCode(BEITRITTSCODE_LAENGE);
      q.codeSetzen.run(code, stufeId);
      protokollieren(stufeId, 'stufe', 'code_erneuert', akteurId);
      return { beitrittscode: codeFormatieren(code) };
    });
  }

  /**
   * Löscht die ganze Stufe mit allem darin. Zur Bestätigung muss der Name
   * genau eingetippt werden – das ist nicht rückgängig zu machen.
   */
  function stufeLoeschen(akteurId, stufeId, { name } = {}) {
    adminPruefen(akteurId, stufeId);
    const stufe = q.stufeNachId.get(stufeId);

    // Schutz vor einem Wutausbruch: Solange es weitere Admins gibt, geht das nicht.
    // Am Ende müssen die anderen ihre Rolle also erst freiwillig zurückgeben.
    const andere = q.andereAdmins.all(stufeId, akteurId).map((a) => a.benutzername);
    if (andere.length > 0) {
      throw new KernFehler('WEITERE_ADMINS', 409,
        `Die Stufe lässt sich nur löschen, wenn du der einzige Stufen-Admin bist. Weitere: ${andere.join(', ')}. Sie müssen ihre Admin-Rolle zuerst selbst abgeben.`);
    }
    const eingabe = typeof name === 'string' ? name.trim() : '';
    if (eingabe !== stufe.name) {
      throw new KernFehler('BESTAETIGUNG_FEHLT', 400,
        `Tipp zur Bestätigung den Namen der Stufe genau so ein: „${stufe.name}“.`);
    }
    return transaktion(db, () => {
      const bilder = fotos ? fotos.fuerStufe(stufeId) : 0;
      q.stufeLoeschen.run(stufeId);
      return { geloescht: true, name: stufe.name, bilder };
    });
  }

  // ---------- Passwort-Reset ----------

  // Nur für Konten, die ausschließlich in DIESER Stufe sind – sonst könnte ein Admin
  // einer Stufe Konten übernehmen, die in einer anderen Stufe (evtl. als Admin) aktiv sind.
  function resetCodeErzeugen(akteurId, stufeId, zielId) {
    adminPruefen(akteurId, stufeId);
    if (zielId === akteurId) {
      throw new KernFehler('RESET_SELBST', 400, 'Dein eigenes Passwort änderst du in den Kontoeinstellungen.');
    }
    return transaktion(db, () => {
      const m = zielMitglied(stufeId, zielId);
      if (m.gesperrt) throw new KernFehler('MITGLIED_GESPERRT', 409, 'Diese Person ist gesperrt.');
      // Sonst könnte ein Admin das Passwort einer Leitung zurücksetzen und sich
      // als sie anmelden – die Trennung der Bereiche wäre damit wertlos.
      if (m.ist_admin === 1 || q.leitungVon.all(m.id).some((r) => r.vorlaeufig === 0)) {
        throw new KernFehler('RESET_FUER_LEITUNG', 409,
          'Für Leitungen lassen sich keine Reset-Codes erzeugen. Sonst käme ein Admin über diesen Weg in einen fremden Bereich.');
      }
      if (q.andereMitgliedschaften.get(zielId, stufeId).anzahl > 0) {
        throw new KernFehler('RESET_NICHT_ERLAUBT', 409,
          'Dieses Konto gehört auch zu einer anderen Stufe. Ein Reset ist deshalb hier nicht möglich.');
      }
      q.resetOffenLoeschen.run(zielId);
      const code = codeErzeugen(RESET_CODE_LAENGE);
      const gueltigBis = new Date(jetzt().getTime() + RESET_GUELTIG_STUNDEN * 3_600_000).toISOString();
      q.resetEinfuegen.run(stufeId, zielId, sha256(code), akteurId, gueltigBis);
      protokollieren(stufeId, 'stufe', 'reset_erzeugt', akteurId, zielId, { gueltigBis });
      return { code: codeFormatieren(code), gueltigBis };
    });
  }

  async function resetEinloesen({ benutzername, code, neuesPasswort } = {}) {
    const ungueltig = () => new KernFehler('RESET_UNGUELTIG', 400,
      'Benutzername oder Reset-Code ist falsch, oder der Code ist abgelaufen.');

    passwortFormatPruefen(neuesPasswort);
    let schluessel;
    try {
      ({ schluessel } = benutzernamePruefen(benutzername));
    } catch {
      throw ungueltig();
    }
    const normiert = codeNormalisieren(code);
    if (normiert.length !== RESET_CODE_LAENGE) throw ungueltig();
    const benutzer = konten.intern.benutzerNachSchluessel(schluessel);
    if (!benutzer) throw ungueltig();
    if (!q.resetOffen.get(sha256(normiert), benutzer.id, iso())) throw ungueltig();

    const hash = await passwortHashen(neuesPasswort);

    return transaktion(db, () => {
      const eintrag = q.resetOffen.get(sha256(normiert), benutzer.id, iso());
      if (!eintrag) throw ungueltig();
      // Bedingungen von der Erzeugung erneut prüfen – es könnte sich inzwischen etwas geändert haben
      const m = q.mitgliedschaft.get(eintrag.stufe_id, benutzer.id);
      if (!m || m.gesperrt || q.andereMitgliedschaften.get(benutzer.id, eintrag.stufe_id).anzahl > 0) {
        throw ungueltig();
      }
      if (q.resetEinloesen.run(iso(), eintrag.id, iso()).changes !== 1) throw ungueltig();

      konten.intern.passwortHashSetzen(benutzer.id, hash);
      konten.intern.alleSitzungenLoeschen(benutzer.id);
      protokollieren(eintrag.stufe_id, 'stufe', 'reset_eingeloest', benutzer.id, benutzer.id);
      return { benutzer: konten.intern.benutzerOeffentlich(benutzer.id), token: konten.intern.sitzungErstellen(benutzer.id) };
    });
  }

  function abgelaufeneResetCodesLoeschen() {
    return q.resetAbgelaufenLoeschen.run(iso()).changes;
  }

  // ---------- Protokoll ----------

  function protokollLesen(akteurId, stufeId, { modul = 'stufe', limit = 50, vorId = null } = {}) {
    if (modul === 'stufe') {
      adminPruefen(akteurId, stufeId);
    } else if (typeof modul === 'string' && Object.hasOwn(MODULE, modul)) {
      const z = zugriff(akteurId, stufeId);
      if (!MODULE[modul].protokollFuerAlle && z.rollen[modul] === undefined) {
        throw new KernFehler('NUR_REDAKTION', 403, 'Dieses Protokoll darf nur lesen, wer in diesem Bereich mitarbeitet.');
      }
    } else {
      throw new KernFehler('MODUL_UNBEKANNT', 400, 'Unbekanntes Modul.');
    }

    const anzahl = Math.min(Math.max(Number.isInteger(limit) ? limit : 50, 1), 200);
    const vor = Number.isSafeInteger(vorId) && vorId > 0 ? vorId : null;
    return q.protokollLesen.all(stufeId, modul, vor, vor, anzahl).map((p) => ({
      id: p.id,
      modul: p.modul,
      aktion: p.aktion,
      akteur: p.akteur,
      ziel: p.ziel,
      details: p.details === null ? null : JSON.parse(p.details),
      zeit: p.zeit,
    }));
  }

  return {
    stufeAnlegen, beitreten, beitretenMitNeuemKonto,
    meineStufen, stufeDetails, mitgliederListe, mitgliederNamen,
    leitungen, rolleHerabsetzen, rolleVorschlagen, adminVorschlagen, adminZurueckgeben,
    notleitungBestimmen, meineVorschlaege, offeneVorschlaege, vorschlagBeantworten,
    vorschlagZurueckziehen, abgelaufeneVorschlaegeLoeschen,
    mitgliedEntfernen, mitgliedSperren, mitgliedEntsperren,
    beitrittscodeErneuern, stufeLoeschen, resetCodeErzeugen, resetEinloesen, abgelaufeneResetCodesLoeschen,
    protokollLesen,
    // Für spätere Module (Finanzen, Abizeitung):
    zugriff, protokollieren,
  };
}
