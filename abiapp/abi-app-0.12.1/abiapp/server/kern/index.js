import { datenbankOeffnen } from './db.js';
import { erstelleKonten } from './konten.js';
import { erstelleStufen } from './stufen.js';
import { erstelleFinanzen } from './finanzen.js';
import { erstelleAbizeitung } from './abizeitung.js';
import { erstelleExport } from './export.js';
import { erstelleFotoAufraeumer } from './fotodateien.js';

export { KernFehler } from './fehler.js';
export { MODULE } from './stufen.js';
export { ARTEN, TOEPFE } from './finanzen.js';
export { PHASEN, BEITRAGS_TYPEN, UMFRAGE_TYPEN, ERLAUBTE_TYPEN, MAX_FOTO_BYTES } from './abizeitung.js';

// jetzt ist austauschbar, damit Tests die Zeit vorspulen können
export function erstelleKern({ dbPfad = ':memory:', jetzt = () => new Date(), fotoOrdner = null } = {}) {
  const db = datenbankOeffnen(dbPfad, jetzt);
  const fotos = erstelleFotoAufraeumer({ db, fotoOrdner });
  const konten = erstelleKonten({ db, jetzt, fotos });
  const stufen = erstelleStufen({ db, jetzt, konten, fotos });
  const finanzen = erstelleFinanzen({ db, jetzt, stufen });
  const abizeitung = erstelleAbizeitung({ db, jetzt, stufen, fotoOrdner });
  const ausgabe = erstelleExport({ stufen, abizeitung, finanzen });
  return { db, konten, stufen, finanzen, abizeitung, ausgabe, schliessen: () => db.close() };
}
