import { api, frage as frageBauen } from '../api.js';
import { el, zeitpunkt, mehrzahl, fehlerFeld, beiKlick, melden } from '../dom.js';
import { umfragenVerwaltenKarte } from './redaktion.js';

export const MAX_FOTO_BYTES = 8 * 1024 * 1024;
const BILD_TYPEN = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

const PHASEN_TEXT = {
  sammeln: 'Sammelphase: Du kannst eintragen, ändern und abstimmen.',
  pruefen: 'Prüfphase: Nichts Neues mehr. Schau nach, was über dich geschrieben wurde.',
  abgeschlossen: 'Abgeschlossen: Die Abizeitung ist fertig, es geht nur noch ums Nachlesen.',
};

export const abiPfad = (stufeId, seite) => `/stufe/${stufeId}/abizeitung/${seite}`;

const phasenHinweis = (phase) => el('p', { klasse: 'gedaempft', text: PHASEN_TEXT[phase] ?? '' });

// Auswahlliste der Mitglieder, ohne einen selbst
async function mitgliederFeld(stufeId, eigeneId, { alleAnzeigen = false } = {}) {
  const { mitglieder } = await api.get(`/stufen/${stufeId}/mitglieder-namen`);
  const passend = alleAnzeigen ? mitglieder : mitglieder.filter((m) => m.benutzerId !== eigeneId);
  return { mitglieder: passend };
}

function kachel(titel, wert, hinweis, aufKlick) {
  return el('button', {
    klasse: 'kachel',
    onclick: aufKlick,
  },
    el('div', { klasse: 'kachel-wert', text: wert }),
    el('div', { text: titel }),
    hinweis ? el('div', { klasse: 'gedaempft', text: hinweis }) : null);
}

function bildKachel(stufeId, b, zusatz) {
  return el('figure', { klasse: 'foto' },
    el('img', {
      src: `/api/stufen/${stufeId}/abizeitung/fotos/${b.id}/datei`,
      alt: b.text || 'Foto aus der Abizeitung',
      loading: 'lazy',
    }),
    el('figcaption', {},
      b.text ? el('div', { text: b.text }) : null,
      b.ueber ? el('div', { klasse: 'gedaempft', text: `mit ${b.ueber}` }) : null,
      zusatz));
}

export async function abiUebersichtSeite(zustand, { geheZu }) {
  const stufeId = zustand.stufe.id;
  const u = await api.get(`/stufen/${stufeId}/abizeitung/uebersicht`);
  const hin = (seite) => () => geheZu(abiPfad(stufeId, seite));

  return el('div', {},
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Abizeitung' }),
      phasenHinweis(u.phase),
      el('div', { klasse: 'kacheln' },
        kachel('Mein Steckbrief', `${u.meineAntworten}/${u.anzahlFragen}`,
          u.meineAntworten < u.anzahlFragen ? 'noch nicht fertig' : 'vollständig', hin('steckbrief')),
        kachel('Über mich', String(u.ueberMich),
          u.ueberMich === 0 ? 'noch nichts' : 'ansehen und melden', hin('ueber-mich')),
        kachel('Offene Umfragen', String(u.offeneUmfragen),
          `${u.anzahlUmfragen} insgesamt`, hin('umfragen')),
        kachel('Schreiben', `${u.anzahlKommentare + u.anzahlZitate}`,
          'Kommentare und Zitate', hin('schreiben')),
        kachel('Fotos', String(u.anzahlFotos ?? 0), 'ansehen und hochladen', hin('fotos')))),

    u.istRedaktion
      ? el('section', { klasse: 'karte' },
        el('h2', { text: 'Redaktion' }),
        u.ungelesenGemeldet > 0
          ? el('p', { klasse: 'fehler', text: `${u.ungelesenGemeldet} gemeldete Beiträge warten auf eine Entscheidung.` })
          : el('p', { klasse: 'gedaempft', text: 'Keine offenen Meldungen.' }),
        el('div', { klasse: 'knopfreihe' },
          el('button', { text: 'Zur Redaktion', onclick: hin('redaktion') })))
      : null);
}

