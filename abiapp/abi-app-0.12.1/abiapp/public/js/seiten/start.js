import { api } from '../api.js';
import { el, fehlerFeld, beiKlick, melden } from '../dom.js';

// Ein Formular mit Titel, Feldern und einem Knopf
function formular({ titel, hinweis, felder, knopfText, absenden }) {
  const fehler = fehlerFeld();
  const eingaben = {};

  const labels = felder.map((feld) => {
    const eingabe = el('input', {
      type: feld.typ ?? 'text',
      name: feld.name,
      autocomplete: feld.autocomplete ?? 'off',
      placeholder: feld.platzhalter ?? '',
      maxLength: feld.maxLaenge ?? 200,
    });
    eingaben[feld.name] = eingabe;
    return el('label', {}, feld.beschriftung, eingabe,
      feld.hinweis ? el('span', { klasse: 'gedaempft', text: feld.hinweis }) : null);
  });

  const knopf = el('button', { klasse: 'haupt', type: 'submit', text: knopfText });
  const werte = () => Object.fromEntries(Object.entries(eingaben).map(([n, e]) => [n, e.value]));

  const form = el('form', {
    onsubmit: (ereignis) => {
      ereignis.preventDefault();
      beiKlick(knopf, fehler, () => absenden(werte()));
    },
  }, labels, fehler, knopf);

  return el('section', { klasse: 'karte' },
    el('h2', { text: titel }),
    hinweis ? el('p', { klasse: 'gedaempft', text: hinweis }) : null,
    form);
}

export function startSeite(zustand, { neuLaden }) {
  const behaelter = el('div');
  const zeige = (name) => { behaelter.replaceChildren(...bereiche[name]()); };

  const umschalter = (text, ziel) =>
    el('p', {}, el('button', { klasse: 'klein', text, onclick: () => zeige(ziel) }));

  const bereiche = {
    beitreten: () => [
      el('h1', { text: 'Abi-Kasse' }),
      formular({
        titel: 'Mit Code beitreten',
        hinweis: 'Du hast einen Beitrittscode von deiner Stufe bekommen? Dann leg dir hier direkt ein Konto an.',
        felder: [
          { name: 'code', beschriftung: 'Beitrittscode', platzhalter: 'ABCD-2345', maxLaenge: 20 },
          { name: 'benutzername', beschriftung: 'Dein Name', platzhalter: 'Vorname Nachname', autocomplete: 'username' },
          {
            name: 'passwort', beschriftung: 'Passwort (freiwillig)', typ: 'password', autocomplete: 'new-password',
            hinweis: 'Nur nötig, wenn du die Kasse auch auf anderen Geräten sehen willst. Kannst du später nachtragen.',
          },
        ],
        knopfText: 'Beitreten',
        absenden: async (werte) => {
          await api.post('/beitreten', {
            code: werte.code,
            benutzername: werte.benutzername,
            passwort: werte.passwort || undefined,
          });
          melden('Willkommen!');
          await neuLaden();
        },
      }),
      umschalter('Ich habe schon ein Konto → anmelden', 'anmelden'),
      umschalter('Neue Stufe anlegen', 'registrieren'),
    ],

    anmelden: () => [
      el('h1', { text: 'Anmelden' }),
      formular({
        titel: 'Mit Konto anmelden',
        felder: [
          { name: 'benutzername', beschriftung: 'Name', autocomplete: 'username' },
          { name: 'passwort', beschriftung: 'Passwort', typ: 'password', autocomplete: 'current-password' },
        ],
        knopfText: 'Anmelden',
        absenden: async (werte) => {
          await api.post('/anmelden', werte);
          await neuLaden();
        },
      }),
      umschalter('Ich habe einen Beitrittscode', 'beitreten'),
      umschalter('Passwort vergessen? Reset-Code vom Admin einlösen', 'reset'),
    ],

    registrieren: () => [
      el('h1', { text: 'Neue Stufe anlegen' }),
      formular({
        titel: 'Konto anlegen',
        hinweis: 'Du wirst damit Admin und kannst danach den Beitrittscode an deine Stufe weitergeben. Ein Passwort ist hier Pflicht.',
        felder: [
          { name: 'benutzername', beschriftung: 'Dein Name', autocomplete: 'username' },
          { name: 'passwort', beschriftung: 'Passwort (mind. 8 Zeichen)', typ: 'password', autocomplete: 'new-password' },
        ],
        knopfText: 'Konto anlegen',
        absenden: async (werte) => {
          await api.post('/konto/registrieren', werte);
          await neuLaden();
        },
      }),
      umschalter('Zurück', 'beitreten'),
    ],

    reset: () => [
      el('h1', { text: 'Passwort zurücksetzen' }),
      formular({
        titel: 'Reset-Code einlösen',
        hinweis: 'Den Code bekommst du von einem Admin deiner Stufe. Er gilt 24 Stunden und nur einmal.',
        felder: [
          { name: 'benutzername', beschriftung: 'Dein Name', autocomplete: 'username' },
          { name: 'code', beschriftung: 'Reset-Code', platzhalter: 'ABCD-2345-EFGH', maxLaenge: 30 },
          { name: 'neuesPasswort', beschriftung: 'Neues Passwort', typ: 'password', autocomplete: 'new-password' },
        ],
        knopfText: 'Passwort setzen',
        absenden: async (werte) => {
          await api.post('/reset', werte);
          melden('Neues Passwort gesetzt.');
          await neuLaden();
        },
      }),
      umschalter('Zurück zum Anmelden', 'anmelden'),
    ],
  };

  zeige(zustand.benutzer ? 'beitreten' : 'beitreten');
  return behaelter;
}

// Angemeldet, aber (noch) in keiner Stufe
export function keineStufeSeite(zustand, { neuLaden }) {
  const fehler = fehlerFeld();
  const codeFeld = el('input', { placeholder: 'ABCD-2345', maxLength: 20 });
  const nameFeld = el('input', { placeholder: 'Abi 2027', maxLength: 60 });

  const beitreten = el('button', {
    klasse: 'haupt', text: 'Beitreten',
    onclick: () => beiKlick(beitreten, fehler, async () => {
      await api.post('/beitreten', { code: codeFeld.value });
      await neuLaden();
    }),
  });

  const anlegen = el('button', {
    text: 'Stufe anlegen',
    onclick: () => beiKlick(anlegen, fehler, async () => {
      await api.post('/stufen', { name: nameFeld.value });
      melden('Stufe angelegt.');
      await neuLaden();
    }),
  });

  return el('div', {},
    el('h1', { text: `Hallo ${zustand.benutzer.benutzername}` }),
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Einer Stufe beitreten' }),
      el('label', {}, 'Beitrittscode', codeFeld),
      beitreten),
    el('section', { klasse: 'karte' },
      el('h2', { text: 'Oder eine neue Stufe anlegen' }),
      el('label', {}, 'Name der Stufe', nameFeld),
      anlegen),
    fehler);
}
