import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS benutzer (
  id            INTEGER PRIMARY KEY,
  benutzername  TEXT NOT NULL,
  schluessel    TEXT NOT NULL UNIQUE,      -- kleingeschriebener Name, für eindeutige Vergleiche
  passwort_hash TEXT,                      -- NULL = Konto ohne Passwort
  erstellt_am   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sitzungen (
  id          INTEGER PRIMARY KEY,
  benutzer_id INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,        -- nur der Hash, nie der Token selbst
  erstellt_am TEXT NOT NULL,
  zuletzt_am  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sitzungen_benutzer ON sitzungen(benutzer_id);

CREATE TABLE IF NOT EXISTS stufen (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  beitrittscode TEXT NOT NULL UNIQUE,
  erstellt_von  INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  erstellt_am   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mitgliedschaften (
  id             INTEGER PRIMARY KEY,
  stufe_id       INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  benutzer_id    INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  ist_admin      INTEGER NOT NULL DEFAULT 0,
  gesperrt       INTEGER NOT NULL DEFAULT 0,
  beigetreten_am TEXT NOT NULL,
  UNIQUE (stufe_id, benutzer_id)
);
CREATE INDEX IF NOT EXISTS idx_mitgliedschaften_benutzer ON mitgliedschaften(benutzer_id);

-- Keine Zeile = einfaches Mitglied in diesem Bereich.
-- vorlaeufig = 1: die Leitung, die der Gründer bis zur ersten echten Ernennung hält.
CREATE TABLE IF NOT EXISTS rollen (
  mitgliedschaft_id INTEGER NOT NULL REFERENCES mitgliedschaften(id) ON DELETE CASCADE,
  modul             TEXT NOT NULL,
  rolle             TEXT NOT NULL,
  vorlaeufig        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (mitgliedschaft_id, modul)
);

-- Beförderungen laufen über Vorschläge, die die betroffene Person annehmen muss.
-- modul 'stufe' mit rolle 'admin' ist der Vorschlag, Stufen-Admin zu werden.
CREATE TABLE IF NOT EXISTS rollen_vorschlaege (
  id                INTEGER PRIMARY KEY,
  stufe_id          INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  modul             TEXT NOT NULL,
  benutzer_id       INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  rolle             TEXT NOT NULL,
  vorgeschlagen_von INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  erstellt_am       TEXT NOT NULL,
  gueltig_bis       TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'offen',
  entschieden_am    TEXT
);
CREATE INDEX IF NOT EXISTS idx_vorschlaege_offen ON rollen_vorschlaege(stufe_id, status, benutzer_id);

-- Merkt sich einmalige Umstellungen an vorhandenen Daten
CREATE TABLE IF NOT EXISTS intern (
  schluessel TEXT PRIMARY KEY,
  wert       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reset_codes (
  id            INTEGER PRIMARY KEY,
  stufe_id      INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  benutzer_id   INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  code_hash     TEXT NOT NULL UNIQUE,
  erstellt_von  INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  gueltig_bis   TEXT NOT NULL,
  eingeloest_am TEXT
);

CREATE TABLE IF NOT EXISTS finanz_einstellungen (
  stufe_id         INTEGER PRIMARY KEY REFERENCES stufen(id) ON DELETE CASCADE,
  ziel_cent        INTEGER NOT NULL DEFAULT 0,
  start_bar_cent   INTEGER NOT NULL DEFAULT 0,
  start_konto_cent INTEGER NOT NULL DEFAULT 0,
  geaendert_am     TEXT NOT NULL
);

-- Beträge immer in Cent (ganze Zahlen), nie als Kommazahl – sonst entstehen Rundungsfehler.
-- art: 'einnahme' | 'ausgabe' | 'umbuchung'
-- topf: bei Einnahme/Ausgabe der betroffene Topf, bei Umbuchung der Topf, AUS dem das Geld geht.
CREATE TABLE IF NOT EXISTS buchungen (
  id            INTEGER PRIMARY KEY,
  stufe_id      INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  art           TEXT NOT NULL,
  topf          TEXT NOT NULL,
  betrag_cent   INTEGER NOT NULL,
  kategorie     TEXT NOT NULL DEFAULT '',
  beschreibung  TEXT NOT NULL DEFAULT '',
  datum         TEXT NOT NULL,               -- YYYY-MM-DD
  erfasst_von   INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  erstellt_am   TEXT NOT NULL,
  geaendert_am  TEXT,
  geloescht_am  TEXT,                        -- gesetzt = gelöscht; Zeile bleibt für das Protokoll erhalten
  geloescht_von INTEGER REFERENCES benutzer(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_buchungen_stufe ON buchungen(stufe_id, geloescht_am, datum, id);

-- ===== Abizeitung =====
-- phase: 'sammeln' (alle tragen ein) | 'pruefen' (nur noch melden und moderieren) | 'abgeschlossen' (nur lesen)
-- max_pro_ziel: wie viele Beiträge einer Art eine Person über dieselbe Person schreiben darf.
-- 0 bedeutet unbegrenzt; die Redaktion stellt das selbst ein.
CREATE TABLE IF NOT EXISTS abi_einstellungen (
  stufe_id     INTEGER PRIMARY KEY REFERENCES stufen(id) ON DELETE CASCADE,
  phase        TEXT NOT NULL DEFAULT 'sammeln',
  max_pro_ziel INTEGER NOT NULL DEFAULT 0,
  geaendert_am TEXT NOT NULL
);

-- Steckbrief-Fragen, von der Redaktion festgelegt
CREATE TABLE IF NOT EXISTS abi_fragen (
  id          INTEGER PRIMARY KEY,
  stufe_id    INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  typ         TEXT NOT NULL DEFAULT 'kurz',   -- 'kurz' | 'lang'
  position    INTEGER NOT NULL DEFAULT 0,
  erstellt_am TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_abi_fragen ON abi_fragen(stufe_id, position, id);

CREATE TABLE IF NOT EXISTS abi_antworten (
  frage_id     INTEGER NOT NULL REFERENCES abi_fragen(id) ON DELETE CASCADE,
  benutzer_id  INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  text         TEXT NOT NULL,
  geaendert_am TEXT NOT NULL,
  PRIMARY KEY (frage_id, benutzer_id)
);

-- Kommentare über Mitschüler und Zitate.
-- autor_id wird gespeichert, aber nur bei gemeldeten Beiträgen an die Redaktion gezeigt.
-- status: 'neu' | 'gemeldet' | 'entfernt'
-- Lehrkräfte legt die Redaktion an. Sie sind keine Benutzer, können also weder
-- etwas sehen noch melden – dafür lassen sich Zitate und Rankings sauber zuordnen.
CREATE TABLE IF NOT EXISTS abi_lehrer (
  id          INTEGER PRIMARY KEY,
  stufe_id    INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  fach        TEXT NOT NULL DEFAULT '',
  erstellt_am TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_abi_lehrer ON abi_lehrer(stufe_id, name);

-- Fotos liegen in derselben Tabelle wie Kommentare und Zitate (typ = 'foto'),
-- damit Melden, Moderation und Drucksammlung für alles gleich funktionieren.
-- Die Bilddatei selbst liegt unter daten/fotos/<stufe>/<datei_name>.
CREATE TABLE IF NOT EXISTS abi_beitraege (
  id                INTEGER PRIMARY KEY,
  stufe_id          INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  typ               TEXT NOT NULL,            -- 'kommentar' | 'zitat' | 'foto'
  ueber_benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE CASCADE,
  ueber_lehrer_id   INTEGER REFERENCES abi_lehrer(id) ON DELETE SET NULL,
  ueber_name        TEXT NOT NULL DEFAULT '', -- freier Name, falls weder Mitglied noch angelegte Lehrkraft
  autor_id          INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  text              TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'neu',
  meldegrund        TEXT NOT NULL DEFAULT '',
  gemeldet_am       TEXT,
  entschieden_von   INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  entschieden_am    TEXT,
  datei_name        TEXT NOT NULL DEFAULT '',
  datei_typ         TEXT NOT NULL DEFAULT '',
  datei_groesse     INTEGER NOT NULL DEFAULT 0,
  erstellt_am       TEXT NOT NULL,
  geaendert_am      TEXT
);
CREATE INDEX IF NOT EXISTS idx_abi_beitraege_ueber ON abi_beitraege(stufe_id, ueber_benutzer_id, id);
CREATE INDEX IF NOT EXISTS idx_abi_beitraege_autor ON abi_beitraege(stufe_id, autor_id, id);

-- Rankings und Umfragen. typ 'person' = für eine Person stimmen, 'option' = feste Antworten
CREATE TABLE IF NOT EXISTS abi_umfragen (
  id           INTEGER PRIMARY KEY,
  stufe_id     INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  frage        TEXT NOT NULL,
  typ          TEXT NOT NULL DEFAULT 'person',  -- 'person' | 'lehrer' | 'option'
  geschlossen  INTEGER NOT NULL DEFAULT 0,
  erstellt_von INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  erstellt_am  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS abi_optionen (
  id         INTEGER PRIMARY KEY,
  umfrage_id INTEGER NOT NULL REFERENCES abi_umfragen(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0
);

-- waehler_id verhindert doppelte Stimmen und wird nie nach außen gegeben
CREATE TABLE IF NOT EXISTS abi_stimmen (
  umfrage_id        INTEGER NOT NULL REFERENCES abi_umfragen(id) ON DELETE CASCADE,
  waehler_id        INTEGER NOT NULL REFERENCES benutzer(id) ON DELETE CASCADE,
  ziel_benutzer_id  INTEGER REFERENCES benutzer(id) ON DELETE CASCADE,
  ziel_lehrer_id    INTEGER REFERENCES abi_lehrer(id) ON DELETE CASCADE,
  option_id         INTEGER REFERENCES abi_optionen(id) ON DELETE CASCADE,
  zeit              TEXT NOT NULL,
  PRIMARY KEY (umfrage_id, waehler_id)
);

CREATE TABLE IF NOT EXISTS protokoll (
  id               INTEGER PRIMARY KEY,
  stufe_id         INTEGER NOT NULL REFERENCES stufen(id) ON DELETE CASCADE,
  modul            TEXT NOT NULL,          -- 'stufe', später 'finanzen', 'abizeitung'
  aktion           TEXT NOT NULL,
  akteur_id        INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  ziel_benutzer_id INTEGER REFERENCES benutzer(id) ON DELETE SET NULL,
  details          TEXT,                   -- JSON
  zeit             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_protokoll_stufe ON protokoll(stufe_id, modul, id);
`;

// Spalten, die nach dem ersten Start dazugekommen sind. CREATE TABLE IF NOT EXISTS
// ergänzt sie in einer vorhandenen Datenbank nicht, deshalb hier von Hand.
const NACHTRAEGLICHE_SPALTEN = [
  ['rollen', 'vorlaeufig', 'INTEGER NOT NULL DEFAULT 0'],
  ['abi_einstellungen', 'max_pro_ziel', 'INTEGER NOT NULL DEFAULT 0'],
  ['abi_beitraege', 'ueber_lehrer_id', 'INTEGER REFERENCES abi_lehrer(id) ON DELETE SET NULL'],
  ['abi_stimmen', 'ziel_lehrer_id', 'INTEGER REFERENCES abi_lehrer(id) ON DELETE CASCADE'],
  ['abi_beitraege', 'datei_name', "TEXT NOT NULL DEFAULT ''"],
  ['abi_beitraege', 'datei_typ', "TEXT NOT NULL DEFAULT ''"],
  ['abi_beitraege', 'datei_groesse', 'INTEGER NOT NULL DEFAULT 0'],
];

function spaltenNachruesten(db) {
  for (const [tabelle, spalte, definition] of NACHTRAEGLICHE_SPALTEN) {
    const vorhanden = db.prepare(`PRAGMA table_info(${tabelle})`).all().some((s) => s.name === spalte);
    if (!vorhanden) db.exec(`ALTER TABLE ${tabelle} ADD COLUMN ${spalte} ${definition}`);
  }
}

// Einmalige Umstellung: Bisher durften Admins alles. Jetzt führen Finanzleitung und
// Redaktionsleitung ihre Bereiche. Damit nach dem Update niemand ausgesperrt ist,
// bekommt in jedem Bereich ohne Leitung der älteste Admin eine vorläufige Leitung.
function rollenUmstellen(db, jetzt) {
  const schon = db.prepare("SELECT wert FROM intern WHERE schluessel = 'rollen_umstellung'").get();
  if (schon) return;

  const stufen = db.prepare('SELECT id FROM stufen').all();
  const aeltesterAdmin = db.prepare(`
    SELECT id FROM mitgliedschaften
    WHERE stufe_id = ? AND ist_admin = 1 AND gesperrt = 0
    ORDER BY beigetreten_am, id LIMIT 1`);
  const hatLeitung = db.prepare(`
    SELECT 1 FROM rollen r JOIN mitgliedschaften m ON m.id = r.mitgliedschaft_id
    WHERE m.stufe_id = ? AND r.modul = ? AND r.rolle = 'leitung' LIMIT 1`);
  const setzen = db.prepare(`
    INSERT INTO rollen (mitgliedschaft_id, modul, rolle, vorlaeufig) VALUES (?, ?, 'leitung', 1)
    ON CONFLICT (mitgliedschaft_id, modul) DO UPDATE SET rolle = 'leitung', vorlaeufig = 1`);

  for (const stufe of stufen) {
    for (const modul of ['finanzen', 'abizeitung']) {
      if (hatLeitung.get(stufe.id, modul)) continue;
      const admin = aeltesterAdmin.get(stufe.id);
      if (admin) setzen.run(admin.id, modul);
    }
  }

  db.prepare("INSERT INTO intern (schluessel, wert) VALUES ('rollen_umstellung', ?)")
    .run(jetzt().toISOString());
}

export function datenbankOeffnen(pfad = ':memory:', jetzt = () => new Date()) {
  const db = new DatabaseSync(pfad);
  db.exec('PRAGMA foreign_keys = ON;');
  if (pfad !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  spaltenNachruesten(db);
  rollenUmstellen(db, jetzt);
  return db;
}

// fn muss synchron sein – async-Arbeit (z. B. Passwort hashen) vorher erledigen.
export function transaktion(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const ergebnis = fn();
    db.exec('COMMIT');
    return ergebnis;
  } catch (fehler) {
    db.exec('ROLLBACK');
    throw fehler;
  }
}