export async function steckbriefSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const eigeneId = zustand.benutzer.id;
  const [u, eigener, { mitglieder }] = await Promise.all([
    api.get(`/stufen/${stufeId}/abizeitung/uebersicht`),
    api.get(`/stufen/${stufeId}/abizeitung/steckbriefe/${eigeneId}`),
    mitgliederFeld(stufeId, eigeneId, { alleAnzeigen: true }),
  ]);

  const bearbeitbar = u.phase === 'sammeln';
  const fehler = fehlerFeld();

  // Porträt für den eigenen Steckbrief
  const portraetPlatz = el('div');
  const portraetFehler = fehlerFeld();

  function portraetZeigen(portraetId) {
    const auswahl = el('input', { type: 'file', accept: BILD_TYPEN.join(','), disabled: !bearbeitbar });
    const hochladen = el('button', {
      klasse: 'haupt', text: portraetId ? 'Anderes Bild wählen' : 'Bild hochladen', disabled: !bearbeitbar,
      onclick: () => beiKlick(hochladen, portraetFehler, async () => {
        const bild = auswahl.files?.[0];
        if (!bild) throw new Error('Bitte wähle zuerst ein Bild aus.');
        if (bild.size > MAX_FOTO_BYTES) throw new Error('Das Bild ist zu groß. Erlaubt sind 8 MB.');
        if (!BILD_TYPEN.includes(bild.type)) throw new Error('Das ist kein unterstütztes Bild.');
        const res = await fetch(`/api/stufen/${stufeId}/abizeitung/portraet`, {
          method: 'POST', headers: { 'content-type': bild.type }, body: bild,
        });
        if (!res.ok) {
          const inhalt = await res.json().catch(() => null);
          throw new Error(inhalt?.fehler?.nachricht ?? 'Das Hochladen hat nicht geklappt.');
        }
        melden('Porträt gespeichert.');
        await neuZeichnen();
      }),
    });

    const entfernen = el('button', {
      text: 'Entfernen', disabled: !bearbeitbar,
      onclick: () => beiKlick(entfernen, portraetFehler, async () => {
        if (!confirm('Dein Porträt entfernen?')) return;
        await api.delete(`/stufen/${stufeId}/abizeitung/portraet`);
        melden('Porträt entfernt.');
        await neuZeichnen();
      }),
    });

    portraetPlatz.replaceChildren(
      portraetId
        ? el('img', {
          klasse: 'portraet',
          src: `/api/stufen/${stufeId}/abizeitung/fotos/${portraetId}/datei`,
          alt: 'Dein Porträt für den Steckbrief',
        })
        : el('p', { klasse: 'leer', text: 'Noch kein Bild hinterlegt.' }),
      el('label', {}, 'Bild auswählen', auswahl),
      portraetFehler,
      el('div', { klasse: 'knopfreihe' }, hochladen, portraetId ? entfernen : null));
  }
  portraetZeigen(eigener.portraetId);

  // Jede Antwort wird einzeln gespeichert, sobald man das Feld verlässt
  function antwortFeld(frage) {
    const hinweis = el('span', { klasse: 'gedaempft' });
    const eingabe = frage.typ === 'lang'
      ? el('textarea', { rows: 3, maxLength: 600, value: frage.antwort, disabled: !bearbeitbar })
      : el('input', { maxLength: 120, value: frage.antwort, disabled: !bearbeitbar });

    let gespeichert = frage.antwort;
    eingabe.addEventListener('blur', async () => {
      if (eingabe.value === gespeichert) return;
      hinweis.textContent = 'Speichert…';
      try {
        const antwort = await api.put(`/stufen/${stufeId}/abizeitung/steckbrief/${frage.id}`, { antwort: eingabe.value });
        gespeichert = antwort.antwort;
        eingabe.value = antwort.antwort;
        hinweis.textContent = 'Gespeichert';
        setTimeout(() => { hinweis.textContent = ''; }, 2000);
      } catch (f) {
        hinweis.textContent = '';
        fehler.textContent = f.message;
        fehler.hidden = false;
      }
    });

    return el('label', {}, frage.text, eingabe, hinweis);
  }

  const fremdAnzeige = el('div');
  const auswahl = el('select', {
    onchange: async (e) => {
      fremdAnzeige.replaceChildren();
      if (!e.target.value) return;
      const brief = await api.get(`/stufen/${stufeId}/abizeitung/steckbriefe/${e.target.value}`);
      if (brief.portraetId) {
        fremdAnzeige.append(el('img', {
          klasse: 'portraet',
          src: `/api/stufen/${stufeId}/abizeitung/fotos/${brief.portraetId}/datei`,
          alt: 'Porträt',
          loading: 'lazy',
        }));
      }
      fremdAnzeige.append(el('table', {}, el('tbody', {},
        brief.antworten.map((a) => el('tr', {},
          el('td', {}, el('div', { klasse: 'gedaempft', text: a.text }),
            el('div', { text: a.antwort || '—' })))))));
    },
  }, el('option', { value: '', text: 'Person auswählen…' }),
    mitglieder.map((m) => el('option', { value: m.benutzerId, text: m.benutzername })));

  return el('div', {},
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Mein Porträt' }),
      el('p', { klasse: 'gedaempft', text: 'Das Bild erscheint bei deinem Steckbrief in der Zeitung. Alle in der Stufe können es sehen.' }),
      portraetPlatz),

    el('section', { klasse: 'karte' },
      el('h2', { text: 'Mein Steckbrief' }),
      bearbeitbar
        ? el('p', { klasse: 'gedaempft', text: 'Deine Antworten werden automatisch gespeichert, sobald du ein Feld verlässt.' })
        : phasenHinweis(u.phase),
      fehler,
      eigener.antworten.length === 0
        ? el('p', { klasse: 'leer', text: 'Die Redaktion hat noch keine Fragen angelegt.' })
        : el('div', {}, eigener.antworten.map(antwortFeld))),

    el('section', { klasse: 'karte' },
      el('h2', { text: 'Steckbriefe der anderen' }),
      auswahl,
      fremdAnzeige));
}

