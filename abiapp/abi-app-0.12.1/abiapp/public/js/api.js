// Alle Anfragen an den Server. Der Sitzungstoken steckt im Cookie und wird
// automatisch mitgeschickt – JavaScript kommt nicht an ihn heran.
export class ApiFehler extends Error {
  constructor(code, nachricht, status) {
    super(nachricht);
    this.code = code;
    this.status = status;
  }
}

async function anfrage(methode, pfad, daten) {
  let antwort;
  try {
    antwort = await fetch('/api' + pfad, {
      method: methode,
      headers: daten === undefined ? {} : { 'content-type': 'application/json' },
      body: daten === undefined ? undefined : JSON.stringify(daten),
    });
  } catch {
    throw new ApiFehler('OFFLINE', 'Keine Verbindung zum Server. Bist du online?', 0);
  }

  const text = await antwort.text();
  let inhalt = null;
  try { inhalt = text ? JSON.parse(text) : null; } catch { inhalt = null; }

  if (!antwort.ok) {
    const f = inhalt?.fehler;
    throw new ApiFehler(f?.code ?? 'UNBEKANNT', f?.nachricht ?? 'Unerwarteter Fehler.', antwort.status);
  }
  return inhalt;
}

// Baut "?a=1&b=2" und lässt leere Werte weg
export function frage(werte) {
  const p = new URLSearchParams();
  for (const [name, wert] of Object.entries(werte)) {
    if (wert !== undefined && wert !== null && wert !== '') p.set(name, String(wert));
  }
  const text = p.toString();
  return text ? '?' + text : '';
}

export const api = {
  get: (pfad) => anfrage('GET', pfad),
  post: (pfad, daten = {}) => anfrage('POST', pfad, daten),
  put: (pfad, daten = {}) => anfrage('PUT', pfad, daten),
  delete: (pfad, daten = {}) => anfrage('DELETE', pfad, daten),
};
