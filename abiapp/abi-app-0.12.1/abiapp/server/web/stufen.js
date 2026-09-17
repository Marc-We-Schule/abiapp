import { routen, angemeldet, begrenzt, zahl } from './antworten.js';

export function stufenRouten({ kern, limiter }, { neuesKontoZaehlen, sitzungWechseln }) {
  const r = routen();
  const s = kern.stufen;
  const ids = (req) => [req.benutzer.id, zahl(req.params.stufeId), zahl(req.params.benutzerId)];

  r.post('/stufen', angemeldet, (req, res) => {
    res.status(201).json(s.stufeAnlegen(req.benutzer.id, { name: req.body?.name }));
  });

  // Angemeldet: nur Code nötig. Nicht angemeldet: Code + Benutzername (+ optional Passwort)
  r.post('/beitreten', async (req, res) => {
    const { code, benutzername, passwort } = req.body ?? {};
    if (!req.benutzer) neuesKontoZaehlen(req, res);
    const ergebnis = await begrenzt(res, [[limiter.fehlversucheProIp, req.ip]], ['CODE_UNGUELTIG'], () =>
      req.benutzer
        ? s.beitreten(req.benutzer.id, code)
        : s.beitretenMitNeuemKonto({ code, benutzername, passwort }));

    if (ergebnis.token) {
      const { token, ...ohneToken } = ergebnis;
      sitzungWechseln(req, res, token);
      return res.status(201).json(ohneToken);
    }
    res.status(ergebnis.neu ? 201 : 200).json(ergebnis);
  });

  r.get('/stufen/:stufeId', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.stufeDetails(akteur, stufe));
  });

  // Nur Namen – für Auswahllisten, deshalb für alle Mitglieder
  r.get('/stufen/:stufeId/mitglieder-namen', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.mitgliederNamen(akteur, stufe));
  });

  r.get('/stufen/:stufeId/mitglieder', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json({ mitglieder: s.mitgliederListe(akteur, stufe) });
  });

  // Herabsetzen wirkt sofort, Beförderungen laufen über Vorschläge
  r.put('/stufen/:stufeId/mitglieder/:benutzerId/rollen/:modul', angemeldet, (req, res) => {
    res.json(s.rolleHerabsetzen(...ids(req), req.params.modul, req.body?.rolle ?? null));
  });

  r.post('/stufen/:stufeId/mitglieder/:benutzerId/vorschlaege/:modul', angemeldet, (req, res) => {
    res.status(201).json(s.rolleVorschlagen(...ids(req), req.params.modul, req.body?.rolle));
  });

  r.post('/stufen/:stufeId/mitglieder/:benutzerId/admin-vorschlag', angemeldet, (req, res) => {
    res.status(201).json(s.adminVorschlagen(...ids(req)));
  });

  r.post('/stufen/:stufeId/admin-zurueckgeben', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.adminZurueckgeben(akteur, stufe));
  });

  r.post('/stufen/:stufeId/mitglieder/:benutzerId/notleitung/:modul', angemeldet, (req, res) => {
    res.json(s.notleitungBestimmen(...ids(req), req.params.modul));
  });

  r.get('/stufen/:stufeId/leitungen/:modul', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.leitungen(akteur, stufe, req.params.modul));
  });

  // Vorschläge
  r.get('/stufen/:stufeId/vorschlaege/meine', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.meineVorschlaege(akteur, stufe));
  });

  r.get('/stufen/:stufeId/vorschlaege/:modul', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.offeneVorschlaege(akteur, stufe, req.params.modul));
  });

  r.post('/stufen/:stufeId/vorschlaege/:vorschlagId/antwort', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.vorschlagBeantworten(akteur, stufe, zahl(req.params.vorschlagId), req.body?.antwort));
  });

  r.delete('/stufen/:stufeId/vorschlaege/:vorschlagId', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.vorschlagZurueckziehen(akteur, stufe, zahl(req.params.vorschlagId)));
  });

  // Admin entfernt jemanden – oder man verlässt die Stufe mit der eigenen ID
  r.delete('/stufen/:stufeId/mitglieder/:benutzerId', angemeldet, (req, res) => {
    res.json(s.mitgliedEntfernen(...ids(req)));
  });

  r.post('/stufen/:stufeId/mitglieder/:benutzerId/sperren', angemeldet, (req, res) => {
    res.json(s.mitgliedSperren(...ids(req)));
  });

  r.post('/stufen/:stufeId/mitglieder/:benutzerId/entsperren', angemeldet, (req, res) => {
    res.json(s.mitgliedEntsperren(...ids(req)));
  });

  r.post('/stufen/:stufeId/mitglieder/:benutzerId/reset-code', angemeldet, (req, res) => {
    res.status(201).json(s.resetCodeErzeugen(...ids(req)));
  });

  r.post('/stufen/:stufeId/beitrittscode', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.beitrittscodeErneuern(akteur, stufe));
  });

  r.delete('/stufen/:stufeId', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    res.json(s.stufeLoeschen(akteur, stufe, req.body ?? {}));
  });

  r.get('/stufen/:stufeId/protokoll', angemeldet, (req, res) => {
    const [akteur, stufe] = ids(req);
    const modul = typeof req.query.modul === 'string' ? req.query.modul : 'stufe';
    res.json({ eintraege: s.protokollLesen(akteur, stufe, { modul, limit: zahl(req.query.limit), vorId: zahl(req.query.vorId) }) });
  });

  return r;
}
