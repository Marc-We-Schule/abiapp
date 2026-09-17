// Einheitlicher Fehlertyp des Kerns.
// code   = maschinenlesbar (für die Oberfläche)
// status = passender HTTP-Status (für den späteren Express-Server)
export class KernFehler extends Error {
  constructor(code, status, nachricht) {
    super(nachricht);
    this.name = 'KernFehler';
    this.code = code;
    this.status = status;
  }
}

export const keinZugriff = () =>
  new KernFehler('KEIN_ZUGRIFF', 403, 'Du hast keinen Zugriff auf diese Stufe.');

export const nurAdmin = () =>
  new KernFehler('NUR_ADMIN', 403, 'Das dürfen nur Admins.');
