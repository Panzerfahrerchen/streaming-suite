// The server sends English messages; the panel shows German.
const TEXT = {
  'port and source are required': 'Port und Kamera-Quelle sind nötig',
  'invalid JSON body': 'Ungültige Eingabe',
  'cross-origin request': 'Anfrage von einer anderen Seite abgelehnt',
  'only available on this computer': 'Nur auf diesem Computer möglich',
  'WebSocket is not available (needs Node 22+)': 'WebSocket nicht verfügbar (braucht Node 22 oder neuer)',
  'invalid host or port': 'Port ungültig',
  'OBS needs a password': 'OBS braucht ein Passwort',
  'wrong OBS WebSocket password': 'Falsches OBS-WebSocket-Passwort',
  'OBS not reachable (is it running with the WebSocket server on?)': 'OBS nicht erreichbar (läuft es mit eingeschaltetem WebSocket-Server?)',
  'OBS is not connected': 'OBS ist nicht verbunden',
  'OBS did not answer': 'OBS antwortet nicht',
  'keystore unavailable': 'Der Schlüsselspeicher ist nicht verfügbar oder gesperrt. Das OBS-Passwort kann nicht gespeichert werden',
  'OBS authentication is off': 'In OBS ist die Authentifizierung aus. Schalte sie in den WebSocket-Servereinstellungen ein, damit nicht jeder OBS steuern kann.',
  'password required': 'Aus Sicherheitsgründen ist ein Passwort nötig.',
  'OBS not configured': 'OBS ist noch nicht eingerichtet',
  'OBS check failed': 'Die OBS-Prüfung ist fehlgeschlagen',
  'internal': 'Interner Fehler'
};

export function obsErrorText(message?: string | null) {
  if (!message) return 'Speichern fehlgeschlagen';
  // an unknown message (or an inherited member) is looked up as before
  return TEXT[message as keyof typeof TEXT] || 'Fehler: ' + message;
}
