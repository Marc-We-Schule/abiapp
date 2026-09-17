import { routen, angemeldet, zahl } from './antworten.js';

// Der Browser soll die Datei speichern, nicht anzeigen
function alsDownload(res, dateiname, typ, inhalt) {
  res.set({
    'Content-Type': typ,
    'Content-Disposition': `attachment; filename="${dateiname}"`,
    'Cache-Control': 'no-store',
  });
  res.send(inhalt);
}

const CSV = 'text/csv; charset=utf-8';

export function exportRouten({ kern }) {
  const r = routen();
  const a = kern.ausgabe;
  const ids = (req) => [req.benutzer.id, zahl(req.params.stufeId)];
  const pfad = '/stufen/:stufeId/abizeitung/export';
  // Dateinamen bekommen den Stufennamen nur in bereinigter Form
  const stempel = (name) => name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

  r.get(`${pfad}/alles.json`, angemeldet, (req, res) => {
    const daten = a.abiDaten(...ids(req));
    alsDownload(res, `abizeitung-${stempel(daten.stufe)}.json`, 'application/json; charset=utf-8',
      JSON.stringify(daten, null, 2));
  });

  r.get(`${pfad}/abizeitung.html`, angemeldet, (req, res) => {
    const daten = a.abiDaten(...ids(req));
    alsDownload(res, `abizeitung-${stempel(daten.stufe)}.html`, 'text/html; charset=utf-8', a.abiHtml(daten));
  });

  r.get(`${pfad}/steckbriefe.csv`, angemeldet, (req, res) => {
    alsDownload(res, 'steckbriefe.csv', CSV, a.steckbriefeCsv(a.abiDaten(...ids(req))));
  });

  r.get(`${pfad}/kommentare.csv`, angemeldet, (req, res) => {
    alsDownload(res, 'kommentare.csv', CSV, a.beitraegeCsv(a.abiDaten(...ids(req)).kommentare, 'Über wen'));
  });

  r.get(`${pfad}/zitate.csv`, angemeldet, (req, res) => {
    alsDownload(res, 'zitate.csv', CSV, a.beitraegeCsv(a.abiDaten(...ids(req)).zitate, 'Von wem'));
  });

  r.get(`${pfad}/umfragen.csv`, angemeldet, (req, res) => {
    alsDownload(res, 'umfragen.csv', CSV, a.umfragenCsv(a.abiDaten(...ids(req))));
  });

  r.get(`${pfad}/fotos.zip`, angemeldet, (req, res) => {
    const { archiv } = a.fotoArchiv(...ids(req));
    alsDownload(res, 'fotos.zip', 'application/zip', archiv);
  });

  // Die Kasse dürfen alle Mitglieder herunterladen, nicht nur die Redaktion
  r.get('/stufen/:stufeId/finanzen/export/buchungen.csv', angemeldet, (req, res) => {
    alsDownload(res, 'kasse.csv', CSV, a.finanzCsv(...ids(req)));
  });

  return r;
}
