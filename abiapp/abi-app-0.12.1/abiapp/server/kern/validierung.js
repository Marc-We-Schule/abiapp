import { KernFehler } from './fehler.js';

export function benutzernamePruefen(eingabe) {
  const name = (typeof eingabe === 'string' ? eingabe : '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 24) {
    throw new KernFehler('BENUTZERNAME_UNGUELTIG', 400, 'Der Benutzername muss 3 bis 24 Zeichen lang sein.');
  }
  if (!/^[\p{L}\p{N} ._-]+$/u.test(name) || !/\p{L}/u.test(name)) {
    throw new KernFehler('BENUTZERNAME_UNGUELTIG', 400,
      'Erlaubt sind Buchstaben, Ziffern, Leerzeichen und . _ - (mindestens ein Buchstabe).');
  }
  return { name, schluessel: name.toLocaleLowerCase('de-DE') };
}

export function passwortFormatPruefen(passwort) {
  if (typeof passwort !== 'string' || passwort.length < 8 || passwort.length > 200) {
    throw new KernFehler('PASSWORT_UNGUELTIG', 400, 'Das Passwort muss 8 bis 200 Zeichen lang sein.');
  }
  return passwort;
}

// Leeres Feld = kein Passwort
export function optionalesPasswort(passwort) {
  if (passwort === undefined || passwort === null || passwort === '') return null;
  return passwortFormatPruefen(passwort);
}

export function stufennamePruefen(eingabe) {
  const name = (typeof eingabe === 'string' ? eingabe : '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60) {
    throw new KernFehler('STUFENNAME_UNGUELTIG', 400, 'Der Name der Stufe muss 2 bis 60 Zeichen lang sein.');
  }
  return name;
}

export function idPruefen(wert, bezeichnung = 'ID') {
  if (!Number.isSafeInteger(wert) || wert <= 0) {
    throw new KernFehler('EINGABE_UNGUELTIG', 400, `Ungültige ${bezeichnung}.`);
  }
  return wert;
}

// "12,50" / "12.50" / "1.234,56" / 12.5  ->  1250 Cent
export function betragPruefen(eingabe) {
  const ungueltig = () => new KernFehler('BETRAG_UNGUELTIG', 400,
    'Der Betrag muss größer als 0 sein, z. B. 12,50.');

  let text;
  if (typeof eingabe === 'number') {
    if (!Number.isFinite(eingabe)) throw ungueltig();
    text = eingabe.toFixed(2);
  } else if (typeof eingabe === 'string') {
    text = eingabe.replace(/[\s€]/g, '');
    if (text.includes(',')) {
      // "1.234,56": Punkte sind Tausenderpunkte, das Komma ist das Dezimaltrennzeichen
      text = text.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
      // "1.000" ohne Komma: auch hier sind es Tausenderpunkte
      text = text.replace(/\./g, '');
    }
  } else {
    throw ungueltig();
  }

  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) throw ungueltig();
  const [ganze, nachkomma = ''] = text.split('.');
  const cent = Number(ganze) * 100 + Number((nachkomma + '00').slice(0, 2));
  if (cent <= 0) throw ungueltig();
  if (cent > 100_000_000) throw new KernFehler('BETRAG_ZU_GROSS', 400, 'Der Betrag ist unrealistisch hoch.');
  return cent;
}

// Wie betragPruefen, erlaubt aber 0 (für Zielbetrag und Anfangsbestände)
export function betragAbNullPruefen(eingabe, bezeichnung = 'Betrag') {
  if (eingabe === 0 || eingabe === '0' || eingabe === '' || eingabe === null || eingabe === undefined) return 0;
  try {
    return betragPruefen(eingabe);
  } catch (fehler) {
    if (fehler.code === 'BETRAG_UNGUELTIG') {
      throw new KernFehler('BETRAG_UNGUELTIG', 400, `${bezeichnung}: bitte eine Zahl ab 0 angeben, z. B. 250,00.`);
    }
    throw fehler;
  }
}

export function datumPruefen(eingabe) {
  const fehler = new KernFehler('DATUM_UNGUELTIG', 400, 'Bitte ein gültiges Datum angeben (TT.MM.JJJJ).');
  if (typeof eingabe !== 'string') throw fehler;
  let text = eingabe.trim();
  const deutsch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  if (deutsch) {
    const [, t, m, j] = deutsch;
    text = `${j}-${m.padStart(2, '0')}-${t.padStart(2, '0')}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw fehler;
  const datum = new Date(`${text}T00:00:00Z`);
  // Fängt z. B. den 31.02. ab, den JS sonst still umrechnen würde
  if (Number.isNaN(datum.getTime()) || datum.toISOString().slice(0, 10) !== text) throw fehler;
  if (text < '2000-01-01') throw fehler;
  return text;
}

export function textFeldPruefen(eingabe, maxLaenge, bezeichnung) {
  if (eingabe === undefined || eingabe === null || eingabe === '') return '';
  if (typeof eingabe !== 'string') {
    throw new KernFehler('TEXT_UNGUELTIG', 400, `${bezeichnung} muss Text sein.`);
  }
  // Steuerzeichen raus, damit die Anzeige nicht durcheinandergerät
  const text = eingabe.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().replace(/\s+/g, ' ');
  if (text.length > maxLaenge) {
    throw new KernFehler('TEXT_ZU_LANG', 400, `${bezeichnung} darf höchstens ${maxLaenge} Zeichen lang sein.`);
  }
  return text;
}
