import { routen, angemeldet, zahl } from './antworten.js';

// Query-Parameter: nur echte Strings durchlassen (?a=1&a=2 liefert ein Array)
const text = (wert) => (typeof wert === 'string' && wert !== '' ? wert : undefined);

export function finanzRouten({ kern }) {
  const r = routen();
  const f = kern.finanzen;
  const ids = (req) => [req.benutzer.id, zahl(req.params.stufeId)];
  const pfad = '/stufen/:stufeId/finanzen';

  r.get(`${pfad}/uebersicht`, angemeldet, (req, res) => {
    res.json(f.uebersicht(...ids(req), { anzahlLetzte: zahl(req.query.anzahl) || undefined }));
  });

  r.get(`${pfad}/buchungen`, angemeldet, (req, res) => {
    res.json(f.buchungen(...ids(req), {
      art: text(req.query.art),
      topf: text(req.query.topf),
      kategorie: text(req.query.kategorie),
      suche: text(req.query.suche),
      vonDatum: text(req.query.von),
      bisDatum: text(req.query.bis),
      limit: zahl(req.query.limit),
      vorDatum: text(req.query.vorDatum),
      vorId: zahl(req.query.vorId),
      mitGeloeschten: req.query.mitGeloeschten === '1',
    }));
  });

  r.get(`${pfad}/kategorien`, angemeldet, (req, res) => res.json(f.kategorien(...ids(req))));
  r.get(`${pfad}/verlauf`, angemeldet, (req, res) => res.json(f.verlauf(...ids(req))));

  r.put(`${pfad}/einstellungen`, angemeldet, (req, res) => {
    res.json(f.einstellungenSetzen(...ids(req), req.body ?? {}));
  });

  r.post(`${pfad}/buchungen`, angemeldet, (req, res) => {
    res.status(201).json(f.buchungAnlegen(...ids(req), req.body ?? {}));
  });

  r.put(`${pfad}/buchungen/:buchungId`, angemeldet, (req, res) => {
    res.json(f.buchungBearbeiten(...ids(req), zahl(req.params.buchungId), req.body ?? {}));
  });

  r.delete(`${pfad}/buchungen/:buchungId`, angemeldet, (req, res) => {
    res.json(f.buchungLoeschen(...ids(req), zahl(req.params.buchungId)));
  });

  return r;
}
