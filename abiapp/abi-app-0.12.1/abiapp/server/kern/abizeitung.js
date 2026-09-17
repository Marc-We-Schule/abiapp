import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { KernFehler } from './fehler.js';
import { transaktion } from './db.js';
import { formatErkennen, dateinameErzeugen, dateinameGueltig, ERLAUBTE_TYPEN } from './bilder.js';
import { textFeldPruefen, idPruefen } from './validierung.js';

export { ERLAUBTE_TYPEN };
export const MAX_FOTO_BYTES = 8 * 1024 * 1024;
export const MAX_FOTOS_PRO_STUFE = 1000;

export const PHASEN = Object.freeze(['sammeln', 'pruefen', 'abgeschlossen']);
export const BEITRAGS_TYPEN = Object.freeze(['kommentar', 'zitat', 'foto']);
// Das Porträt für den eigenen Steckbrief liegt in derselben Tabelle, zählt aber
// nicht zu den Beiträgen: Es zeigt nur die Person selbst und ist ihr eigenes Bild.
export const PORTRAET = 'portraet';
export const UMFRAGE_TYPEN = Object.freeze(['person', 'lehrer', 'option']);
export const MAX_LEHRER = 200;

export const MAX_FRAGE = 120;
export const MAX_ANTWORT_KURZ = 120;
export const MAX_ANTWORT_LANG = 600;
export const MAX_BEITRAG = 500;
export const MAX_MELDEGRUND = 300;
export const MAX_NAME = 60;
export const MAX_FRAGEN = 30;
export const MAX_OPTIONEN = 10;

// Wie viele Beiträge einer Art jemand über dieselbe Person schreiben darf.
// Voreinstellung 0 = unbegrenzt; die Redaktion kann eine Grenze setzen.
export const STANDARD_MAX_PRO_ZIEL = 0;
export const OBERGRENZE_PRO_ZIEL = 50;
// Feste technische Grenze pro Person, damit niemand die Datenbank vollschreibt.
// Nicht einstellbar, weil sie für echte Beiträge nie erreicht wird.
export const MAX_BEITRAEGE_GESAMT = 2000;

