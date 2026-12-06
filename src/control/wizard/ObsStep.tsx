import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ApiError, ObsSaveRequest, ObsTestResponse, SetupSnapshot } from '../../../shared/types';
import { Btn, Icon } from '../ui/ui.tsx';
import WizardShell from './WizardShell.tsx';
import ObsHowTo from '../screens/setup/ObsHowTo.tsx';
import { obsErrorText } from '../screens/setup/obsErrors.ts';
import { useObsInfo } from '../shell/useConnections.ts';
import { navigate } from '../../router/index.tsx';
import type { PostSetup } from './types.ts';

const FAILED = 'Speichern fehlgeschlagen';
const UPDATE = '/control/update/';
// OBS's default name for a webcam source (German UI); used until a name is saved, editable.
const DEFAULT_SOURCE = 'Videoaufnahmegerät';
const postJson = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const errorText = (e?: string) => (e ? obsErrorText(e) : 'Unbekannter Fehler');
interface Form { port: string; source: string; password: string }
// The form as it was tested (the password only as present or not), and what the test said.
interface Snap { port: string; source: string; pw: boolean }
interface TestResult { ok: boolean; error?: string; cameraFound?: boolean | null }

const same = (a: Snap | null | undefined, b: Form) => !!a && a.port === b.port && a.source === b.source && a.pw === !!b.password;