export async function schreibenSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const eigeneId = zustand.benutzer.id;
  const [u, meine, { mitglieder }, lehrerAntwort] = await Promise.all([
    api.get(`/stufen/${stufeId}/abizeitung/uebersicht`),
    api.get(`/stufen/${stufeId}/abizeitung/beitraege/meine`),
    mitgliederFeld(stufeId, eigeneId),
    api.get(`/stufen/${stufeId}/abizeitung/lehrer`),
  ]);

  const sammeln = u.phase === 'sammeln';
  const fehler = fehlerFeld();

  const typ = el('select', {},
    el('option', { value: 'kommentar', text: 'Kommentar über jemanden' }),
    el('option', { value: 'zitat', text: 'Zitat' }));

  // Eine einzige Auswahl für das Ziel. Früher gab es daneben ein zweites Feld für
  // Namen außerhalb der Stufe – dabei konnte ein widersprüchlicher Zustand entstehen
  // (Art "Kommentar", aber ein Lehrername eingetragen), den der Server dann ablehnte.
  const AUSSERHALB = 'ausserhalb';
  const person = el('select', {});
  const freierName = el('input', { maxLength: 60, placeholder: 'z. B. Herr Müller' });
  const freierNameLabel = el('label', { hidden: true }, 'Name', freierName);

  const lehrkraefte = lehrerAntwort.lehrer;

  function zieleAufbauen() {
    const vorher = person.value;
    // Lehrkräfte kann man zitieren, aber nicht kommentieren:
    // sie sind keine Mitglieder und könnten sich nicht wehren.
    const fuerZitat = typ.value === 'zitat';
    person.replaceChildren(
      el('option', { value: '', text: 'Person auswählen…' }),
      el('optgroup', { label: 'Aus der Stufe' },
        mitglieder.map((m) => el('option', { value: m.benutzerId, text: m.benutzername }))),
      ...(fuerZitat && lehrkraefte.length > 0
        ? [el('optgroup', { label: 'Lehrkräfte' },
          lehrkraefte.map((l) => el('option', {
            value: `lehrer:${l.id}`,
            text: l.fach ? `${l.name} (${l.fach})` : l.name,
          })))]
        : []),
      ...(fuerZitat ? [el('option', { value: AUSSERHALB, text: 'Jemand anderes…' })] : []));
    person.value = [...person.options].some((o) => o.value === vorher) ? vorher : '';
    zielFeldAktualisieren();
  }

  function zielFeldAktualisieren() {
    const extern = person.value === AUSSERHALB;
    freierNameLabel.hidden = !extern;
    // Wird das Feld ausgeblendet, muss auch sein Inhalt weg – sonst wird
    // beim Abschicken ein Name mitgeschickt, den niemand mehr sieht.
    if (!extern) freierName.value = '';
  }

  typ.addEventListener('change', zieleAufbauen);
  person.addEventListener('change', zielFeldAktualisieren);
  zieleAufbauen();

  const text = el('textarea', { rows: 3, maxLength: 500, placeholder: 'Was möchtest du schreiben?' });
  const senden = el('button', { klasse: 'haupt', type: 'submit', text: 'Abschicken' });

  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(senden, fehler, async () => {
        const extern = person.value === AUSSERHALB;
        const lehrerId = person.value.startsWith('lehrer:') ? Number(person.value.slice(7)) : null;
        if (!person.value) {
          throw new Error(typ.value === 'zitat'
            ? 'Bitte wähle aus, von wem das Zitat stammt.'
            : 'Bitte wähle aus, über wen der Kommentar geht.');
        }
        if (extern && freierName.value.trim() === '') {
          throw new Error('Bitte trag den Namen ein, zum Beispiel „Herr Müller“.');
        }
        await api.post(`/stufen/${stufeId}/abizeitung/beitraege`, {
          typ: typ.value,
          ueberBenutzerId: extern || lehrerId ? undefined : Number(person.value),
          ueberLehrerId: lehrerId ?? undefined,
          ueberName: extern ? freierName.value : undefined,
          text: text.value,
        });
        melden('Beitrag gespeichert.');
        await neuZeichnen();
      });
    },
  },
    el('label', {}, 'Art', typ),
    el('label', {}, 'Über wen geht es?', person),
    freierNameLabel,
    el('label', {}, 'Text', text),
    fehler,
    senden);

  function meinBeitrag(b) {
    const bearbeiten = el('button', {
      klasse: 'klein', text: 'Ändern',
      onclick: () => {
        const neu = prompt('Neuer Text:', b.text);
        if (neu === null) return;
        beiKlick(bearbeiten, fehler, async () => {
          await api.put(`/stufen/${stufeId}/abizeitung/beitraege/${b.id}`, { text: neu });
          await neuZeichnen();
        });
      },
    });
    const zurueck = el('button', {
      klasse: 'klein gefahr', text: 'Zurückziehen',
      onclick: () => beiKlick(zurueck, fehler, async () => {
        if (!confirm('Beitrag wirklich zurückziehen?')) return;
        await api.delete(`/stufen/${stufeId}/abizeitung/beitraege/${b.id}`);
        melden('Zurückgezogen.');
        await neuZeichnen();
      }),
    });

    return el('tr', { klasse: b.status === 'gemeldet' ? 'geloescht' : '' },
      el('td', {},
        el('div', { text: b.text }),
        el('div', { klasse: 'gedaempft', text: `${b.typ === 'zitat' ? 'Zitat' : 'Kommentar'} über ${b.ueber} · ${zeitpunkt(b.erstelltAm)}` }),
        b.status === 'gemeldet'
          ? el('div', { klasse: 'gedaempft', text: 'Wurde gemeldet und wird von der Redaktion geprüft.' })
          : null),
      sammeln && b.status !== 'gemeldet'
        ? el('td', {}, el('div', { klasse: 'knopfreihe' }, bearbeiten, zurueck))
        : el('td'));
  }

  return el('div', {},
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Kommentar oder Zitat schreiben' }),
      sammeln
        ? el('p', { klasse: 'gedaempft', text: 'Dein Name wird nicht mit veröffentlicht. Die betroffene Person sieht den Beitrag vor dem Druck und kann ihn melden.' })
        : phasenHinweis(u.phase),
      sammeln ? form : null),

    el('section', { klasse: 'karte' },
      el('h2', { text: `Meine Beiträge (${meine.beitraege.length})` }),
      meine.beitraege.length === 0
        ? el('p', { klasse: 'leer', text: 'Du hast noch nichts geschrieben.' })
        : el('table', {}, el('tbody', {}, meine.beitraege.map(meinBeitrag)))));
}

