import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { zipErstellen, dateinameSaeubern } from './zip.js';

// Excel öffnet CSV nur dann verlässlich richtig, wenn Semikolon getrennt wird
// und die Datei mit dem Byte-Order-Mark beginnt.
const BOM = '\ufeff';

export function csvZeile(felder) {
  return felder.map((feld) => {
    const text = feld === null || feld === undefined ? '' : String(feld);
    return `"${text.replace(/"/g, '""')}"`;
  }).join(';');
}

export function csvErstellen(kopf, zeilen) {
  return BOM + [csvZeile(kopf), ...zeilen.map(csvZeile)].join('\r\n') + '\r\n';
}

const euro = (cent) => (cent / 100).toFixed(2).replace('.', ',');

// Für die Anzeige in HTML – Inhalte stammen von Nutzern und dürfen kein Markup einschleusen
const sicher = (text) => String(text ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function erstelleExport({ stufen, abizeitung, finanzen }) {
  // Sammelt alles, was die Abizeitung ausmacht. Die Rechteprüfung übernehmen
  // die aufgerufenen Funktionen: sammlung() lässt nur die Redaktion durch.
  function abiDaten(akteurId, stufeId) {
    const kommentare = abizeitung.sammlung(akteurId, stufeId, 'kommentar').beitraege;
    const zitate = abizeitung.sammlung(akteurId, stufeId, 'zitat').beitraege;
    const fotos = abizeitung.sammlung(akteurId, stufeId, 'foto').beitraege;
    const { fragen } = abizeitung.fragen(akteurId, stufeId);
    const { lehrer } = abizeitung.lehrer(akteurId, stufeId);
    const { mitglieder } = stufen.mitgliederNamen(akteurId, stufeId);
    const umfragen = abizeitung.umfragen(akteurId, stufeId).umfragen;
    const stufe = stufen.stufeDetails(akteurId, stufeId);

    const steckbriefe = mitglieder.map((m) => {
      const brief = abizeitung.steckbrief(akteurId, stufeId, m.benutzerId);
      return {
        benutzername: m.benutzername,
        portraetId: brief.portraetId,
        antworten: brief.antworten.map((a) => ({ frage: a.text, antwort: a.antwort })),
      };
    });

    return {
      stufe: stufe.name,
      erstelltAm: new Date().toISOString(),
      hinweis: 'Kommentare und Zitate sind anonym. Wer sie geschrieben hat, ist in dieser Ausgabe bewusst nicht enthalten.',
      fragen,
      lehrer,
      steckbriefe,
      kommentare: kommentare.map((b) => ({ ueber: b.ueber, text: b.text })),
      zitate: zitate.map((b) => ({ ueber: b.ueber, text: b.text })),
      fotos: fotos.map((b) => ({ id: b.id, ueber: b.ueber, bildunterschrift: b.text, dateiTyp: b.dateiTyp })),
      umfragen: umfragen.map((u) => ({
        frage: u.frage,
        typ: u.typ,
        geschlossen: u.geschlossen,
        abgegebeneStimmen: u.abgegebeneStimmen,
        ergebnis: u.ergebnis,
      })),
    };
  }

  // Eine Person je Abschnitt: Steckbrief, dann was über sie geschrieben wurde
  function abiHtml(daten) {
    const nachPerson = new Map(daten.steckbriefe.map((s) => [s.benutzername, { ...s, kommentare: [], zitate: [] }]));
    for (const k of daten.kommentare) {
      if (nachPerson.has(k.ueber)) nachPerson.get(k.ueber).kommentare.push(k.text);
    }
    for (const z of daten.zitate) {
      if (nachPerson.has(z.ueber)) nachPerson.get(z.ueber).zitate.push(z.text);
    }
    const uebrigeZitate = daten.zitate.filter((z) => !nachPerson.has(z.ueber));

    const liste = (titel, eintraege) => (eintraege.length === 0 ? '' :
      `<h3>${sicher(titel)}</h3>\n<ul>\n${eintraege.map((e) => `<li>${sicher(e)}</li>`).join('\n')}\n</ul>`);

    const personen = [...nachPerson.values()].map((p) => `
<section class="person">
  <h2>${sicher(p.benutzername)}</h2>
  ${p.antworten.filter((a) => a.antwort).map((a) =>
    `<p><strong>${sicher(a.frage)}</strong><br>${sicher(a.antwort)}</p>`).join('\n  ')}
  ${liste('Kommentare', p.kommentare)}
  ${liste('Zitate', p.zitate)}
</section>`).join('\n');

    const nachZiel = new Map();
    for (const z of uebrigeZitate) {
      if (!nachZiel.has(z.ueber)) nachZiel.set(z.ueber, []);
      nachZiel.get(z.ueber).push(z.text);
    }
    const lehrerTeil = [...nachZiel.entries()].map(([name, texte]) => `
<section class="person">
  <h2>${sicher(name)}</h2>
  ${liste('Zitate', texte)}
</section>`).join('\n');

    const umfragenTeil = daten.umfragen.map((u) => `
<section class="umfrage">
  <h2>${sicher(u.frage)}</h2>
  ${u.ergebnis === null
    ? '<p>Noch kein Ergebnis – die Umfrage läuft.</p>'
    : `<ol>\n${u.ergebnis.map((e) => `<li>${sicher(e.name)} – ${e.stimmen}</li>`).join('\n')}\n</ol>`}
</section>`).join('\n');

    return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Abizeitung ${sicher(daten.stufe)}</title>
<style>
  body { font-family: Georgia, serif; max-width: 40rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
  h1 { border-bottom: 2px solid #000; padding-bottom: .3rem; }
  .person, .umfrage { page-break-inside: avoid; margin-bottom: 2.5rem; }
  h2 { margin-bottom: .3rem; }
  h3 { font-size: 1rem; margin: 1rem 0 .2rem; }
  ul, ol { margin-top: .2rem; }
  .hinweis { color: #555; font-size: .9rem; }
</style>
</head>
<body>
<h1>Abizeitung ${sicher(daten.stufe)}</h1>
<p class="hinweis">${sicher(daten.hinweis)}<br>Erstellt am ${new Date(daten.erstelltAm).toLocaleString('de-DE')}.</p>
${personen}
${lehrerTeil ? `<h1>Zitate von außerhalb der Stufe</h1>\n${lehrerTeil}` : ''}
${umfragenTeil ? `<h1>Umfragen und Rankings</h1>\n${umfragenTeil}` : ''}
</body>
</html>`;
  }

  // Steckbriefe als Tabelle: eine Zeile je Person, eine Spalte je Frage
  function steckbriefeCsv(daten) {
    const fragen = daten.fragen.map((f) => f.text);
    const zeilen = daten.steckbriefe.map((s) => [
      s.benutzername,
      ...fragen.map((frage) => s.antworten.find((a) => a.frage === frage)?.antwort ?? ''),
    ]);
    return csvErstellen(['Name', ...fragen], zeilen);
  }

  const beitraegeCsv = (eintraege, spalte) =>
    csvErstellen([spalte, 'Text'], eintraege.map((b) => [b.ueber, b.text]));

  function umfragenCsv(daten) {
    const zeilen = [];
    for (const u of daten.umfragen) {
      if (u.ergebnis === null) {
        zeilen.push([u.frage, '(läuft noch)', '']);
        continue;
      }
      for (const e of u.ergebnis) zeilen.push([u.frage, e.name, e.stimmen]);
    }
    return csvErstellen(['Umfrage', 'Name', 'Stimmen'], zeilen);
  }

  function fotoArchiv(akteurId, stufeId) {
    const daten = abiDaten(akteurId, stufeId);
    const eintraege = [];
    const verzeichnis = [];

    // Zugeordnete Fotos zuerst, alphabetisch; Gruppenbilder ans Ende
    const sortiert = [...daten.fotos].sort((x, y) => {
      if (!x.ueber !== !y.ueber) return x.ueber ? -1 : 1;
      return x.ueber.localeCompare(y.ueber, 'de') || x.id - y.id;
    });

    sortiert.forEach((foto, i) => {
      const datei = abizeitung.fotoDatei(akteurId, stufeId, foto.id);
      const ordner = dateinameSaeubern(foto.ueber || 'Ohne Zuordnung', 'Ohne Zuordnung');
      const nummer = String(i + 1).padStart(3, '0');
      const beschreibung = foto.bildunterschrift ? ` ${dateinameSaeubern(foto.bildunterschrift, '')}` : '';
      const name = `Fotos/${ordner}/${nummer}${beschreibung}${extname(datei.pfad)}`;
      eintraege.push({ name, daten: readFileSync(datei.pfad) });
      verzeichnis.push([name, foto.ueber, foto.bildunterschrift]);
    });

    // Porträts der Steckbriefe liegen getrennt, nach Namen benannt
    for (const person of daten.steckbriefe) {
      if (!person.portraetId) continue;
      const datei = abizeitung.fotoDatei(akteurId, stufeId, person.portraetId);
      const name = `Portraets/${dateinameSaeubern(person.benutzername)}${extname(datei.pfad)}`;
      eintraege.push({ name, daten: readFileSync(datei.pfad) });
      verzeichnis.push([name, person.benutzername, 'Porträt für den Steckbrief']);
    }

    eintraege.push({
      name: 'Fotos/uebersicht.csv',
      daten: Buffer.from(csvErstellen(['Datei', 'Wer ist zu sehen', 'Bildunterschrift'], verzeichnis), 'utf8'),
    });
    const portraets = daten.steckbriefe.filter((p) => p.portraetId).length;
    return { archiv: zipErstellen(eintraege), anzahl: daten.fotos.length, portraets };
  }

  // Die Kasse darf jedes Mitglied einsehen, also auch herunterladen
  function finanzCsv(akteurId, stufeId) {
    const { buchungen } = finanzen.buchungen(akteurId, stufeId, { limit: 500 });
    const zeilen = buchungen.map((b) => [
      b.datum,
      { einnahme: 'Einnahme', ausgabe: 'Ausgabe', umbuchung: 'Umbuchung' }[b.art],
      b.topf === 'bar' ? 'Bar' : 'Konto',
      euro(b.betragCent),
      b.kategorie,
      b.beschreibung,
      b.erfasser ?? '',
    ]);
    const stand = finanzen.uebersicht(akteurId, stufeId, { anzahlLetzte: 0 });
    zeilen.push([]);
    zeilen.push(['Stand Bar', '', '', euro(stand.barCent)]);
    zeilen.push(['Stand Konto', '', '', euro(stand.kontoCent)]);
    zeilen.push(['Stand gesamt', '', '', euro(stand.gesamtCent)]);
    return csvErstellen(
      ['Datum', 'Art', 'Topf', 'Betrag in Euro', 'Kategorie', 'Beschreibung', 'Eingetragen von'], zeilen);
  }

  return { abiDaten, abiHtml, steckbriefeCsv, beitraegeCsv, umfragenCsv, fotoArchiv, finanzCsv };
}
