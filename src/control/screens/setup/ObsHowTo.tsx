// The step-by-step OBS setup text, shared by the panel card and the wizard.
export default function ObsHowTo() {
  return (
    <>
      <ol className="steps" style={{ margin: '10px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6, color: 'var(--body)', fontSize: 14 }}>
        <li><strong>Kamera in OBS hinzufügen.</strong> Im Feld <em>Quellen</em> auf <strong>+</strong> klicken, <strong>Videoaufnahmegerät</strong> wählen, die Webcam auswählen und einen Namen vergeben (zum Beispiel <em>Kamera</em>). Merk dir den Namen.</li>
        <li><strong>Hinter das Overlay legen.</strong> In den Szenen <em>Game</em> und <em>Just Chatting</em> die Kamera in der Quellen-Liste <strong>unter</strong> die Browser-Quelle ziehen. Die Szene ist dort durchsichtig, wo die Kamera hin soll.</li>
        <li><strong>WebSocket-Server einschalten.</strong> In OBS <strong>Werkzeuge › WebSocket-Servereinstellungen</strong> öffnen, <strong>WebSocket-Server aktivieren</strong> anhaken und <strong>OK</strong> klicken. Standard-Port ist <strong>4455</strong>. Aktiviere die <strong>Authentifizierung</strong> und setze ein Passwort. <strong>Verbindungsinfo anzeigen</strong> zeigt es dir.</li>
        <li><strong>Felder oben ausfüllen.</strong> Host und Port stimmen meist schon. Das Passwort aus OBS eintragen und den Kameranamen aus Schritt 1 genau so schreiben wie in OBS.</li>
        <li><strong>Auf Speichern &amp; verbinden klicken.</strong> Oben sollte <em>Verbunden</em> stehen.</li>
        <li><strong>Szenennamen prüfen.</strong> Deine OBS-Szenen sollten heißen wie hier (<em>Game</em>, <em>Just Chatting</em>). Sonst den OBS-Namen im Feld <strong>OBS-Szene</strong> der jeweiligen Szene eintragen.</li>
        <li><strong>Ausprobieren.</strong> <strong>Kamera jetzt platzieren</strong> klicken oder auf der Live-Steuerung eine andere Position wählen. Die Kamera sollte springen.</li>
      </ol>
      <p className="hint" style={{ marginTop: 10 }}><strong>Klappt nicht?</strong> „OBS nicht erreichbar“: OBS ist zu oder der WebSocket-Server aus. „Falsches Passwort“: aus <em>Verbindungsinfo anzeigen</em> neu kopieren. Kamera bewegt sich nicht: Kamera- oder Szenenname stimmt nicht, oder die Kamera ist nicht in dieser OBS-Szene.</p>
    </>
  );
}