// Step 2. The tested values are remembered; any edit throws the result away.
export default function ObsStep({ setup, post, onClose, fix = false }: { setup: SetupSnapshot | null; post: PostSetup; onClose: () => void; fix?: boolean }) {
  const { info } = useObsInfo();
  const cfg = info.config;
  const [form, setForm] = useState<Form>({ port: '4455', source: DEFAULT_SOURCE, password: '' });
  const filled = useRef(false);
  const [result, setResult] = useState<(TestResult & { snap: Snap }) | null>(null);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const saving = useRef(false);

  useEffect(() => {
    if (!filled.current && cfg) {
      filled.current = true;
      setForm((f) => ({ port: String(cfg.port), source: cfg.source || DEFAULT_SOURCE, password: f.password }));
    }
  }, [cfg]);

  const edit = (k: keyof Form) => (e: ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    seq.current += 1; // a response still in flight is stale now
    setResult(null);
    setTesting(false);
    setNotice('');
    setForm((f) => ({ ...f, [k]: v }));
  };

  const keystoreDown = !!(info.secrets && info.secrets.state === 'unavailable');
  const needsPassword = !form.password && !info.hasPassword;
  const snap = (): Snap => ({ port: form.port, source: form.source, pw: !!form.password });
  const connected = !!result && result.ok && same(result.snap, form);

  const test = async () => {
    const id = ++seq.current;
    const s = snap();
    setTesting(true);
    setNotice('');
    let r: TestResult;
    try {
      const res = await postJson('/api/obs/test', { port: Number(form.port), source: form.source, password: form.password });
      const d: Partial<ObsTestResponse> = await res.json().catch(() => ({}));
      r = res.ok ? { ok: !!d.ok, error: d.error, cameraFound: d.cameraFound } : { ok: false, error: d.error || 'Server nicht erreichbar', cameraFound: null };
    } catch { r = { ok: false, error: 'Server nicht erreichbar', cameraFound: null }; }
    if (id !== seq.current) return;
    setTesting(false);
    setResult({ snap: s, ...r });
  };

  const next = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (!fix && !(await post({ started: true }))) { setNotice(FAILED); return; }
      const body: ObsSaveRequest = { port: Number(form.port), source: form.source };
      if (form.password) body.password = form.password;
      const res = await postJson('/api/obs', body);
      if (!res.ok) {
        const d: Partial<ApiError> = await res.json().catch(() => ({}));
        setNotice(res.status === 503 || d.error === 'password required' ? obsErrorText(d.error) : FAILED);
        return;
      }
      setForm((f) => ({ ...f, password: '' }));
      navigate(fix ? UPDATE : '/control/wizard/look/', fix);
    } catch { setNotice(FAILED); } finally { saving.current = false; setBusy(false); }
  };
  const back = () => { setForm((f) => ({ ...f, password: '' })); if (fix) navigate(UPDATE, true); else navigate('/control/wizard/twitch/'); };

  const loaded = !!cfg;
  const testDisabled = !loaded || keystoreDown || needsPassword;
  const testTitle = loaded && !keystoreDown && needsPassword ? 'Erst das Passwort eintragen' : undefined;
  const statusText = !loaded ? '' : needsPassword ? 'Passwort fehlt' : testing ? 'Teste …' : !result ? 'Noch nicht getestet' : '';
  const shown = result && same(result.snap, form) ? result : null;
  const nextTitle = connected && loaded && !keystoreDown ? undefined : keystoreDown ? 'Schlüsselspeicher nicht verfügbar' : 'Erst die Verbindung testen';

  return (
    <WizardShell
      step={fix ? null : 2}
      subtitle={fix ? 'Update-Check' : undefined}
      onClose={onClose}
      back={{ label: 'Zurück', onClick: back }}
      next={{ label: 'Weiter', onClick: next, disabled: !connected || !loaded || keystoreDown || busy, title: nextTitle }}
    >
      <div className="wiz-head1">
        <p className="sec">{fix ? 'UPDATE-CHECK · OBS' : 'SCHRITT 2 VON 4 · PFLICHT'}</p>
        <h1>Mit OBS verbinden</h1>
        <p className="lead">Über den WebSocket-Server von OBS verschiebt das Panel die Kamera live. OBS muss dafür laufen, und zwar auf diesem Computer.</p>
      </div>

      {keystoreDown && <p role="alert" className="hint warn">{obsErrorText('keystore unavailable')}</p>}
      {notice && <p role="alert" className="hint warn">{notice}</p>}

      <details className="card help">
        <summary>So findest du die Werte in OBS</summary>
        <ObsHowTo />
      </details>

      <section className="card" aria-label="OBS-Verbindung">
        <div className="obs-grid">
          <label className="lbl">Host<input className="in mono" value={cfg ? cfg.host : '127.0.0.1'} readOnly />
            <span className="hint">OBS muss auf diesem Computer laufen</span>
          </label>
          <label className="lbl">Port<input className="in mono" inputMode="numeric" value={form.port} onChange={edit('port')} /></label>
          <label className="lbl">Passwort{info.hasPassword ? '' : ' (Pflicht)'}
            <input className="in" type="password" autoComplete="off" value={form.password} onChange={edit('password')}
                   placeholder={info.hasPassword ? 'gespeichert – leer lassen zum Behalten' : 'WebSocket-Passwort'} />
            <span className="hint">Aus Sicherheitsgründen immer nötig. In OBS die Authentifizierung für den WebSocket-Server einschalten.</span>
          </label>
          <label className="lbl">Kamera-Quelle in OBS
            <input className="in" value={form.source} onChange={edit('source')} placeholder="z. B. Videoaufnahmegerät" />
            <span className="hint">Name genau wie in OBS</span>
          </label>
        </div>

        <div className="obs-act">
          <Btn variant="p" onClick={test} disabled={testDisabled} title={testTitle}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4" /></svg>
            Verbindung testen
          </Btn>
          {statusText && <span className="st">{statusText}</span>}
        </div>

        {shown && !shown.ok && (
          <div className="status bad" role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#CDBB6E" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 8v5M12 16.5v.5M10.3 3.9L2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
            <span><strong>Keine Verbindung</strong><br /><span className="sub">{errorText(shown.error)}</span></span>
          </div>
        )}
        {shown && shown.ok && (
          <div className="status" role="status">
            <span style={{ color: '#3CB4F0', display: 'flex' }}><Icon name="check" size={18} /></span>
            <span>
              <strong>Verbunden</strong> · <span className="mono">{cfg ? cfg.host : '127.0.0.1'}:{shown.snap.port}</span>
              {shown.cameraFound === true && <><br /><span className="sub">Kamera-Quelle gefunden.</span></>}
            </span>
          </div>
        )}
        {shown && shown.ok && shown.cameraFound === false && (
          <p className="hint warn" style={{ margin: 0 }}>Kamera-Quelle „{shown.snap.source}“ nicht gefunden. Du kannst sie später in Einrichtung ändern.</p>
        )}
      </section>
    </WizardShell>
  );
}
