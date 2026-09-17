import { api } from '../api.js';
import { el, zeitpunkt, fehlerFeld, beiKlick, melden } from '../dom.js';
import { leitungsKarte } from './rollen.js';

const PHASEN = [
  ['sammeln', 'Sammeln', 'Alle tragen ein, ändern und stimmen ab.'],
  ['pruefen', 'Prüfen', 'Nichts Neues mehr. Alle lesen, was über sie geschrieben wurde, und können melden.'],
  ['abgeschlossen', 'Abgeschlossen', 'Nur noch lesen. Ihr könnt weiterhin alles für den Druck abrufen.'],
];

export async function redaktionSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const u = await api.get(`/stufen/${stufeId}/abizeitung/uebersicht`);

  if (!u.istRedaktion) {
    return el('section', { klasse: 'karte' },
      el('h2', { text: 'Redaktion' }),
      el('p', { klasse: 'gedaempft', text: 'Diesen Bereich sieht nur die Redaktion. Ein Admin deiner Stufe kann dich dazu ernennen.' }));
  }

  const [fragenAntwort, meldungenAntwort, standAntwort, lehrerAntwort] = await Promise.all([
    api.get(`/stufen/${stufeId}/abizeitung/fragen`),
    u.istLeitung ? api.get(`/stufen/${stufeId}/abizeitung/meldungen`) : Promise.resolve({ meldungen: [] }),
    api.get(`/stufen/${stufeId}/abizeitung/steckbrief-stand`),
    api.get(`/stufen/${stufeId}/abizeitung/lehrer`),
  ]);

  const fehler = fehlerFeld();
  const offen = u.phase !== 'abgeschlossen';
  const leitung = await leitungsKarte(zustand, 'abizeitung', u.istLeitung, neuZeichnen);

  // ----- Phase -----
  const phasenKarte = el('section', { klasse: 'karte' },
    el('h2', { text: 'Phase' }),
    !u.istLeitung
      ? el('p', { klasse: 'gedaempft', text: `Aktuell: ${u.phase}. Umschalten kann nur die Redaktionsleitung.` })
      : PHASEN.map(([wert, titel, beschreibung]) => {
      const knopf = el('button', {
        klasse: u.phase === wert ? 'haupt' : '',
        text: titel,
        onclick: () => beiKlick(knopf, fehler, async () => {
          if (wert === 'abgeschlossen' && !confirm('Abizeitung abschließen?\n\nDanach kann niemand mehr etwas eintragen, melden oder moderieren. Ihr könnt sie aber später wieder öffnen.')) return;
          await api.put(`/stufen/${stufeId}/abizeitung/phase`, { phase: wert });
          melden(`Phase: ${titel}`);
          await neuZeichnen();
        }),
      });
      return el('div', {},
        el('div', { klasse: 'knopfreihe' }, knopf),
        el('p', { klasse: 'gedaempft', text: beschreibung }));
    }));

  // ----- Meldungen -----
  function meldung(m) {
    const entscheiden = (entscheidung, text, klasse) => {
      const knopf = el('button', {
        klasse: `klein ${klasse}`, text,
        onclick: () => beiKlick(knopf, fehler, async () => {
          await api.post(`/stufen/${stufeId}/abizeitung/meldungen/${m.id}`, { entscheidung });
          melden(entscheidung === 'entfernen' ? 'Beitrag entfernt.' : 'Beitrag bleibt drin.');
          await neuZeichnen();
        }),
      });
      return knopf;
    };

    return el('div', { klasse: 'karte' },
      el('div', { text: m.text }),
      el('div', { klasse: 'gedaempft', text: `${m.typ === 'zitat' ? 'Zitat' : 'Kommentar'} über ${m.ueber} · geschrieben von ${m.autor ?? 'unbekannt'}` }),
      el('div', { klasse: 'gedaempft', text: `Gemeldet am ${zeitpunkt(m.gemeldetAm)}${m.meldegrund ? `: „${m.meldegrund}“` : ''}` }),
      offen
        ? el('div', { klasse: 'knopfreihe' },
          entscheiden('entfernen', 'Entfernen', 'gefahr'),
          entscheiden('behalten', 'Behalten', ''))
        : null);
  }

  const meldungenKarte = el('section', { klasse: 'karte' },
    el('h2', { text: u.istLeitung ? `Meldungen (${meldungenAntwort.meldungen.length})` : 'Meldungen' }),
    el('p', { klasse: 'gedaempft', text: u.istLeitung
      ? 'Nur hier steht, wer einen Beitrag geschrieben hat. Sonst bleibt das anonym.'
      : 'Gemeldete Beiträge entscheidet die Redaktionsleitung. Dabei wird der Name des Verfassers sichtbar, deshalb sieht das nur sie.' }),
    !u.istLeitung
      ? null
      : (meldungenAntwort.meldungen.length === 0
        ? el('p', { klasse: 'leer', text: 'Nichts offen.' })
        : meldungenAntwort.meldungen.map(meldung)));

  // ----- Steckbrief-Fragen -----
  const neueFrage = el('input', { maxLength: 120, placeholder: 'z. B. Dein Spitzname?' });
  const neuerTyp = el('select', {},
    el('option', { value: 'kurz', text: 'kurze Antwort' }),
    el('option', { value: 'lang', text: 'langer Text' }));
  const frageAnlegen = el('button', { klasse: 'haupt', type: 'submit', text: 'Frage hinzufügen' });

  const frageForm = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(frageAnlegen, fehler, async () => {
        await api.post(`/stufen/${stufeId}/abizeitung/fragen`, { text: neueFrage.value, typ: neuerTyp.value });
        await neuZeichnen();
      });
    },
  }, el('div', { klasse: 'reihe' }, el('label', {}, 'Neue Frage', neueFrage), el('label', {}, 'Art', neuerTyp)), frageAnlegen);

  function frageZeile(f, index) {
    const loeschen = el('button', {
      klasse: 'klein gefahr', text: 'Löschen',
      onclick: () => beiKlick(loeschen, fehler, async () => {
        if (!confirm(`Frage „${f.text}“ löschen?\n\nAlle Antworten, die eure Stufe darauf gegeben hat, gehen dabei verloren.`)) return;
        await api.delete(`/stufen/${stufeId}/abizeitung/fragen/${f.id}`);
        melden('Frage gelöscht.');
        await neuZeichnen();
      }),
    });

    const verschieben = (richtung, text) => {
      const knopf = el('button', {
        klasse: 'klein', text,
        onclick: () => beiKlick(knopf, fehler, async () => {
          const nachbar = fragenAntwort.fragen[index + richtung];
          await api.put(`/stufen/${stufeId}/abizeitung/fragen/${f.id}`, { position: nachbar.position });
          await api.put(`/stufen/${stufeId}/abizeitung/fragen/${nachbar.id}`, { position: f.position });
          await neuZeichnen();
        }),
      });
      return knopf;
    };

    return el('tr', {},
      el('td', {},
        el('div', { text: f.text }),
        el('div', { klasse: 'gedaempft', text: f.typ === 'lang' ? 'langer Text' : 'kurze Antwort' })),
      el('td', {}, offen
        ? el('div', { klasse: 'knopfreihe' },
          index > 0 ? verschieben(-1, '↑') : null,
          index < fragenAntwort.fragen.length - 1 ? verschieben(1, '↓') : null,
          loeschen)
        : null));
  }

  const fragenKarte = el('section', { klasse: 'karte' },
    el('h2', { text: `Steckbrief-Fragen (${fragenAntwort.fragen.length})` }),
    offen ? frageForm : null,
    fragenAntwort.fragen.length === 0
      ? el('p', { klasse: 'leer', text: 'Noch keine Fragen.' })
      : el('table', {}, el('tbody', {}, fragenAntwort.fragen.map(frageZeile))));

  // ----- Wer hat schon ausgefüllt -----
  const fehlen = standAntwort.mitglieder.filter((m) => m.beantwortet < standAntwort.anzahlFragen);
  const standKarte = el('section', { klasse: 'karte' },
    el('h2', { text: 'Wer hat den Steckbrief ausgefüllt' }),
    standAntwort.anzahlFragen === 0
      ? el('p', { klasse: 'leer', text: 'Legt zuerst Fragen an.' })
      : el('div', {},
        el('p', { klasse: 'gedaempft', text: `${standAntwort.mitglieder.length - fehlen.length} von ${standAntwort.mitglieder.length} sind fertig.` }),
        el('table', {}, el('tbody', {},
          standAntwort.mitglieder.map((m) => el('tr', {},
            el('td', { text: m.benutzername }),
            el('td', { klasse: 'betrag', text: `${m.beantwortet}/${standAntwort.anzahlFragen}` })))))));

  // ----- Lehrkräfte -----
  const lehrerName = el('input', { maxLength: 60, placeholder: 'z. B. Herr Haag' });
  const lehrerFach = el('input', { maxLength: 60, placeholder: 'z. B. Mathe' });
  const lehrerKnopf = el('button', { klasse: 'haupt', type: 'submit', text: 'Lehrkraft hinzufügen' });

  const lehrerForm = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(lehrerKnopf, fehler, async () => {
        await api.post(`/stufen/${stufeId}/abizeitung/lehrer`, { name: lehrerName.value, fach: lehrerFach.value });
        melden('Lehrkraft hinzugefügt.');
        await neuZeichnen();
      });
    },
  }, el('div', { klasse: 'reihe' },
    el('label', {}, 'Name', lehrerName),
    el('label', {}, 'Fach (freiwillig)', lehrerFach)), lehrerKnopf);

  function lehrerZeile(l) {
    const umbenennen = el('button', {
      klasse: 'klein', text: 'Umbenennen',
      onclick: () => {
        const neu = prompt('Neuer Name:', l.name);
        if (neu === null) return;
        beiKlick(umbenennen, fehler, async () => {
          await api.put(`/stufen/${stufeId}/abizeitung/lehrer/${l.id}`, { name: neu });
          await neuZeichnen();
        });
      },
    });
    const loeschen = el('button', {
      klasse: 'klein gefahr', text: 'Löschen',
      onclick: () => beiKlick(loeschen, fehler, async () => {
        if (!confirm(`„${l.name}“ aus der Liste nehmen?\n\nZitate bleiben erhalten und behalten den Namen. Stimmen in Rankings gehen verloren.`)) return;
        await api.delete(`/stufen/${stufeId}/abizeitung/lehrer/${l.id}`);
        melden('Lehrkraft gelöscht.');
        await neuZeichnen();
      }),
    });
    return el('tr', {},
      el('td', {},
        el('div', { text: l.name }),
        l.fach ? el('div', { klasse: 'gedaempft', text: l.fach }) : null),
      el('td', {}, offen ? el('div', { klasse: 'knopfreihe' }, umbenennen, loeschen) : null));
  }

  const lehrerKarte = el('section', { klasse: 'karte' },
    el('h2', { text: `Lehrkräfte (${lehrerAntwort.lehrer.length})` }),
    el('p', { klasse: 'gedaempft', text: 'Wer hier steht, lässt sich zitieren und in Rankings wählen. Kommentare über Lehrkräfte gibt es bewusst nicht: Sie sind keine Mitglieder, sehen also nichts und könnten sich nicht wehren.' }),
    offen ? lehrerForm : null,
    lehrerAntwort.lehrer.length === 0
      ? el('p', { klasse: 'leer', text: 'Noch keine Lehrkräfte angelegt.' })
      : el('table', {}, el('tbody', {}, lehrerAntwort.lehrer.map(lehrerZeile))));

  // ----- Grenze -----
  const grenze = el('input', { type: 'number', min: 0, max: 50, value: String(u.maxProZiel) });
  const grenzeSpeichern = el('button', { klasse: 'haupt', type: 'submit', text: 'Speichern' });
  const grenzeForm = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(grenzeSpeichern, fehler, async () => {
        await api.put(`/stufen/${stufeId}/abizeitung/grenze`, { maxProZiel: Number(grenze.value) });
        melden('Gespeichert.');
        await neuZeichnen();
      });
    },
  },
    el('label', {}, 'Beiträge pro Person über dieselbe Person', grenze,
      el('span', { klasse: 'gedaempft', text: '0 bedeutet unbegrenzt. Kommentare und Zitate zählen getrennt. Eine kleinere Zahl löscht nichts, sie verhindert nur neue Beiträge.' })),
    grenzeSpeichern);

  // ----- Export -----
  // Einfache Verweise: Der Browser lädt herunter, weil der Server
  // Content-Disposition mitschickt. Dafür braucht es kein JavaScript.
  const exportPfad = `/api/stufen/${stufeId}/abizeitung/export`;
  const download = (datei, beschriftung, erklaerung) => el('div', { klasse: 'download' },
    el('a', { href: `${exportPfad}/${datei}`, download: '', text: beschriftung }),
    el('div', { klasse: 'gedaempft', text: erklaerung }));

  const exportKarte = el('section', { klasse: 'karte' },
    el('h2', { text: 'Alles herunterladen' }),
    el('p', { klasse: 'gedaempft', text: 'Für das Layout-Programm. In keiner dieser Dateien steht, wer einen Beitrag geschrieben hat.' }),
    download('abizeitung.html', 'Druckfassung (HTML)',
      'Alles nach Person sortiert. Im Browser öffnen und als PDF drucken oder den Text von dort ins Layout kopieren.'),
    download('steckbriefe.csv', 'Steckbriefe (CSV)',
      'Eine Zeile je Person, eine Spalte je Frage. Öffnet sich in Excel und LibreOffice.'),
    download('kommentare.csv', 'Kommentare (CSV)', 'Über wen und der Text.'),
    download('zitate.csv', 'Zitate (CSV)', 'Von wem und der Text, auch die von Lehrkräften.'),
    download('umfragen.csv', 'Umfragen und Rankings (CSV)', 'Je Zeile ein Platz mit Stimmenzahl.'),
    download('fotos.zip', 'Fotos (ZIP)',
      'Alle Bilder, nach Person in Ordner sortiert, dazu eine Übersicht mit den Bildunterschriften.'),
    download('alles.json', 'Alles zusammen (JSON)',
      'Für den Fall, dass ihr die Daten selbst weiterverarbeiten wollt.'));

  // ----- Sammlung für den Druck -----
  const sammlungPlatz = el('div');
  const sammlungLaden = async (typ, knopf) => beiKlick(knopf, fehler, async () => {
    const { beitraege } = await api.get(`/stufen/${stufeId}/abizeitung/sammlung/${typ}`);
    sammlungPlatz.replaceChildren(
      el('p', { klasse: 'gedaempft', text: `${beitraege.length} Beiträge, nach Person sortiert. Ohne Namen der Verfasser.` }),
      beitraege.length === 0
        ? el('p', { klasse: 'leer', text: 'Noch nichts gesammelt.' })
        : el('table', {}, el('tbody', {},
          beitraege.map((b) => {
            const entfernen = el('button', {
              klasse: 'klein gefahr', text: 'Entfernen',
              onclick: () => beiKlick(entfernen, fehler, async () => {
                if (!confirm('Diesen Beitrag aus der Zeitung nehmen?')) return;
                await api.delete(`/stufen/${stufeId}/abizeitung/moderation/beitraege/${b.id}`);
                melden('Entfernt.');
                await sammlungLaden(typ, knopf);
              }),
            });
            return el('tr', {},
              el('td', {},
                el('div', { klasse: 'gedaempft', text: b.ueber }),
                el('div', { text: b.text })),
              el('td', {}, offen ? entfernen : null));
          }))));
  });

  const kommentareKnopf = el('button', { text: 'Kommentare anzeigen', onclick: () => sammlungLaden('kommentar', kommentareKnopf) });
  const zitateKnopf = el('button', { text: 'Zitate anzeigen', onclick: () => sammlungLaden('zitat', zitateKnopf) });

  const sammlungKarte = el('section', { klasse: 'karte' },
    el('h2', { text: 'Alles für den Druck' }),
    el('div', { klasse: 'knopfreihe' }, kommentareKnopf, zitateKnopf),
    sammlungPlatz);

  return el('div', {},
    fehler,
    leitung,
    meldungenKarte,
    phasenKarte,
    fragenKarte,
    lehrerKarte,
    standKarte,
    el('section', { klasse: 'karte' }, el('h2', { text: 'Grenze für Beiträge' }),
      !u.istLeitung
        ? el('p', { klasse: 'gedaempft', text: 'Diese Grenze setzt die Redaktionsleitung.' })
        : (offen ? grenzeForm : el('p', { klasse: 'gedaempft', text: 'Die Abizeitung ist abgeschlossen.' }))),
    exportKarte,
    sammlungKarte);
}