export async function ueberMichSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const [u, antwort] = await Promise.all([
    api.get(`/stufen/${stufeId}/abizeitung/uebersicht`),
    api.get(`/stufen/${stufeId}/abizeitung/beitraege/ueber-mich`),
  ]);
  const fehler = fehlerFeld();

  function zeile(b) {
    const melden_ = el('button', {
      klasse: 'klein gefahr', text: 'Melden',
      onclick: () => {
        const grund = prompt('Warum möchtest du den Beitrag melden? (freiwillig)', '');
        if (grund === null) return;
        beiKlick(melden_, fehler, async () => {
          await api.post(`/stufen/${stufeId}/abizeitung/beitraege/${b.id}/melden`, { grund });
          melden('Gemeldet. Die Redaktion schaut sich das an.');
          await neuZeichnen();
        });
      },
    });

    const art = { zitat: 'Zitat', foto: 'Foto', kommentar: 'Kommentar' }[b.typ] ?? b.typ;
    return el('tr', {},
      el('td', {},
        b.typ === 'foto'
          ? el('img', {
            klasse: 'foto-klein',
            src: `/api/stufen/${stufeId}/abizeitung/fotos/${b.id}/datei`,
            alt: b.text || 'Foto, auf dem du markiert bist',
            loading: 'lazy',
          })
          : null,
        b.text ? el('div', { text: b.text }) : null,
        el('div', { klasse: 'gedaempft', text: art }),
        b.status === 'gemeldet'
          ? el('div', { klasse: 'gedaempft', text: `Gemeldet am ${zeitpunkt(b.gemeldetAm)}. Die Redaktion entscheidet.` })
          : null),
      el('td', {}, b.status === 'gemeldet' || u.phase === 'abgeschlossen' ? null : melden_));
  }

  return el('section', { klasse: 'karte' },
    el('h2', { text: 'Was über mich geschrieben wurde' }),
    el('p', { klasse: 'gedaempft', text: 'Beiträge werden anonym gedruckt. Auch du erfährst nicht, von wem sie stammen. Wenn dich etwas verletzt, melde es – dann prüft die Redaktion es und sieht dabei auch, wer es geschrieben hat.' }),
    fehler,
    antwort.beitraege.length === 0
      ? el('p', { klasse: 'leer', text: 'Bisher hat niemand etwas über dich geschrieben.' })
      : el('table', {}, el('tbody', {}, antwort.beitraege.map(zeile))));
}

