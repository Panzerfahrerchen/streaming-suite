import { useEffect, useState } from 'react';
import type { SetupSnapshot } from '../../../shared/types';
import { Btn, Icon } from '../ui/ui.tsx';
import WizardShell, { Arrow } from './WizardShell.tsx';
import { useTwitch } from '../twitch/useTwitch.ts';
import { useLive } from '../../state/useLive.ts';
import { useStore } from '../../state/store.ts';
import { savePatch } from '../save.ts';
import { navigate } from '../../router/index.tsx';
import { normalizeChannel } from './channel.ts';
import type { PostSetup } from './types.ts';

const FAILED = 'Speichern fehlgeschlagen';
const UPDATE = '/control/update/';
const KEYSTORE = 'Der Schlüsselbund (macOS Keychain bzw. Windows-Datenschutz) ist nicht verfügbar oder wurde verweigert. Twitch bleibt aus, bis er wieder erreichbar ist. Entsperre ihn und starte das Tool neu. Bereits gespeicherte Zugangsdaten bleiben erhalten.';
const postJson = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Step 1. Modes: anmelden (secret + OAuth), verbunden (logged in), anonym (just a channel name).
export default function TwitchStep({ setup, post, onClose, fix = false }: { setup: SetupSnapshot | null; post: PostSetup; onClose: () => void; fix?: boolean }) {
  useLive();
  const { status, config, hasSecret, refresh, loaded: twitchLoaded } = useTwitch();
  const stored = useStore().__global__;
  const storeLoaded = !!stored;
  const chat = stored && stored.chat && typeof stored.chat === 'object' ? stored.chat : {};

  // null = no explicit choice yet: a saved channel without a login means anonymous mode; coming
  // back from the OAuth redirect (?result=) means the user was logging in
  const [anonChoice, setAnonChoice] = useState<boolean | null>(() => (fix || new URLSearchParams(window.location.search).has('result') ? false : null));
  const setAnon = setAnonChoice;
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [channel, setChannel] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // tooltip: WCAG 1.4.13 (hoverable, dismissible with Escape until pointer and focus have left)
  const [tipHover, setTipHover] = useState(false);
  const [tipFocus, setTipFocus] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  const tipActive = tipHover || tipFocus;
  useEffect(() => {
    if (!tipActive) { setTipDismissed(false); return undefined; }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setTipDismissed(true); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [tipActive]);

  // ?result=… from the OAuth callback: shown once, then removed from the URL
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

  const locked = status.state === 'keystore';
  const connected = status.state === 'connected';
  const anon = anonChoice !== null ? anonChoice : storeLoaded && twitchLoaded && status.state !== 'connected' && !!String(chat.channel || '').trim();
  const mode = anon ? 'anonym' : connected ? 'verbunden' : 'anmelden';
  const idSaved = !!String(config.clientId || '').trim();
  const ready = hasSecret && idSaved && !locked;
  const chanValue = channel === null ? (chat.channel || '') : channel;
  const normalized = normalizeChannel(chanValue);
  const idValue = clientId === null ? (config.clientId || '') : clientId;

  const idDisabled = busy || locked || !idValue.trim() || idValue.trim() === String(config.clientId || '');
  const idTitle = busy ? undefined : locked ? 'Schlüsselbund nicht verfügbar' : !idValue.trim() ? 'Erst die Client ID eintragen'
    : idValue.trim() === String(config.clientId || '') ? 'Client ID ist bereits gespeichert' : undefined;
  const secretDisabled = busy || locked || !secret || !idSaved;
  const secretTitle = busy ? undefined : locked ? 'Schlüsselbund nicht verfügbar' : !idSaved ? 'Erst die Client ID speichern'
    : !secret ? 'Erst das Secret eintragen' : undefined;
  const connectTitle = locked ? 'Schlüsselbund nicht verfügbar' : 'Erst Client ID und Secret speichern';

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setNotice('');
    try { await fn(); } catch { setNotice(FAILED); }
    setBusy(false);
    await refresh();
  };
  const saveSecret = () => act(async () => {
    const value = secret;
    setSecret('');
    setShowSecret(false);
    const r = await postJson('/api/twitch/secret', { secret: value });
    if (!r.ok) setNotice(FAILED);
  });
  const saveClientId = () => act(async () => {
    const r = await postJson('/api/twitch/client-id', { clientId: idValue.trim() });
    if (!r.ok) setNotice(FAILED);
  });
  const copyRedirect = async () => {
    try { await navigator.clipboard.writeText(config.redirectUri); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (_) { /* clipboard unavailable */ }
  };

  const target = mode === 'anonym' ? normalized : mode === 'verbunden' ? String(status.login || '').toLowerCase() : '';
  const canNext = storeLoaded && !locked && (mode === 'verbunden' || (mode === 'anonym' && !!normalized));
  const next = async () => {
    setBusy(true);
    setNotice('');
    try {
      if (!fix && !(await post({ started: true }))) { setNotice(FAILED); return; }
      if (target) await savePatch('__global__', 'chat', { ...chat, channel: target }, false);
      navigate(fix ? UPDATE : '/control/wizard/obs/', fix);
    } catch { setNotice(FAILED); } finally { setBusy(false); }
  };

  const nextTitle = canNext ? undefined : !storeLoaded ? 'Einstellungen werden geladen …' : locked ? 'Schlüsselbund nicht verfügbar'
    : mode === 'anonym' ? 'Erst einen Kanal eintragen' : 'Erst mit Twitch anmelden';

  const tooltip = mode === 'anonym' ? null : (
    <span className={'tipw' + (tipDismissed ? ' dismissed' : '')}
          onMouseEnter={() => setTipHover(true)} onMouseLeave={() => setTipHover(false)}
          onFocus={() => setTipFocus(true)} onBlur={() => setTipFocus(false)}>
      <Btn aria-describedby="tip-anon" onClick={() => setAnon(true)}>Ohne Anmeldung: Chat anonym lesen</Btn>
      <span className="tip" id="tip-anon" role="tooltip">
        <strong>Ohne Anmeldung fehlt:</strong>
        Alerts (Follow, Sub, Resub, Sub-Bomb, Sub-Geschenk, Bits, Raid) und Bot-Antworten auf Befehle. Der Chat wird nur anonym gelesen.
        <span className="more">Anmelden kannst du dich jederzeit später unter Einrichtung › Verbindungen.</span>
      </span>
    </span>
  );

  return (
    <WizardShell
      step={fix ? null : 1}
      subtitle={fix ? 'Update-Check' : undefined}
      onClose={onClose}
      back={{ label: 'Zurück', onClick: () => (fix ? navigate(UPDATE, true) : navigate('/control/wizard/?welcome=1')) }}
      extra={tooltip}
      next={{ label: 'Weiter', onClick: next, disabled: !canNext || busy, title: nextTitle }}
    >
      <div className="wiz-head1">
        <p className="sec">{(fix ? 'UPDATE-CHECK · TWITCH' : 'SCHRITT 1 VON 4') + (mode === 'anonym' ? ' · OHNE ANMELDUNG' : '')}</p>
        <h1>{mode === 'anonym' ? 'Welchen Chat lesen?' : 'Mit Twitch verbinden'}</h1>
        <p className="lead">{mode === 'anonym'
          ? 'Der Chat wird anonym und nur lesend geladen. Alerts und Bot-Antworten bleiben aus, bis du dich mit Twitch anmeldest.'
          : 'Mit Anmeldung laufen Chat, Alerts und Bot-Antworten. Ohne Anmeldung wird nur der Chat anonym gelesen.'}</p>
      </div>

      {notice && <p role="alert" className="hint warn">{notice}</p>}
      {locked && <p role="alert" className="hint warn">{KEYSTORE}</p>}

      {mode === 'anmelden' && (
        <>
          <details className="card help">
            <summary>So bekommst du Client ID und Secret</summary>
            <ol>
              <li>dev.twitch.tv/console öffnen und „Anwendung registrieren“ wählen.</li>
              <li>Als OAuth-Redirect-URL exakt die URL unten eintragen (Kategorie z. B. „Application Integration“, Client-Typ „Vertraulich“).</li>
              <li>Die Client ID der neuen Anwendung kopieren und hier einfügen.</li>
              <li>Unter „Verwalten“ ein „Neues Geheimnis“ (New Secret) erzeugen, kopieren und hier einfügen.</li>
            </ol>
            <p>Ein neues Secret macht das alte ungültig.</p>
          </details>
          <section className="card" aria-label="Twitch-Anmeldung">
            <ol className="subs">
              <li>
                <span className={'sn ' + (idSaved ? 'done' : 'on')}>1</span>
                <div className="body">
                  <label className="lbl" htmlFor="w-cid">Client ID</label>
                  <input id="w-cid" className="in mono" autoComplete="off" disabled={locked} value={idValue} onChange={(e) => setClientId(e.target.value)} />
                  <div><Btn variant="p" disabled={idDisabled} title={idTitle} onClick={saveClientId}>Client ID speichern</Btn></div>
                  <div className="lbl">Redirect-URL
                    <span className="inrow">
                      <input className="in mono" readOnly value={config.redirectUri || ''} aria-label="Redirect-URL" />
                      <Btn onClick={copyRedirect}>{copied ? 'Kopiert' : 'Kopieren'}</Btn>
                    </span>
                    <span className="hint">Muss in der Twitch-Konsole exakt so eingetragen sein</span>
                  </div>
                </div>
              </li>
              <li>
                <span className={'sn ' + (hasSecret ? 'done' : idSaved ? 'on' : '')}>2</span>
                <div className="body">
                  <label className="lbl" htmlFor="w-secret">Client Secret</label>
                  <span className="inrow">
                    <input id="w-secret" className="in mono" type={showSecret ? 'text' : 'password'} autoComplete="off" disabled={locked} value={secret}
                           onChange={(e) => setSecret(e.target.value)} placeholder={hasSecret ? 'Gespeichert' : 'Secret einfügen'} />
                    <Btn className="reveal" aria-pressed={showSecret} aria-controls="w-secret" onClick={() => setShowSecret((v) => !v)}>{showSecret ? 'Verbergen' : 'Anzeigen'}</Btn>
                  </span>
                  <div><Btn variant="p" disabled={secretDisabled} title={secretTitle} onClick={saveSecret}>Secret speichern</Btn></div>
                </div>
              </li>
              <li>
                <span className={'sn ' + (ready ? 'on' : '')}>3</span>
                <div className="body">
                  <span style={{ fontWeight: 600, color: ready ? '#E8F1FF' : '#9AA3B2' }}>Mit Twitch anmelden</span>
                  <div>
                    {ready
                      ? <a className="btn p" href={'/auth/twitch/start?from=wizard' + (fix ? '&fix=1' : '')}>Bei Twitch verbinden</a>
                      : <Btn variant="p" disabled title={connectTitle}>Bei Twitch verbinden</Btn>}
                  </div>
                </div>
              </li>
            </ol>
          </section>
        </>
      )}

      {mode === 'verbunden' && (
        <section className="card ok" aria-label="Twitch verbunden" role="status">
          <div className="okrow">
            <span className="sn done"><Icon name="check" size={14} /></span>
            <div>
              <div style={{ fontWeight: 700 }}>Angemeldet als {status.login}</div>
              <div className="sub">Chat, Alerts und Bot-Antworten sind aktiv</div>
            </div>
          </div>
        </section>
      )}

      {mode === 'anonym' && (
        <section className="card" aria-label="Chat ohne Anmeldung">
          <label className="lbl" htmlFor="w-chan">Kanal</label>
          <span className="chan" style={{ marginTop: -10 }}>
            <span className="pre" aria-hidden="true">twitch.tv/</span>
            <input id="w-chan" className="in" value={chanValue} placeholder="kanalname" autoComplete="off" onChange={(e) => setChannel(e.target.value)} />
          </span>
          <span className="hint" style={{ marginTop: -8 }}>Anonym, nur lesen · für Just Chatting und das Chat-Overlay</span>
          <div className="swap">Doch Alerts nutzen? <button type="button" onClick={() => setAnon(false)}>Mit Twitch anmelden</button></div>
        </section>
      )}
    </WizardShell>
  );
}
