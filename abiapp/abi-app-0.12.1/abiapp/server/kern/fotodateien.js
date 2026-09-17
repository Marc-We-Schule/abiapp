import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { dateinameGueltig } from './bilder.js';

/**
 * Räumt Bilddateien auf, wenn Datenbankzeilen verschwinden.
 * Beim Löschen eines Kontos oder einer Stufe entfernt SQLite die Einträge selbst
 * (ON DELETE CASCADE) – die Dateien auf der Platte bleiben davon unberührt und
 * müssen vorher eingesammelt werden.
 */
export function erstelleFotoAufraeumer({ db, fotoOrdner = null }) {
  const q = {
    // Nur Bilder, die die Person zeigen: Beim Löschen des Kontos nimmt SQLite
    // genau diese Zeilen mit. Von ihr hochgeladene Bilder anderer bleiben als
    // Eintrag bestehen – ihre Dateien dürfen deshalb nicht verschwinden.
    fuerBenutzer: db.prepare(`
      SELECT stufe_id, datei_name FROM abi_beitraege
      WHERE datei_name <> '' AND ueber_benutzer_id = ?`),
    fuerStufe: db.prepare("SELECT datei_name FROM abi_beitraege WHERE stufe_id = ? AND datei_name <> ''"),
  };

  const loeschen = (stufeId, name) => {
    if (!fotoOrdner || !dateinameGueltig(name)) return 0;
    rmSync(join(fotoOrdner, String(stufeId), name), { force: true });
    return 1;
  };

  return {
    // Bilder, die eine Person zeigen. Ihre eigenen Aufnahmen von anderen bleiben:
    // sie gehören inhaltlich zur Zeitung und nennen keinen Verfasser.
    fuerBenutzer(benutzerId) {
      if (!fotoOrdner) return 0;
      let anzahl = 0;
      for (const zeile of q.fuerBenutzer.all(benutzerId)) {
        anzahl += loeschen(zeile.stufe_id, zeile.datei_name);
      }
      return anzahl;
    },

    fuerStufe(stufeId) {
      if (!fotoOrdner) return 0;
      const anzahl = q.fuerStufe.all(stufeId).length;
      rmSync(join(fotoOrdner, String(stufeId)), { recursive: true, force: true });
      return anzahl;
    },
  };
}
