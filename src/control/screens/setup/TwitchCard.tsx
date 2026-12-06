import { useEffect, useState } from 'react';
import { Btn, Lbl } from '../../ui/ui.tsx';
import StatusHead from './StatusHead.tsx';
import type { TwitchData } from '../../twitch/useTwitch.ts';

const post = (url: string, body?: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });

function fmtTime(ms: number) {
  try { return new Date(ms).toLocaleTimeString('de-DE'); } catch { return ''; }
}

export default function TwitchCard({ twitch }: { twitch: TwitchData & { refresh: () => Promise<void> } }) {
  const { status, eventsub, config, hasSecret, secrets, refresh } = twitch;
  const [secret, setSecret] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [clientId, setClientId] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => { setClientId(config.clientId || ''); }, [config.clientId]);

  // ?result=… from the OAuth callback redirect, shown once and removed from the URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get('result');
    if (!r) return;
    if (r === 'denied') setNotice('Abgebrochen');
    else if (r === 'error') setNotice('Anmeldung fehlgeschlagen');
    params.delete('result');
    const q = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash);
  }, []);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch { setNotice('Speichern fehlgeschlagen'); }
    setBusy(false);
    await refresh();
  };
  const saveSecret = () => act(async () => {
    const value = secret;
    setSecret('');
    const r = await post('/api/twitch/secret', { secret: value });
    if (!r.ok) setNotice('Speichern fehlgeschlagen');
  });
  // replacing a saved secret (after "New Secret" in the console); never kept or shown
  const replaceSecret = () => act(async () => {
    const value = newSecret.trim();
    setNewSecret('');
    const r = await post('/api/twitch/secret', { secret: value });
    setNotice(r.ok ? 'Secret ersetzt' : 'Speichern fehlgeschlagen');
  });
  const saveClientId = () => act(async () => {
    const r = await post('/api/twitch/client-id', { clientId: clientId.trim() });
    if (!r.ok) setNotice('Speichern fehlgeschlagen');
  });
  const disconnect = () => act(() => post('/api/twitch/disconnect'));
  const copyRedirect = async () => {
    try { await navigator.clipboard.writeText(config.redirectUri); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (_) { /* clipboard unavailable */ }
  };

  const state = status.state;
  const locked = state === 'keystore';
  const insecure = !!secrets && secrets.state === 'insecure';
  const connected = state === 'connected';
  const hasClientId = !!(config.clientId && config.clientId.trim());
  const ready = hasSecret && hasClientId && !locked;
  const es = eventsub.state === 'connected' ? 'verbunden' : eventsub.state === 'reconnecting' ? 'verbindet neu' : eventsub.state === 'connecting' ? 'verbindet' : 'aus';
  const headText = connected ? 'Verbunden als ' + status.login
    : locked ? 'Schlüsselbund nicht verfügbar'
    : state === 'expired' ? 'Verbindung abgelaufen · neu verbinden'
    : 'Nicht verbunden · nötig für Alerts und Bot-Antworten';

  const redirectBlock = (
    <div className="lbl">
      <span>Redirect-URL</span>
      <span style={{ display: 'flex', gap: 8 }}>
        <input className="in mono" readOnly value={config.redirectUri || ''} aria-label="Redirect-URL" />
        <Btn onClick={copyRedirect}>{copied ? 'Kopiert' : 'Kopieren'}</Btn>
      </span>
      <span className="hint">Muss in der Twitch-Konsole exakt so eingetragen sein</span>
    </div>
  );

  return (
    <article id="twitch" className={'card' + (connected ? '' : ' warn')}>
      <StatusHead ok={connected} title="Twitch-Konto" text={headText} />
      {notice && <p role="alert" className="hint warn" style={{ margin: 0 }}>{notice}</p>}
      {locked && (
        <p role="alert" className="hint warn" style={{ margin: 0 }}>
          Der Schlüsselbund (macOS Keychain bzw. Windows-Datenschutz) ist nicht verfügbar oder wurde verweigert. Twitch bleibt aus, bis er wieder erreichbar ist. Entsperre ihn und starte das Tool neu. Bereits gespeicherte Zugangsdaten bleiben erhalten.
        </p>
      )}
      {insecure && (
        <p role="status" className="hint warn" style={{ margin: 0 }}>
          Zugangsdaten werden unverschlüsselt (nur Entwicklung) gespeichert. Nicht für den Stream-Betrieb verwenden.
        </p>
      )}

      {connected ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <span className="sec">BERECHTIGUNGEN</span>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20, color: 'var(--body)' }}>
              {(status.scopes || []).map((s) => <li key={s}><code>{s}</code></li>)}
            </ul>
          </div>
          <p className="hint" style={{ margin: 0 }}>EventSub: {es}{eventsub.lastEventAt ? ' · letztes Ereignis ' + fmtTime(eventsub.lastEventAt) : ''}</p>
          {redirectBlock}
          <div className="inline" style={{ gap: 8 }}>
            <a className="btn" href="/auth/twitch/start" style={{ flex: '0 0 auto' }}>Neu verbinden</a>
            <Btn variant="w" onClick={disconnect} disabled={busy} style={{ flex: '0 0 auto' }}>Trennen</Btn>
          </div>
        </div>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <li style={{ display: 'flex', gap: 14 }}>
            <span className="step">1</span>
            <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ fontWeight: 600 }}>Eigene Twitch-App anlegen</span>
              <p className="hint" style={{ margin: 0 }}>
                dev.twitch.tv/console › Register Your Application: beliebiger Name, als OAuth Redirect URL die Adresse unten, Client-Typ <strong>Confidential</strong>, Kategorie beliebig.
              </p>
              {redirectBlock}
            </div>
          </li>
          <li style={{ display: 'flex', gap: 14 }}>
            <span className="step">2</span>
            <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Lbl label="Client ID" hint="Steht in der Twitch-Konsole bei deiner App. Kein Geheimnis.">
                <input className="in mono" aria-label="Client ID" autoComplete="off" disabled={locked} value={clientId} onChange={(e) => setClientId(e.target.value)} />
              </Lbl>
              <div><Btn variant="p" disabled={busy || locked || !clientId.trim()} title={locked ? 'Schlüsselbund nicht verfügbar' : !clientId.trim() ? 'Erst die Client ID eintragen' : undefined} onClick={saveClientId}>Client ID speichern</Btn></div>
              <Lbl label="Client Secret" hint="dev.twitch.tv/console › Manage › New Secret. Ein neues Secret macht das alte ungültig.">
                <input className="in mono" type="password" autoComplete="off" disabled={locked} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={hasSecret ? 'Gespeichert' : 'Secret einfügen'} />
              </Lbl>
              <div><Btn variant="p" disabled={busy || locked || !secret} title={locked ? 'Schlüsselbund nicht verfügbar' : !secret ? 'Erst das Secret eintragen' : undefined} onClick={saveSecret}>Secret speichern</Btn></div>
            </div>
          </li>
          <li style={{ display: 'flex', gap: 14 }}>
            <span className="step" style={ready ? undefined : { background: 'var(--sel)', color: 'var(--muted)', border: '1px solid var(--btn-border)' }}>3</span>
            <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ fontWeight: 600 }}>Mit Twitch anmelden</span>
              <div>
                {ready
                  ? <a className="btn p" href="/auth/twitch/start">Bei Twitch verbinden</a>
                  : <Btn variant="p" disabled title={locked ? 'Schlüsselbund nicht verfügbar' : 'Erst Client ID und Secret speichern'}>Bei Twitch verbinden</Btn>}
              </div>
            </div>
          </li>
        </ol>
      )}

      {hasSecret && connected && !locked && (
        <details>
          <summary>Client Secret ersetzen</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
            <Lbl label="Neues Client Secret" hint="Nach „New Secret“ in der Twitch-Konsole ist das alte ungültig.">
              <input className="in mono" type="password" autoComplete="off" value={newSecret} onChange={(e) => setNewSecret(e.target.value)} />
            </Lbl>
            <div><Btn variant="p" onClick={replaceSecret} disabled={busy || !newSecret.trim()} title={!newSecret.trim() ? 'Erst das neue Secret eintragen' : undefined}>Secret ersetzen</Btn></div>
          </div>
        </details>
      )}

    </article>
  );
}