export function erstelleAbizeitung({ db, jetzt, stufen, fotoOrdner = null }) {
  const iso = () => jetzt().toISOString();
  const MODUL = 'abizeitung';

  const q = {
    einstellungen: db.prepare('SELECT * FROM abi_einstellungen WHERE stufe_id = ?'),
    phaseSetzen: db.prepare(`
      INSERT INTO abi_einstellungen (stufe_id, phase, geaendert_am) VALUES (?, ?, ?)
      ON CONFLICT (stufe_id) DO UPDATE SET phase = excluded.phase, geaendert_am = excluded.geaendert_am`),
    maxProZielSetzen: db.prepare(`
      INSERT INTO abi_einstellungen (stufe_id, max_pro_ziel, geaendert_am) VALUES (?, ?, ?)
      ON CONFLICT (stufe_id) DO UPDATE SET max_pro_ziel = excluded.max_pro_ziel, geaendert_am = excluded.geaendert_am`),

    fragen: db.prepare('SELECT * FROM abi_fragen WHERE stufe_id = ? ORDER BY position, id'),
    frage: db.prepare('SELECT * FROM abi_fragen WHERE id = ? AND stufe_id = ?'),
    frageAnzahl: db.prepare('SELECT COUNT(*) AS anzahl FROM abi_fragen WHERE stufe_id = ?'),
    frageEinfuegen: db.prepare(
      'INSERT INTO abi_fragen (stufe_id, text, typ, position, erstellt_am) VALUES (?, ?, ?, ?, ?)'),
    frageAendern: db.prepare('UPDATE abi_fragen SET text = ?, typ = ?, position = ? WHERE id = ?'),
    frageLoeschen: db.prepare('DELETE FROM abi_fragen WHERE id = ?'),

    antwortenVon: db.prepare('SELECT * FROM abi_antworten WHERE benutzer_id = ?'),
    antwortSetzen: db.prepare(`
      INSERT INTO abi_antworten (frage_id, benutzer_id, text, geaendert_am) VALUES (?, ?, ?, ?)
      ON CONFLICT (frage_id, benutzer_id) DO UPDATE SET text = excluded.text, geaendert_am = excluded.geaendert_am`),
    antwortLoeschen: db.prepare('DELETE FROM abi_antworten WHERE frage_id = ? AND benutzer_id = ?'),
    ausgefuellt: db.prepare(`
      SELECT benutzer_id, COUNT(*) AS anzahl FROM abi_antworten a
      JOIN abi_fragen f ON f.id = a.frage_id
      WHERE f.stufe_id = ? AND a.text <> '' GROUP BY benutzer_id`),

    lehrer: db.prepare('SELECT * FROM abi_lehrer WHERE stufe_id = ? ORDER BY name, id'),
    lehrerEiner: db.prepare('SELECT * FROM abi_lehrer WHERE id = ? AND stufe_id = ?'),
    lehrerAnzahl: db.prepare('SELECT COUNT(*) AS anzahl FROM abi_lehrer WHERE stufe_id = ?'),
    lehrerGleich: db.prepare('SELECT * FROM abi_lehrer WHERE stufe_id = ? AND lower(name) = lower(?) AND id <> ?'),
    lehrerEinfuegen: db.prepare('INSERT INTO abi_lehrer (stufe_id, name, fach, erstellt_am) VALUES (?, ?, ?, ?)'),
    lehrerAendern: db.prepare('UPDATE abi_lehrer SET name = ?, fach = ? WHERE id = ?'),
    lehrerLoeschen: db.prepare('DELETE FROM abi_lehrer WHERE id = ?'),
    // Beim Löschen bleibt der Name als freier Text an den Zitaten hängen,
    // sonst verlören sie ihre Zuordnung
    lehrerNameSichern: db.prepare(
      'UPDATE abi_beitraege SET ueber_name = ? WHERE ueber_lehrer_id = ? AND ueber_name = \'\''),

    beitrag: db.prepare('SELECT * FROM abi_beitraege WHERE id = ? AND stufe_id = ?'),
    // Für Antworten nach außen: mit dem Namen der betroffenen Person
    beitragMitNamen: db.prepare(`
      SELECT b.*, z.benutzername AS ueber_benutzername, l.name AS lehrer_name FROM abi_beitraege b
      LEFT JOIN benutzer z ON z.id = b.ueber_benutzer_id
      LEFT JOIN abi_lehrer l ON l.id = b.ueber_lehrer_id
      WHERE b.id = ? AND b.stufe_id = ?`),
    beitragEinfuegen: db.prepare(`
      INSERT INTO abi_beitraege (stufe_id, typ, ueber_benutzer_id, ueber_lehrer_id, ueber_name, autor_id, text, erstellt_am)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    fotoEinfuegen: db.prepare(`
      INSERT INTO abi_beitraege
        (stufe_id, typ, ueber_benutzer_id, ueber_lehrer_id, ueber_name, autor_id, text, erstellt_am, datei_name, datei_typ, datei_groesse)
      VALUES (?, 'foto', ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    portraetVon: db.prepare(
      "SELECT * FROM abi_beitraege WHERE stufe_id = ? AND typ = 'portraet' AND ueber_benutzer_id = ?"),
    fotoAnzahl: db.prepare(
      "SELECT COUNT(*) AS anzahl FROM abi_beitraege WHERE stufe_id = ? AND typ = 'foto' AND status <> 'entfernt'"),
    beitragTextAendern: db.prepare('UPDATE abi_beitraege SET text = ?, geaendert_am = ? WHERE id = ?'),
    beitragEntfernen: db.prepare('DELETE FROM abi_beitraege WHERE id = ?'),
    beitragMelden: db.prepare(`
      UPDATE abi_beitraege SET status = 'gemeldet', meldegrund = ?, gemeldet_am = ? WHERE id = ?`),
    beitragEntscheiden: db.prepare(`
      UPDATE abi_beitraege SET status = ?, entschieden_von = ?, entschieden_am = ? WHERE id = ?`),
    // Das eigene Porträt gehört zum Steckbrief, nicht zu den Beiträgen über einen
    beitraegeUeber: db.prepare(`
      SELECT * FROM abi_beitraege
      WHERE stufe_id = ? AND ueber_benutzer_id = ? AND status <> 'entfernt' AND typ <> 'portraet'
      ORDER BY id DESC`),
    beitraegeVon: db.prepare(`
      SELECT b.*, z.benutzername AS ueber_benutzername, l.name AS lehrer_name FROM abi_beitraege b
      LEFT JOIN benutzer z ON z.id = b.ueber_benutzer_id
      LEFT JOIN abi_lehrer l ON l.id = b.ueber_lehrer_id
      WHERE b.stufe_id = ? AND b.autor_id = ? AND b.typ <> 'portraet' ORDER BY b.id DESC`),
    anzahlProZiel: db.prepare(`
      SELECT COUNT(*) AS anzahl FROM abi_beitraege
      WHERE stufe_id = ? AND autor_id = ? AND typ = ? AND status <> 'entfernt'
        AND ((ueber_benutzer_id IS NOT NULL AND ueber_benutzer_id = ?)
          OR (ueber_lehrer_id IS NOT NULL AND ueber_lehrer_id = ?)
          OR (ueber_benutzer_id IS NULL AND ueber_lehrer_id IS NULL AND ueber_name <> '' AND ueber_name = ?))`),
    anzahlGesamt: db.prepare(`
      SELECT COUNT(*) AS anzahl FROM abi_beitraege
      WHERE stufe_id = ? AND autor_id = ? AND status <> 'entfernt' AND typ <> 'portraet'`),
    gemeldete: db.prepare(`
      SELECT b.*, a.benutzername AS autor, z.benutzername AS ueber_benutzername, l.name AS lehrer_name
      FROM abi_beitraege b
      LEFT JOIN benutzer a ON a.id = b.autor_id
      LEFT JOIN benutzer z ON z.id = b.ueber_benutzer_id
      LEFT JOIN abi_lehrer l ON l.id = b.ueber_lehrer_id
      WHERE b.stufe_id = ? AND b.status = 'gemeldet' ORDER BY b.gemeldet_am`),
    beitraegeAlle: db.prepare(`
      SELECT b.*, z.benutzername AS ueber_benutzername, l.name AS lehrer_name FROM abi_beitraege b
      LEFT JOIN benutzer z ON z.id = b.ueber_benutzer_id
      LEFT JOIN abi_lehrer l ON l.id = b.ueber_lehrer_id
      WHERE b.stufe_id = ? AND b.typ = ? AND b.status <> 'entfernt'
      ORDER BY COALESCE(z.benutzername, l.name, b.ueber_name), b.id`),
    zaehlung: db.prepare(`
      SELECT typ, status, COUNT(*) AS anzahl FROM abi_beitraege
      WHERE stufe_id = ? AND typ <> 'portraet' GROUP BY typ, status`),

    umfragen: db.prepare('SELECT * FROM abi_umfragen WHERE stufe_id = ? ORDER BY id'),
    umfrage: db.prepare('SELECT * FROM abi_umfragen WHERE id = ? AND stufe_id = ?'),
    umfrageEinfuegen: db.prepare(
      'INSERT INTO abi_umfragen (stufe_id, frage, typ, erstellt_von, erstellt_am) VALUES (?, ?, ?, ?, ?)'),
    umfrageSchliessen: db.prepare('UPDATE abi_umfragen SET geschlossen = ? WHERE id = ?'),
    umfrageLoeschen: db.prepare('DELETE FROM abi_umfragen WHERE id = ?'),
    optionEinfuegen: db.prepare('INSERT INTO abi_optionen (umfrage_id, text, position) VALUES (?, ?, ?)'),
    optionen: db.prepare('SELECT * FROM abi_optionen WHERE umfrage_id = ? ORDER BY position, id'),
    option: db.prepare('SELECT * FROM abi_optionen WHERE id = ? AND umfrage_id = ?'),

    stimmeSetzen: db.prepare(`
      INSERT INTO abi_stimmen (umfrage_id, waehler_id, ziel_benutzer_id, ziel_lehrer_id, option_id, zeit)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (umfrage_id, waehler_id) DO UPDATE SET
        ziel_benutzer_id = excluded.ziel_benutzer_id, ziel_lehrer_id = excluded.ziel_lehrer_id,
        option_id = excluded.option_id, zeit = excluded.zeit`),
    meineStimme: db.prepare('SELECT * FROM abi_stimmen WHERE umfrage_id = ? AND waehler_id = ?'),
    stimmenAnzahl: db.prepare('SELECT COUNT(*) AS anzahl FROM abi_stimmen WHERE umfrage_id = ?'),
    ergebnisPerson: db.prepare(`
      SELECT b.benutzername AS name, COUNT(*) AS stimmen FROM abi_stimmen s
      JOIN benutzer b ON b.id = s.ziel_benutzer_id
      WHERE s.umfrage_id = ? GROUP BY s.ziel_benutzer_id ORDER BY stimmen DESC, name`),
    ergebnisLehrer: db.prepare(`
      SELECT l.name AS name, COUNT(*) AS stimmen FROM abi_stimmen s
      JOIN abi_lehrer l ON l.id = s.ziel_lehrer_id
      WHERE s.umfrage_id = ? GROUP BY s.ziel_lehrer_id ORDER BY stimmen DESC, name`),
    ergebnisOption: db.prepare(`
      SELECT o.text AS name, COUNT(s.option_id) AS stimmen FROM abi_optionen o
      LEFT JOIN abi_stimmen s ON s.option_id = o.id
      WHERE o.umfrage_id = ? GROUP BY o.id ORDER BY stimmen DESC, o.position`),
  };

  // ---------- Rechte und Phase ----------

  // In der Redaktion mitarbeiten: Fragen, Lehrkräfte, Umfragen, Drucksammlung.
  // Stufen-Admins gehören nicht dazu – die Bereiche sind getrennt.
  const istRedaktion = (z) => z.rollen[MODUL] === 'leitung' || z.rollen[MODUL] === 'redaktion';

  function darfModerieren(akteurId, stufeId) {
    const z = stufen.zugriff(akteurId, stufeId);
    if (!istRedaktion(z)) {
      throw new KernFehler('NUR_REDAKTION', 403, 'Das darf nur die Redaktion.');
    }
    return z;
  }

  // Der Redaktionsleitung vorbehalten: Phase, Grenze und alles rund um Meldungen.
  // Bei einer Meldung wird der Name des Verfassers sichtbar – das soll nicht
  // die ganze Redaktion sehen, sondern nur die Leitung.
  function darfLeiten(akteurId, stufeId) {
    const z = stufen.zugriff(akteurId, stufeId);
    if (z.rollen[MODUL] !== 'leitung') {
      throw new KernFehler('NUR_REDAKTIONSLEITUNG', 403, 'Das darf nur die Redaktionsleitung.');
    }
    return z;
  }

  const phase = (stufeId) => q.einstellungen.get(stufeId)?.phase ?? 'sammeln';
  const maxProZiel = (stufeId) => q.einstellungen.get(stufeId)?.max_pro_ziel ?? STANDARD_MAX_PRO_ZIEL;

  // Beiträge, Antworten und Stimmen gehen nur in der Sammelphase
  function sammelphasePruefen(stufeId) {
    const aktuell = phase(stufeId);
    if (aktuell === 'pruefen') {
      throw new KernFehler('PHASE_PRUEFEN', 409,
        'Die Sammelphase ist vorbei. Jetzt prüfen alle nur noch, was über sie geschrieben wurde.');
    }
    if (aktuell === 'abgeschlossen') {
      throw new KernFehler('PHASE_ABGESCHLOSSEN', 409, 'Die Abizeitung ist abgeschlossen. Änderungen sind nicht mehr möglich.');
    }
  }

  function nichtAbgeschlossen(stufeId) {
    if (phase(stufeId) === 'abgeschlossen') {
      throw new KernFehler('PHASE_ABGESCHLOSSEN', 409, 'Die Abizeitung ist abgeschlossen. Änderungen sind nicht mehr möglich.');
    }
  }

  // Ein Ziel ist entweder ein Mitglied der Stufe oder ein freier Name (z. B. eine Lehrkraft)
  function zielPruefen(stufeId, akteurId, { ueberBenutzerId, ueberLehrerId, ueberName, typ }) {
    if (ueberLehrerId !== undefined && ueberLehrerId !== null) {
      if (typ === 'kommentar') {
        // Lehrkräfte sind keine Mitglieder: Sie sähen den Kommentar nie und
        // könnten sich nicht wehren. Zitate und Fotos sind etwas anderes.
        throw new KernFehler('LEHRER_KOMMENTAR', 400,
          'Über Lehrkräfte lassen sich keine Kommentare schreiben, nur Zitate.');
      }
      idPruefen(ueberLehrerId, 'Lehrkraft-ID');
      if (!q.lehrerEiner.get(ueberLehrerId, stufeId)) {
        throw new KernFehler('LEHRER_NICHT_GEFUNDEN', 404, 'Diese Lehrkraft gibt es nicht.');
      }
      return { ueberBenutzerId: null, ueberLehrerId, ueberName: '' };
    }

    if (ueberBenutzerId !== undefined && ueberBenutzerId !== null) {
      idPruefen(ueberBenutzerId, 'Mitglieds-ID');
      if (ueberBenutzerId === akteurId && typ === 'kommentar') {
        throw new KernFehler('UEBER_SICH_SELBST', 400, 'Du kannst keinen Kommentar über dich selbst schreiben.');
      }
      try {
        stufen.zugriff(ueberBenutzerId, stufeId);
      } catch {
        throw new KernFehler('ZIEL_NICHT_GEFUNDEN', 404, 'Diese Person ist kein Mitglied der Stufe.');
      }
      return { ueberBenutzerId, ueberLehrerId: null, ueberName: '' };
    }

    if (typ === 'kommentar') {
      throw new KernFehler('ZIEL_FEHLT', 400, 'Bitte wähle aus, über wen der Kommentar geht.');
    }
    const name = textFeldPruefen(ueberName, MAX_NAME, 'Name');
    // Bei Fotos ist die Zuordnung freiwillig – ein Gruppenbild gehört zu niemandem
    if (!name && typ === 'foto') return { ueberBenutzerId: null, ueberLehrerId: null, ueberName: '' };
    if (!name) throw new KernFehler('ZIEL_FEHLT', 400, 'Bitte gib an, von wem das Zitat stammt.');
    return { ueberBenutzerId: null, ueberLehrerId: null, ueberName: name };
  }

  // ---------- Darstellung ----------

  // Ohne Autor: so sehen Betroffene und die Redaktion einen Beitrag normalerweise
  const beitragOhneAutor = (b) => ({
    id: b.id,
    typ: b.typ,
    text: b.text,
    ueber: b.ueber_benutzername ?? b.lehrer_name ?? b.ueber_name,
    ueberBenutzerId: b.ueber_benutzer_id,
    ueberLehrerId: b.ueber_lehrer_id ?? null,
    status: b.status,
    dateiTyp: b.datei_typ || null,
    dateiGroesse: b.datei_groesse || null,
    meldegrund: b.meldegrund || null,
    gemeldetAm: b.gemeldet_am,
    erstelltAm: b.erstellt_am,
    geaendertAm: b.geaendert_am,
  });

  // Mit Autor: nur für gemeldete Beiträge, damit die Redaktion handeln kann
  const beitragMitAutor = (b) => ({ ...beitragOhneAutor(b), autor: b.autor ?? null });

  // ---------- Übersicht ----------

  function uebersicht(akteurId, stufeId) {
    const z = stufen.zugriff(akteurId, stufeId);
    const redaktion = istRedaktion(z);
    const fragen = q.fragen.all(stufeId);
    const eigeneAntworten = q.antwortenVon.all(akteurId)
      .filter((a) => fragen.some((f) => f.id === a.frage_id && a.text !== ''));

    const zaehlung = { kommentar: 0, zitat: 0, foto: 0, gemeldet: 0 };
    for (const zeile of q.zaehlung.all(stufeId)) {
      if (zeile.status === 'entfernt') continue;
      zaehlung[zeile.typ] += zeile.anzahl;
      if (zeile.status === 'gemeldet') zaehlung.gemeldet += zeile.anzahl;
    }

    const umfragen = q.umfragen.all(stufeId);
    const offeneUmfragen = umfragen.filter((u) => !u.geschlossen);
    const meineOffenen = offeneUmfragen.filter((u) => !q.meineStimme.get(u.id, akteurId)).length;

    return {
      phase: phase(stufeId),
      maxProZiel: maxProZiel(stufeId),
      istRedaktion: redaktion,
      istLeitung: z.rollen[MODUL] === 'leitung',
      anzahlFragen: fragen.length,
      meineAntworten: eigeneAntworten.length,
      ueberMich: q.beitraegeUeber.all(stufeId, akteurId).length,
      ungelesenGemeldet: z.rollen[MODUL] === 'leitung' ? zaehlung.gemeldet : null,
      anzahlKommentare: zaehlung.kommentar,
      anzahlZitate: zaehlung.zitat,
      anzahlFotos: zaehlung.foto,
      offeneUmfragen: meineOffenen,
      anzahlUmfragen: umfragen.length,
    };
  }

  function phaseSetzen(akteurId, stufeId, neuePhase) {
    darfLeiten(akteurId, stufeId);
    if (!PHASEN.includes(neuePhase)) {
      throw new KernFehler('PHASE_UNGUELTIG', 400, 'Unbekannte Phase.');
    }
    const alt = phase(stufeId);
    if (alt === neuePhase) return { phase: alt, geaendert: false };
    return transaktion(db, () => {
      q.phaseSetzen.run(stufeId, neuePhase, iso());
      stufen.protokollieren(stufeId, MODUL, 'phase_geaendert', akteurId, null, { von: alt, zu: neuePhase });
      return { phase: neuePhase, geaendert: true };
    });
  }

  // 0 = unbegrenzt
  function maxProZielSetzen(akteurId, stufeId, wert) {
    darfLeiten(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    if (!Number.isSafeInteger(wert) || wert < 0 || wert > OBERGRENZE_PRO_ZIEL) {
      throw new KernFehler('GRENZE_UNGUELTIG', 400,
        `Die Grenze muss zwischen 0 (unbegrenzt) und ${OBERGRENZE_PRO_ZIEL} liegen.`);
    }
    const alt = maxProZiel(stufeId);
    if (alt === wert) return { maxProZiel: wert, geaendert: false };
    return transaktion(db, () => {
      q.maxProZielSetzen.run(stufeId, wert, iso());
      stufen.protokollieren(stufeId, MODUL, 'grenze_geaendert', akteurId, null, { von: alt, zu: wert });
      return { maxProZiel: wert, geaendert: true };
    });
  }

  // ---------- Steckbriefe ----------

  const frageNachAussen = (f) => ({ id: f.id, text: f.text, typ: f.typ, position: f.position });

  function frageAnlegen(akteurId, stufeId, { text, typ = 'kurz', position } = {}) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    const frageText = textFeldPruefen(text, MAX_FRAGE, 'Frage');
    if (!frageText) throw new KernFehler('FRAGE_LEER', 400, 'Die Frage darf nicht leer sein.');
    if (typ !== 'kurz' && typ !== 'lang') {
      throw new KernFehler('TYP_UNGUELTIG', 400, 'Typ muss "kurz" oder "lang" sein.');
    }
    if (q.frageAnzahl.get(stufeId).anzahl >= MAX_FRAGEN) {
      throw new KernFehler('ZU_VIELE_FRAGEN', 409, `Mehr als ${MAX_FRAGEN} Fragen sind nicht sinnvoll auszufüllen.`);
    }
    const pos = Number.isSafeInteger(position) ? position : q.frageAnzahl.get(stufeId).anzahl;
    const id = Number(q.frageEinfuegen.run(stufeId, frageText, typ, pos, iso()).lastInsertRowid);
    return { frage: frageNachAussen(q.frage.get(id, stufeId)) };
  }

  function frageAendern(akteurId, stufeId, frageId, { text, typ, position } = {}) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(frageId, 'Frage-ID');
    const alt = q.frage.get(frageId, stufeId);
    if (!alt) throw new KernFehler('FRAGE_NICHT_GEFUNDEN', 404, 'Diese Frage gibt es nicht.');
    const neu = {
      text: text === undefined ? alt.text : textFeldPruefen(text, MAX_FRAGE, 'Frage'),
      typ: typ === undefined ? alt.typ : typ,
      position: Number.isSafeInteger(position) ? position : alt.position,
    };
    if (!neu.text) throw new KernFehler('FRAGE_LEER', 400, 'Die Frage darf nicht leer sein.');
    if (neu.typ !== 'kurz' && neu.typ !== 'lang') {
      throw new KernFehler('TYP_UNGUELTIG', 400, 'Typ muss "kurz" oder "lang" sein.');
    }
    q.frageAendern.run(neu.text, neu.typ, neu.position, frageId);
    return { frage: frageNachAussen(q.frage.get(frageId, stufeId)) };
  }

  // Löscht die Frage samt aller Antworten – deshalb mit Warnung in der Oberfläche
  function frageLoeschen(akteurId, stufeId, frageId) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(frageId, 'Frage-ID');
    const alt = q.frage.get(frageId, stufeId);
    if (!alt) throw new KernFehler('FRAGE_NICHT_GEFUNDEN', 404, 'Diese Frage gibt es nicht.');
    return transaktion(db, () => {
      q.frageLoeschen.run(frageId);
      stufen.protokollieren(stufeId, MODUL, 'frage_geloescht', akteurId, null, { text: alt.text });
      return { geloescht: true };
    });
  }

  function fragen(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    return { fragen: q.fragen.all(stufeId).map(frageNachAussen) };
  }

  function steckbrief(akteurId, stufeId, benutzerId) {
    stufen.zugriff(akteurId, stufeId);
    idPruefen(benutzerId, 'Mitglieds-ID');
    if (benutzerId !== akteurId) {
      try {
        stufen.zugriff(benutzerId, stufeId);
      } catch {
        throw new KernFehler('ZIEL_NICHT_GEFUNDEN', 404, 'Diese Person ist kein Mitglied der Stufe.');
      }
    }
    const antworten = new Map(q.antwortenVon.all(benutzerId).map((a) => [a.frage_id, a.text]));
    const portraet = q.portraetVon.get(stufeId, benutzerId);
    return {
      benutzerId,
      eigener: benutzerId === akteurId,
      portraetId: portraet?.id ?? null,
      antworten: q.fragen.all(stufeId).map((f) => ({
        ...frageNachAussen(f),
        antwort: antworten.get(f.id) ?? '',
      })),
    };
  }

  function antwortSpeichern(akteurId, stufeId, frageId, text) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);
    idPruefen(frageId, 'Frage-ID');
    const frage = q.frage.get(frageId, stufeId);
    if (!frage) throw new KernFehler('FRAGE_NICHT_GEFUNDEN', 404, 'Diese Frage gibt es nicht.');

    const maximum = frage.typ === 'lang' ? MAX_ANTWORT_LANG : MAX_ANTWORT_KURZ;
    const antwort = textFeldPruefen(text, maximum, 'Antwort');
    if (antwort === '') q.antwortLoeschen.run(frageId, akteurId);
    else q.antwortSetzen.run(frageId, akteurId, antwort, iso());
    return { frageId, antwort };
  }

  // Wer hat seinen Steckbrief schon ausgefüllt? Für die Redaktion zum Nachhaken.
  function steckbriefStand(akteurId, stufeId) {
    darfModerieren(akteurId, stufeId);
    const anzahlFragen = q.frageAnzahl.get(stufeId).anzahl;
    const ausgefuellt = new Map(q.ausgefuellt.all(stufeId).map((z) => [z.benutzer_id, z.anzahl]));
    return {
      anzahlFragen,
      mitglieder: stufen.mitgliederNamen(akteurId, stufeId).mitglieder
        .map((m) => ({ ...m, beantwortet: ausgefuellt.get(m.benutzerId) ?? 0 })),
    };
  }

  // ---------- Lehrkräfte ----------

  const lehrerNachAussen = (l) => ({ id: l.id, name: l.name, fach: l.fach });

  function lehrer(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    return { lehrer: q.lehrer.all(stufeId).map(lehrerNachAussen) };
  }

  function lehrerNamePruefen(eingabe) {
    const name = textFeldPruefen(eingabe, MAX_NAME, 'Name');
    if (!name) throw new KernFehler('NAME_LEER', 400, 'Der Name darf nicht leer sein.');
    return name;
  }

  function lehrerAnlegen(akteurId, stufeId, { name, fach } = {}) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    const geprueft = lehrerNamePruefen(name);
    const fachText = textFeldPruefen(fach, MAX_NAME, 'Fach');
    if (q.lehrerAnzahl.get(stufeId).anzahl >= MAX_LEHRER) {
      throw new KernFehler('ZU_VIELE_LEHRER', 409, `Mehr als ${MAX_LEHRER} Lehrkräfte gehen nicht.`);
    }
    // Doppelte Namen führen zu doppelten Ranglisten – deshalb abfangen
    if (q.lehrerGleich.get(stufeId, geprueft, 0)) {
      throw new KernFehler('LEHRER_VORHANDEN', 409, `„${geprueft}“ steht schon in der Liste.`);
    }
    const id = Number(q.lehrerEinfuegen.run(stufeId, geprueft, fachText, iso()).lastInsertRowid);
    return { lehrer: lehrerNachAussen(q.lehrerEiner.get(id, stufeId)) };
  }

  function lehrerAendern(akteurId, stufeId, lehrerId, { name, fach } = {}) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(lehrerId, 'Lehrkraft-ID');
    const alt = q.lehrerEiner.get(lehrerId, stufeId);
    if (!alt) throw new KernFehler('LEHRER_NICHT_GEFUNDEN', 404, 'Diese Lehrkraft gibt es nicht.');
    const neuerName = name === undefined ? alt.name : lehrerNamePruefen(name);
    const neuesFach = fach === undefined ? alt.fach : textFeldPruefen(fach, MAX_NAME, 'Fach');
    if (q.lehrerGleich.get(stufeId, neuerName, lehrerId)) {
      throw new KernFehler('LEHRER_VORHANDEN', 409, `„${neuerName}“ steht schon in der Liste.`);
    }
    q.lehrerAendern.run(neuerName, neuesFach, lehrerId);
    return { lehrer: lehrerNachAussen(q.lehrerEiner.get(lehrerId, stufeId)) };
  }

  function lehrerLoeschen(akteurId, stufeId, lehrerId) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(lehrerId, 'Lehrkraft-ID');
    const alt = q.lehrerEiner.get(lehrerId, stufeId);
    if (!alt) throw new KernFehler('LEHRER_NICHT_GEFUNDEN', 404, 'Diese Lehrkraft gibt es nicht.');
    return transaktion(db, () => {
      // Zitate bleiben erhalten und behalten den Namen als freien Text
      q.lehrerNameSichern.run(alt.name, lehrerId);
      q.lehrerLoeschen.run(lehrerId);
      stufen.protokollieren(stufeId, MODUL, 'lehrer_geloescht', akteurId, null, { name: alt.name });
      return { geloescht: true };
    });
  }

  // ---------- Kommentare und Zitate ----------

  function beitragAnlegen(akteurId, stufeId, { typ, ueberBenutzerId, ueberLehrerId, ueberName, text } = {}) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);
    if (!BEITRAGS_TYPEN.includes(typ)) {
      throw new KernFehler('TYP_UNGUELTIG', 400, 'Typ muss "kommentar" oder "zitat" sein.');
    }
    if (typ === 'foto') {
      throw new KernFehler('FOTO_ANDERS', 400, 'Fotos werden über die Foto-Funktion hochgeladen.');
    }
    const inhalt = textFeldPruefen(text, MAX_BEITRAG, 'Text');
    if (!inhalt) throw new KernFehler('TEXT_LEER', 400, 'Der Text darf nicht leer sein.');

    const ziel = zielPruefen(stufeId, akteurId, { ueberBenutzerId, ueberLehrerId, ueberName, typ });

    if (q.anzahlGesamt.get(stufeId, akteurId).anzahl >= MAX_BEITRAEGE_GESAMT) {
      throw new KernFehler('ZU_VIELE_BEITRAEGE', 409, 'Du hast schon sehr viele Beiträge geschrieben.');
    }
    const grenze = maxProZiel(stufeId);
    if (grenze > 0) {
      const schonDa = q.anzahlProZiel.get(
        stufeId, akteurId, typ, ziel.ueberBenutzerId, ziel.ueberLehrerId, ziel.ueberName).anzahl;
      if (schonDa >= grenze) {
        throw new KernFehler('ZU_VIELE_PRO_PERSON', 409,
          `Die Redaktion erlaubt höchstens ${grenze} Beiträge dieser Art über dieselbe Person.`);
      }
    }

    const id = Number(q.beitragEinfuegen.run(
      stufeId, typ, ziel.ueberBenutzerId, ziel.ueberLehrerId, ziel.ueberName, akteurId, inhalt, iso()).lastInsertRowid);
    return { beitrag: beitragOhneAutor(q.beitragMitNamen.get(id, stufeId)) };
  }

  function meineBeitraege(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    return { beitraege: q.beitraegeVon.all(stufeId, akteurId).map(beitragOhneAutor) };
  }

  // Eigene Beiträge darf man ändern und löschen, solange gesammelt wird
  function beitragAendern(akteurId, stufeId, beitragId, { text } = {}) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);
    idPruefen(beitragId, 'Beitrags-ID');
    const alt = q.beitrag.get(beitragId, stufeId);
    if (!alt || alt.autor_id !== akteurId) {
      throw new KernFehler('BEITRAG_NICHT_GEFUNDEN', 404, 'Diesen Beitrag gibt es nicht.');
    }
    if (alt.status === 'gemeldet') {
      throw new KernFehler('BEITRAG_GEMELDET', 409, 'Dieser Beitrag wurde gemeldet und wird gerade von der Redaktion geprüft.');
    }
    const inhalt = textFeldPruefen(text, MAX_BEITRAG, 'Text');
    if (!inhalt && alt.typ !== 'foto') throw new KernFehler('TEXT_LEER', 400, 'Der Text darf nicht leer sein.');
    q.beitragTextAendern.run(inhalt, iso(), beitragId);
    return { beitrag: beitragOhneAutor(q.beitragMitNamen.get(beitragId, stufeId)) };
  }

  function beitragZurueckziehen(akteurId, stufeId, beitragId) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);
    idPruefen(beitragId, 'Beitrags-ID');
    const alt = q.beitrag.get(beitragId, stufeId);
    if (!alt || alt.autor_id !== akteurId) {
      throw new KernFehler('BEITRAG_NICHT_GEFUNDEN', 404, 'Diesen Beitrag gibt es nicht.');
    }
    // Gemeldete Beiträge bleiben stehen, sonst könnte man Spuren verwischen
    if (alt.status === 'gemeldet') {
      throw new KernFehler('BEITRAG_GEMELDET', 409, 'Dieser Beitrag wurde gemeldet und wird gerade von der Redaktion geprüft.');
    }
    q.beitragEntfernen.run(beitragId);
    dateiLoeschen(alt);
    return { geloescht: true };
  }

  // Was andere über mich geschrieben haben – ohne Namen der Autoren
  function ueberMich(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    return { beitraege: q.beitraegeUeber.all(stufeId, akteurId).map(beitragOhneAutor) };
  }

  function melden(akteurId, stufeId, beitragId, grund) {
    stufen.zugriff(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(beitragId, 'Beitrags-ID');
    const beitrag = q.beitrag.get(beitragId, stufeId);
    if (!beitrag || beitrag.status === 'entfernt' || beitrag.ueber_benutzer_id !== akteurId) {
      throw new KernFehler('BEITRAG_NICHT_GEFUNDEN', 404, 'Diesen Beitrag gibt es nicht.');
    }
    if (beitrag.status === 'gemeldet') {
      throw new KernFehler('SCHON_GEMELDET', 409, 'Diesen Beitrag hast du bereits gemeldet.');
    }
    const text = textFeldPruefen(grund, MAX_MELDEGRUND, 'Begründung');
    return transaktion(db, () => {
      q.beitragMelden.run(text, iso(), beitragId);
      stufen.protokollieren(stufeId, MODUL, 'beitrag_gemeldet', akteurId, null, { beitragId, typ: beitrag.typ });
      return { gemeldet: true };
    });
  }

  function meldungen(akteurId, stufeId) {
    darfLeiten(akteurId, stufeId);
    return { meldungen: q.gemeldete.all(stufeId).map(beitragMitAutor) };
  }

  // entscheidung: 'entfernen' (kommt nicht in die Zeitung) oder 'behalten'
  function meldungEntscheiden(akteurId, stufeId, beitragId, entscheidung) {
    darfLeiten(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(beitragId, 'Beitrags-ID');
    if (entscheidung !== 'entfernen' && entscheidung !== 'behalten') {
      throw new KernFehler('ENTSCHEIDUNG_UNGUELTIG', 400, 'Entscheidung muss "entfernen" oder "behalten" sein.');
    }
    const beitrag = q.beitrag.get(beitragId, stufeId);
    if (!beitrag || beitrag.status !== 'gemeldet') {
      throw new KernFehler('MELDUNG_NICHT_GEFUNDEN', 404, 'Für diesen Beitrag liegt keine Meldung vor.');
    }
    return transaktion(db, () => {
      q.beitragEntscheiden.run(entscheidung === 'entfernen' ? 'entfernt' : 'neu', akteurId, iso(), beitragId);
      if (entscheidung === 'entfernen') dateiLoeschen(beitrag);
      stufen.protokollieren(stufeId, MODUL, 'meldung_entschieden', akteurId, null,
        { beitragId, typ: beitrag.typ, entscheidung });
      return { entscheidung };
    });
  }

  // Die Redaktion kann auch ohne Meldung etwas entfernen
  function beitragEntfernen(akteurId, stufeId, beitragId) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(beitragId, 'Beitrags-ID');
    const beitrag = q.beitrag.get(beitragId, stufeId);
    if (!beitrag || beitrag.status === 'entfernt') {
      throw new KernFehler('BEITRAG_NICHT_GEFUNDEN', 404, 'Diesen Beitrag gibt es nicht.');
    }
    return transaktion(db, () => {
      q.beitragEntscheiden.run('entfernt', akteurId, iso(), beitragId);
      dateiLoeschen(beitrag);
      stufen.protokollieren(stufeId, MODUL, 'beitrag_entfernt', akteurId, null, { beitragId, typ: beitrag.typ });
      return { entfernt: true };
    });
  }

  // Alles für den Druck, nach Person sortiert – auch hier ohne Autoren
  function sammlung(akteurId, stufeId, typ) {
    darfModerieren(akteurId, stufeId);
    if (!BEITRAGS_TYPEN.includes(typ)) {
      throw new KernFehler('TYP_UNGUELTIG', 400, 'Typ muss "kommentar" oder "zitat" sein.');
    }
    return { beitraege: q.beitraegeAlle.all(stufeId, typ).map(beitragOhneAutor) };
  }

  // ---------- Fotos ----------

  function stufenOrdner(stufeId) {
    if (!fotoOrdner) {
      throw new KernFehler('FOTOS_AUS', 500, 'Für Fotos ist auf diesem Server kein Speicherort eingerichtet.');
    }
    const ordner = join(fotoOrdner, String(stufeId));
    mkdirSync(ordner, { recursive: true });
    return ordner;
  }

  // Beim endgültigen Entfernen soll das Bild auch wirklich von der Platte verschwinden
  function dateiLoeschen(beitrag) {
    // Gilt für Fotos und Porträts: entscheidend ist, dass eine Datei dranhängt
    if (!fotoOrdner || !dateinameGueltig(beitrag.datei_name)) return;
    rmSync(join(fotoOrdner, String(beitrag.stufe_id), beitrag.datei_name), { force: true });
  }

  function fotoHochladen(akteurId, stufeId, { daten, beschreibung, ueberBenutzerId, ueberLehrerId, ueberName } = {}) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);

    if (!Buffer.isBuffer(daten) || daten.length === 0) {
      throw new KernFehler('DATEI_FEHLT', 400, 'Es ist keine Bilddatei angekommen.');
    }
    if (daten.length > MAX_FOTO_BYTES) {
      throw new KernFehler('DATEI_ZU_GROSS', 413,
        `Das Bild ist zu groß (höchstens ${Math.round(MAX_FOTO_BYTES / 1024 / 1024)} MB).`);
    }
    const format = formatErkennen(daten);
    if (!format) {
      throw new KernFehler('FORMAT_UNGUELTIG', 415, 'Das ist keine Bilddatei. Erlaubt sind JPEG, PNG, WebP und HEIC.');
    }
    if (q.fotoAnzahl.get(stufeId).anzahl >= MAX_FOTOS_PRO_STUFE) {
      throw new KernFehler('ZU_VIELE_FOTOS', 409,
        `Mehr als ${MAX_FOTOS_PRO_STUFE} Fotos passen nicht in eine Abizeitung.`);
    }

    const unterschrift = textFeldPruefen(beschreibung, MAX_BEITRAG, 'Bildunterschrift');
    const ziel = zielPruefen(stufeId, akteurId, { ueberBenutzerId, ueberLehrerId, ueberName, typ: 'foto' });

    const ordner = stufenOrdner(stufeId);
    const dateiname = dateinameErzeugen(format.endung);
    writeFileSync(join(ordner, dateiname), daten);

    try {
      const id = Number(q.fotoEinfuegen.run(
        stufeId, ziel.ueberBenutzerId, ziel.ueberLehrerId, ziel.ueberName, akteurId, unterschrift, iso(),
        dateiname, format.typ, daten.length).lastInsertRowid);
      return { beitrag: beitragOhneAutor(q.beitragMitNamen.get(id, stufeId)) };
    } catch (fehler) {
      // Kein verwaistes Bild zurücklassen, wenn der Eintrag scheitert
      rmSync(join(ordner, dateiname), { force: true });
      throw fehler;
    }
  }

  /**
   * Porträt für den eigenen Steckbrief. Jede Person hat höchstens eines und
   * lädt nur ihr eigenes hoch; ein neues ersetzt das alte samt Datei.
   */
  function portraetHochladen(akteurId, stufeId, { daten } = {}) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);

    if (!Buffer.isBuffer(daten) || daten.length === 0) {
      throw new KernFehler('DATEI_FEHLT', 400, 'Es ist keine Bilddatei angekommen.');
    }
    if (daten.length > MAX_FOTO_BYTES) {
      throw new KernFehler('DATEI_ZU_GROSS', 413,
        `Das Bild ist zu groß (höchstens ${Math.round(MAX_FOTO_BYTES / 1024 / 1024)} MB).`);
    }
    const format = formatErkennen(daten);
    if (!format) {
      throw new KernFehler('FORMAT_UNGUELTIG', 415, 'Das ist keine Bilddatei. Erlaubt sind JPEG, PNG, WebP und HEIC.');
    }

    const ordner = stufenOrdner(stufeId);
    const dateiname = dateinameErzeugen(format.endung);
    writeFileSync(join(ordner, dateiname), daten);

    try {
      return transaktion(db, () => {
        const alt = q.portraetVon.get(stufeId, akteurId);
        if (alt) {
          q.beitragEntfernen.run(alt.id);
          dateiLoeschen(alt);
        }
        const id = Number(db.prepare(`
          INSERT INTO abi_beitraege
            (stufe_id, typ, ueber_benutzer_id, autor_id, text, erstellt_am, datei_name, datei_typ, datei_groesse)
          VALUES (?, 'portraet', ?, ?, '', ?, ?, ?, ?)`)
          .run(stufeId, akteurId, akteurId, iso(), dateiname, format.typ, daten.length).lastInsertRowid);
        return { portraet: { id, dateiTyp: format.typ, dateiGroesse: daten.length } };
      });
    } catch (fehler) {
      rmSync(join(ordner, dateiname), { force: true });
      throw fehler;
    }
  }

  function portraetLoeschen(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);
    const alt = q.portraetVon.get(stufeId, akteurId);
    if (!alt) throw new KernFehler('KEIN_PORTRAET', 404, 'Du hast kein Porträt hinterlegt.');
    return transaktion(db, () => {
      q.beitragEntfernen.run(alt.id);
      dateiLoeschen(alt);
      return { geloescht: true };
    });
  }

  // Liefert den Pfad zur Datei – die Weitergabe an den Browser macht die Web-Schicht
  function fotoDatei(akteurId, stufeId, beitragId) {
    stufen.zugriff(akteurId, stufeId);
    idPruefen(beitragId, 'Beitrags-ID');
    const beitrag = q.beitrag.get(beitragId, stufeId);
    const erlaubt = beitrag && (beitrag.typ === 'foto' || beitrag.typ === 'portraet');
    if (!erlaubt || beitrag.status === 'entfernt' || !dateinameGueltig(beitrag.datei_name)) {
      throw new KernFehler('FOTO_NICHT_GEFUNDEN', 404, 'Dieses Foto gibt es nicht.');
    }
    const pfad = resolve(join(stufenOrdner(stufeId), beitrag.datei_name));
    if (!existsSync(pfad)) {
      throw new KernFehler('FOTO_NICHT_GEFUNDEN', 404, 'Die Bilddatei fehlt auf dem Server.');
    }
    return { pfad, typ: beitrag.datei_typ, groesse: beitrag.datei_groesse };
  }

  // Alle Fotos der Stufe, neueste zuerst – für die Galerie
  function fotos(akteurId, stufeId) {
    stufen.zugriff(akteurId, stufeId);
    return { fotos: q.beitraegeAlle.all(stufeId, 'foto').map(beitragOhneAutor) };
  }

  // ---------- Umfragen und Rankings ----------

  function umfrageNachAussen(u, akteurId, redaktion) {
    const meine = q.meineStimme.get(u.id, akteurId);
    return {
      id: u.id,
      frage: u.frage,
      typ: u.typ,
      geschlossen: u.geschlossen === 1,
      optionen: u.typ === 'option' ? q.optionen.all(u.id).map((o) => ({ id: o.id, text: o.text })) : [],
      meineStimme: meine
        ? { zielBenutzerId: meine.ziel_benutzer_id, zielLehrerId: meine.ziel_lehrer_id, optionId: meine.option_id }
        : null,
      abgegebeneStimmen: q.stimmenAnzahl.get(u.id).anzahl,
      // Ergebnisse erst, wenn die Umfrage zu ist – sonst beeinflusst der Zwischenstand die Stimmen
      ergebnis: (u.geschlossen === 1 || redaktion)
        ? ({ person: q.ergebnisPerson, lehrer: q.ergebnisLehrer, option: q.ergebnisOption }[u.typ])
          .all(u.id).map((z) => ({ name: z.name, stimmen: z.stimmen }))
        : null,
    };
  }

  function umfragen(akteurId, stufeId) {
    const z = stufen.zugriff(akteurId, stufeId);
    const redaktion = istRedaktion(z);
    return {
      phase: phase(stufeId),
      istRedaktion: redaktion,
      umfragen: q.umfragen.all(stufeId).map((u) => umfrageNachAussen(u, akteurId, redaktion)),
    };
  }

  function umfrageAnlegen(akteurId, stufeId, { frage, typ = 'person', optionen = [] } = {}) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    const text = textFeldPruefen(frage, MAX_FRAGE, 'Frage');
    if (!text) throw new KernFehler('FRAGE_LEER', 400, 'Die Frage darf nicht leer sein.');
    if (!UMFRAGE_TYPEN.includes(typ)) {
      throw new KernFehler('TYP_UNGUELTIG', 400, 'Typ muss "person" oder "option" sein.');
    }

    if (typ === 'lehrer' && q.lehrerAnzahl.get(stufeId).anzahl === 0) {
      throw new KernFehler('KEINE_LEHRER', 409,
        'Legt zuerst Lehrkräfte an, sonst gibt es bei dieser Umfrage nichts auszuwählen.');
    }

    let geprueft = [];
    if (typ === 'option') {
      if (!Array.isArray(optionen)) throw new KernFehler('OPTIONEN_UNGUELTIG', 400, 'Optionen müssen eine Liste sein.');
      geprueft = optionen.map((o) => textFeldPruefen(o, MAX_NAME, 'Antwortmöglichkeit')).filter(Boolean);
      if (geprueft.length < 2) {
        throw new KernFehler('ZU_WENIG_OPTIONEN', 400, 'Es braucht mindestens zwei Antwortmöglichkeiten.');
      }
      if (geprueft.length > MAX_OPTIONEN) {
        throw new KernFehler('ZU_VIELE_OPTIONEN', 400, `Höchstens ${MAX_OPTIONEN} Antwortmöglichkeiten.`);
      }
    }

    return transaktion(db, () => {
      const id = Number(q.umfrageEinfuegen.run(stufeId, text, typ, akteurId, iso()).lastInsertRowid);
      geprueft.forEach((o, i) => q.optionEinfuegen.run(id, o, i));
      stufen.protokollieren(stufeId, MODUL, 'umfrage_angelegt', akteurId, null, { umfrageId: id, frage: text });
      return { umfrage: umfrageNachAussen(q.umfrage.get(id, stufeId), akteurId, true) };
    });
  }

  function umfrageSchliessen(akteurId, stufeId, umfrageId, geschlossen = true) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(umfrageId, 'Umfrage-ID');
    const umfrage = q.umfrage.get(umfrageId, stufeId);
    if (!umfrage) throw new KernFehler('UMFRAGE_NICHT_GEFUNDEN', 404, 'Diese Umfrage gibt es nicht.');
    if (typeof geschlossen !== 'boolean') {
      throw new KernFehler('EINGABE_UNGUELTIG', 400, 'geschlossen muss true oder false sein.');
    }
    return transaktion(db, () => {
      q.umfrageSchliessen.run(geschlossen ? 1 : 0, umfrageId);
      stufen.protokollieren(stufeId, MODUL, geschlossen ? 'umfrage_geschlossen' : 'umfrage_geoeffnet', akteurId, null,
        { umfrageId, frage: umfrage.frage });
      return { geschlossen };
    });
  }

  function umfrageLoeschen(akteurId, stufeId, umfrageId) {
    darfModerieren(akteurId, stufeId);
    nichtAbgeschlossen(stufeId);
    idPruefen(umfrageId, 'Umfrage-ID');
    const umfrage = q.umfrage.get(umfrageId, stufeId);
    if (!umfrage) throw new KernFehler('UMFRAGE_NICHT_GEFUNDEN', 404, 'Diese Umfrage gibt es nicht.');
    return transaktion(db, () => {
      q.umfrageLoeschen.run(umfrageId);
      stufen.protokollieren(stufeId, MODUL, 'umfrage_geloescht', akteurId, null, { frage: umfrage.frage });
      return { geloescht: true };
    });
  }

  function stimmen(akteurId, stufeId, umfrageId, { zielBenutzerId, zielLehrerId, optionId } = {}) {
    stufen.zugriff(akteurId, stufeId);
    sammelphasePruefen(stufeId);
    idPruefen(umfrageId, 'Umfrage-ID');
    const umfrage = q.umfrage.get(umfrageId, stufeId);
    if (!umfrage) throw new KernFehler('UMFRAGE_NICHT_GEFUNDEN', 404, 'Diese Umfrage gibt es nicht.');
    if (umfrage.geschlossen) {
      throw new KernFehler('UMFRAGE_GESCHLOSSEN', 409, 'Diese Umfrage ist schon geschlossen.');
    }

    let ziel = null;
    let zielLehrer = null;
    let option = null;
    if (umfrage.typ === 'person') {
      idPruefen(zielBenutzerId, 'Mitglieds-ID');
      try {
        stufen.zugriff(zielBenutzerId, stufeId);
      } catch {
        throw new KernFehler('ZIEL_NICHT_GEFUNDEN', 404, 'Diese Person ist kein Mitglied der Stufe.');
      }
      ziel = zielBenutzerId;
    } else if (umfrage.typ === 'lehrer') {
      idPruefen(zielLehrerId, 'Lehrkraft-ID');
      if (!q.lehrerEiner.get(zielLehrerId, stufeId)) {
        throw new KernFehler('LEHRER_NICHT_GEFUNDEN', 404, 'Diese Lehrkraft gibt es nicht.');
      }
      zielLehrer = zielLehrerId;
    } else {
      idPruefen(optionId, 'Options-ID');
      if (!q.option.get(optionId, umfrageId)) {
        throw new KernFehler('OPTION_NICHT_GEFUNDEN', 404, 'Diese Antwortmöglichkeit gibt es nicht.');
      }
      option = optionId;
    }

    q.stimmeSetzen.run(umfrageId, akteurId, ziel, zielLehrer, option, iso());
    return { umfrage: umfrageNachAussen(q.umfrage.get(umfrageId, stufeId), akteurId, false) };
  }

  return {
    uebersicht, phaseSetzen, maxProZielSetzen,
    fragen, frageAnlegen, frageAendern, frageLoeschen, steckbrief, antwortSpeichern, steckbriefStand,
    lehrer, lehrerAnlegen, lehrerAendern, lehrerLoeschen,
    beitragAnlegen, meineBeitraege, beitragAendern, beitragZurueckziehen, ueberMich,
    melden, meldungen, meldungEntscheiden, beitragEntfernen, sammlung,
    fotoHochladen, fotoDatei, fotos, portraetHochladen, portraetLoeschen,
    umfragen, umfrageAnlegen, umfrageSchliessen, umfrageLoeschen, stimmen,
  };
}