export async function fotosSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const eigeneId = zustand.benutzer.id;
  const [u, antwort, { mitglieder }] = await Promise.all([
    api.get(`/stufen/${stufeId}/abizeitung/uebersicht`),
    api.get(`/stufen/${stufeId}/abizeitung/fotos`),
    mitgliederFeld(stufeId, eigeneId, { alleAnzeigen: true }),
  ]);

  const sammeln = u.phase === 'sammeln';
  // Zwei getrennte Felder: eines im Formular, eines bei der Galerie.
  // Ein einzelnes Element kann nur an einer Stelle stehen – und das Formular
  // fehlt in der Prüfphase ganz, dann wäre eine Meldung dort unsichtbar.
  const fehler = fehlerFeld();
  const galerieFehler = fehlerFeld();

  const datei = el('input', { type: 'file', accept: BILD_TYPEN.join(',') });
  const beschreibung = el('input', { maxLength: 500, placeholder: 'z. B. Kursfahrt nach Berlin' });
  const person = el('select', {},
    el('option', { value: '', text: 'niemanden besonders' }),
    mitglieder.map((m) => el('option', { value: m.benutzerId, text: m.benutzername })));
  const hochladen = el('button', { klasse: 'haupt', type: 'submit', text: 'Foto hochladen' });

  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(hochladen, fehler, async () => {
        const bild = datei.files?.[0];
        if (!bild) throw new Error('Bitte wähle zuerst ein Bild aus.');
        if (bild.size > MAX_FOTO_BYTES) {
          throw new Error(`Das Bild ist zu groß (${Math.round(bild.size / 1024 / 1024)} MB). Erlaubt sind 8 MB.`);
        }
        if (!BILD_TYPEN.includes(bild.type)) {
          throw new Error('Das ist kein unterstütztes Bild. Erlaubt sind JPEG, PNG, WebP und HEIC.');
        }

        const frage = frageBauen({ beschreibung: beschreibung.value, ueberBenutzerId: person.value });
        // Das Bild geht roh im Anfragekörper mit, die Angaben stehen in der Adresse
        const res = await fetch(`/api/stufen/${stufeId}/abizeitung/fotos${frage}`, {
          method: 'POST',
          headers: { 'content-type': bild.type },
          body: bild,
        });
        if (!res.ok) {
          const inhalt = await res.json().catch(() => null);
          throw new Error(inhalt?.fehler?.nachricht ?? 'Das Hochladen hat nicht geklappt.');
        }
        melden('Foto hochgeladen.');
        await neuZeichnen();
      });
    },
  },
    el('label', {}, 'Bild', datei,
      el('span', { klasse: 'gedaempft', text: 'JPEG, PNG, WebP oder HEIC, bis 8 MB.' })),
    el('label', {}, 'Bildunterschrift (freiwillig)', beschreibung),
    el('label', {}, 'Wer ist darauf zu sehen?', person,
      el('span', { klasse: 'gedaempft', text: 'Wer hier steht, sieht das Foto unter „Über mich“ und kann es melden.' })),
    fehler,
    hochladen);

  function kachelMitKnopf(b) {
    const darfWeg = u.istRedaktion && u.phase !== 'abgeschlossen';
    const entfernen = el('button', {
      klasse: 'klein gefahr', text: 'Entfernen',
      onclick: () => beiKlick(entfernen, galerieFehler, async () => {
        if (!confirm('Dieses Foto aus der Abizeitung nehmen?\n\nDie Bilddatei wird dabei gelöscht.')) return;
        await api.delete(`/stufen/${stufeId}/abizeitung/moderation/beitraege/${b.id}`);
        melden('Foto entfernt.');
        await neuZeichnen();
      }),
    });
    return bildKachel(stufeId, b, darfWeg ? el('div', { klasse: 'knopfreihe' }, entfernen) : null);
  }

  return el('div', {},
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Foto hinzufügen' }),
      sammeln ? form : phasenHinweis(u.phase)),
    el('section', { klasse: 'karte' },
      el('h2', { text: `Fotos (${antwort.fotos.length})` }),
      galerieFehler,
      antwort.fotos.length === 0
        ? el('p', { klasse: 'leer', text: 'Noch keine Fotos.' })
        : el('div', { klasse: 'galerie' }, antwort.fotos.map(kachelMitKnopf))));
}