export async function umfragenVerwaltenKarte(zustand, neuZeichnen, fehler) {
  const stufeId = zustand.stufe.id;
  const frage = el('input', { maxLength: 120, placeholder: 'z. B. Wer kommt am häufigsten zu spät?' });
  const typ = el('select', {},
    el('option', { value: 'person', text: 'Für jemanden aus der Stufe stimmen' }),
    el('option', { value: 'lehrer', text: 'Für eine Lehrkraft stimmen' }),
    el('option', { value: 'option', text: 'Feste Antwortmöglichkeiten' }));
  const optionen = el('input', { maxLength: 300, placeholder: 'Antworten mit Komma trennen' });
  const optionenLabel = el('label', { hidden: true }, 'Antwortmöglichkeiten', optionen);
  typ.addEventListener('change', () => { optionenLabel.hidden = typ.value !== 'option'; });

  const anlegen = el('button', { klasse: 'haupt', type: 'submit', text: 'Umfrage anlegen' });
  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(anlegen, fehler, async () => {
        await api.post(`/stufen/${stufeId}/abizeitung/umfragen`, {
          frage: frage.value,
          typ: typ.value,
          optionen: typ.value === 'option' ? optionen.value.split(',').map((o) => o.trim()) : [],
        });
        melden('Umfrage angelegt.');
        await neuZeichnen();
      });
    },
  }, el('label', {}, 'Frage', frage), el('label', {}, 'Art', typ), optionenLabel, anlegen);

  return el('section', { klasse: 'karte' }, el('h2', { text: 'Neue Umfrage' }), form);
}
