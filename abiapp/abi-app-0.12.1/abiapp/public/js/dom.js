// Kleiner Baukasten für die Oberfläche.
// Texte werden immer über textContent gesetzt, nie über innerHTML –
// so kann eine Beschreibung wie "<script>" keinen Schaden anrichten.
export function el(tag, eigenschaften = {}, ...kinder) {
  const knoten = document.createElement(tag);
  for (const [name, wert] of Object.entries(eigenschaften)) {
    if (wert === undefined || wert === null || wert === false) continue;
    if (name === 'klasse') knoten.className = wert;
    else if (name === 'text') knoten.textContent = wert;
    else if (name.startsWith('on')) knoten.addEventListener(name.slice(2).toLowerCase(), wert);
    else if (name in knoten && name !== 'list') knoten[name] = wert;
    else knoten.setAttribute(name, wert);
  }
  for (const kind of kinder.flat(3)) {
    if (kind === null || kind === undefined || kind === false) continue;
    knoten.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  }
  return knoten;
}

export const leeren = (knoten) => { knoten.replaceChildren(); return knoten; };

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (cent) => euroFormat.format((cent ?? 0) / 100);
// Für Eingabefelder: 1250 -> "12,50"
export const centAlsFeld = (cent) => (cent / 100).toFixed(2).replace('.', ',');

const prozentFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
export const prozent = (wert) => prozentFormat.format(wert ?? 0);

const datumFormat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const datum = (iso) => (iso ? datumFormat.format(new Date(iso + 'T00:00:00')) : '');
export const zeitpunkt = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '');
export const heute = () => new Date().toLocaleDateString('sv-SE'); // sv-SE liefert YYYY-MM-DD

// "1 Stimme" statt "1 Stimmen"
export const mehrzahl = (anzahl, einzahl, mehrzahlWort) =>
  `${anzahl} ${anzahl === 1 ? einzahl : mehrzahlWort}`;

let meldungsZeit = null;
export function melden(text) {
  const kasten = document.getElementById('meldung');
  kasten.textContent = text;
  kasten.hidden = false;
  clearTimeout(meldungsZeit);
  meldungsZeit = setTimeout(() => { kasten.hidden = true; }, 3500);
}

export const fehlerFeld = () => el('p', { klasse: 'fehler', hidden: true });

export function fehlerZeigen(feld, fehler) {
  feld.textContent = fehler?.message ?? String(fehler);
  feld.hidden = false;
}

// Verhindert Doppelklicks, während der Server antwortet
export async function beiKlick(knopf, feld, aktion) {
  if (feld) feld.hidden = true;
  knopf.disabled = true;
  try {
    await aktion();
  } catch (fehler) {
    if (feld) fehlerZeigen(feld, fehler);
    else melden(fehler.message);
  } finally {
    knopf.disabled = false;
  }
}