export async function umfragenSeite(zustand, { neuZeichnen }) {
  const stufeId = zustand.stufe.id;
  const eigeneId = zustand.benutzer.id;
  const [antwort, { mitglieder }, lehrerAntwort] = await Promise.all([
    api.get(`/stufen/${stufeId}/abizeitung/umfragen`),
    mitgliederFeld(stufeId, eigeneId, { alleAnzeigen: true }),
    api.get(`/stufen/${stufeId}/abizeitung/lehrer`),
  ]);
  const fehler = fehlerFeld();
  const sammeln = antwort.phase === 'sammeln';

  function ergebnisTabelle(ergebnis) {
    const hoechste = Math.max(1, ...ergebnis.map((e) => e.stimmen));
    return el('table', {}, el('tbody', {},
      ergebnis.map((e) => el('tr', {},
        el('td', {},
          el('div', { text: e.name }),
          el('div', { klasse: 'balken' }, el('div', { style: `width: ${(e.stimmen / hoechste) * 100}%` }))),
        el('td', { klasse: 'betrag', text: String(e.stimmen) })))));
  }

  function umfrageKarte(u) {
    const teile = [el('h2', { text: u.frage })];

    if (u.geschlossen) {
      teile.push(el('p', { klasse: 'gedaempft', text: `Geschlossen · ${mehrzahl(u.abgegebeneStimmen, 'Stimme', 'Stimmen')}` }));
    } else if (sammeln) {
      const waehlen = (daten, knopf) => beiKlick(knopf, fehler, async () => {
        await api.post(`/stufen/${stufeId}/abizeitung/umfragen/${u.id}/stimme`, daten);
        melden('Stimme gespeichert.');
        await neuZeichnen();
      });

      if (u.typ === 'person' || u.typ === 'lehrer') {
        const lehrerUmfrage = u.typ === 'lehrer';
        const liste = lehrerUmfrage
          ? lehrerAntwort.lehrer.map((l) => ({
            id: l.id, text: l.fach ? `${l.name} (${l.fach})` : l.name,
            gewaehlt: u.meineStimme?.zielLehrerId === l.id,
          }))
          : mitglieder.map((m) => ({
            id: m.benutzerId, text: m.benutzername,
            gewaehlt: u.meineStimme?.zielBenutzerId === m.benutzerId,
          }));

        const auswahl = el('select', {},
          el('option', { value: '', text: lehrerUmfrage ? 'Lehrkraft auswählen…' : 'Person auswählen…' }),
          liste.map((e) => el('option', { value: e.id, text: e.text, selected: e.gewaehlt })));
        const knopf = el('button', {
          klasse: 'haupt', text: u.meineStimme ? 'Stimme ändern' : 'Abstimmen',
          onclick: () => {
            const wert = auswahl.value ? Number(auswahl.value) : undefined;
            waehlen(lehrerUmfrage ? { zielLehrerId: wert } : { zielBenutzerId: wert }, knopf);
          },
        });
        teile.push(el('label', {}, 'Deine Stimme', auswahl), knopf);
      } else {
        teile.push(el('div', { klasse: 'knopfreihe' }, u.optionen.map((o) => {
          const knopf = el('button', {
            klasse: u.meineStimme?.optionId === o.id ? 'haupt' : '',
            text: o.text,
            onclick: () => waehlen({ optionId: o.id }, knopf),
          });
          return knopf;
        })));
      }

      teile.push(el('p', { klasse: 'gedaempft', text: u.meineStimme
        ? `Du hast abgestimmt. ${mehrzahl(u.abgegebeneStimmen, 'Stimme', 'Stimmen')} insgesamt. Wie es ausgegangen ist, seht ihr, sobald die Redaktion die Abstimmung schließt.`
        : `Bisher ${mehrzahl(u.abgegebeneStimmen, 'Stimme', 'Stimmen')}.` }));
    } else {
      teile.push(el('p', { klasse: 'gedaempft', text: 'Die Abstimmung ist vorbei.' }));
    }

    if (antwort.istRedaktion && antwort.phase !== 'abgeschlossen') {
      const schalten = el('button', {
        klasse: 'klein', text: u.geschlossen ? 'Wieder öffnen' : 'Abstimmung schließen',
        onclick: () => beiKlick(schalten, fehler, async () => {
          await api.put(`/stufen/${stufeId}/abizeitung/umfragen/${u.id}`, { geschlossen: !u.geschlossen });
          melden(u.geschlossen ? 'Wieder geöffnet.' : 'Geschlossen – jetzt sehen alle das Ergebnis.');
          await neuZeichnen();
        }),
      });
      const loeschen = el('button', {
        klasse: 'klein gefahr', text: 'Löschen',
        onclick: () => beiKlick(loeschen, fehler, async () => {
          if (!confirm(`Umfrage „${u.frage}“ löschen?\n\nAlle Stimmen gehen verloren.`)) return;
          await api.delete(`/stufen/${stufeId}/abizeitung/umfragen/${u.id}`);
          melden('Umfrage gelöscht.');
          await neuZeichnen();
        }),
      });
      teile.push(el('div', { klasse: 'knopfreihe' }, schalten, loeschen));
    }

    if (u.ergebnis) {
      teile.push(el('h2', { text: 'Ergebnis' }));
      if (antwort.istRedaktion && !u.geschlossen) {
        teile.push(el('p', { klasse: 'gedaempft', text: 'Zwischenstand – nur die Redaktion sieht ihn.' }));
      }
      teile.push(u.ergebnis.length === 0
        ? el('p', { klasse: 'leer', text: 'Noch keine Stimmen.' })
        : ergebnisTabelle(u.ergebnis));
    }

    return el('section', { klasse: 'karte' }, teile);
  }

  const verwaltung = antwort.istRedaktion && antwort.phase !== 'abgeschlossen'
    ? await umfragenVerwaltenKarte(zustand, neuZeichnen, fehler)
    : null;

  return el('div', {},
    fehler,
    verwaltung,
    antwort.umfragen.length === 0
      ? el('section', { klasse: 'karte' },
        el('h2', { text: 'Umfragen' }),
        el('p', { klasse: 'leer', text: 'Die Redaktion hat noch keine Umfragen angelegt.' }))
      : antwort.umfragen.map(umfrageKarte));
}
