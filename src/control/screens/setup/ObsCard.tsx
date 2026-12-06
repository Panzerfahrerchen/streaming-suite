import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ObsApplyResponse } from '../../../../shared/types';
import type { ObsInfo } from '../../shell/useConnections.ts';
import { Btn, Lbl } from '../../ui/ui.tsx';
import { showToast } from '../../shell/toast.ts';
import StatusHead from './StatusHead.tsx';
import { obsErrorText } from './obsErrors.ts';
import ObsHowTo from './ObsHowTo.tsx';

const post = async <T,>(url: string, body: unknown): Promise<{ ok: boolean; data: Partial<T> & { error?: string } }> => {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, data: await r.json().catch(() => ({})) };
  } catch (_) {
    return { ok: false, data: { error: 'Server nicht erreichbar' } as Partial<T> & { error?: string } };
  }
};

const STATE_TEXT = { connected: 'Verbunden', connecting: 'Verbindet …', offline: 'Nicht verbunden', error: 'Nicht verbunden' };

export default function ObsCard({ info, refresh, initialOpen = false }: { info: ObsInfo; refresh: () => unknown; initialOpen?: boolean }) {
  const cfg = info.config || { host: '127.0.0.1', port: 4455, source: '' }; // host is always this computer, shown read-only
  const [open, setOpen] = useState(initialOpen);
  const [form, setForm] = useState({ port: String(cfg.port), source: cfg.source, password: '' });
  const loaded = useRef(!!info.config); // fill the form from the server once; later polls only update the status
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!loaded.current && info.config) {
      loaded.current = true;
      setForm({ port: String(info.config.port), source: info.config.source, password: '' });
    }
  }, [info.config]);

  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async () => {
    setMsg('');
    const { ok, data } = await post('/api/obs', { port: Number(form.port), source: form.source, password: form.password });
    if (!ok) { setMsg(data.error === 'Server nicht erreichbar' ? data.error : obsErrorText(data.error)); return; }
    setForm((f) => ({ ...f, password: '' }));
    setMsg('Gespeichert');
    refresh();
  };
  const apply = async () => {
    const { ok, data } = await post<ObsApplyResponse>('/api/obs/apply', {});
    const bad = ok && (data.results || []).find((x) => !x.ok && !x.skipped);
    const text = !ok ? 'Kamera konnte nicht platziert werden' : bad ? `${bad.scene}: ${obsErrorText(bad.error)}` : 'Kamera platziert';
    setMsg(text);
    showToast(text);
  };

  const needsPassword = !form.password && !info.hasPassword;
  const connected = info.state === 'connected';
  const keystoreDown = !!(info.secrets && info.secrets.state === 'unavailable');
  const errText = info.error ? (keystoreDown && info.error === 'OBS needs a password' ? obsErrorText('keystore unavailable') : obsErrorText(info.error)) : '';
  const summary = (STATE_TEXT[info.state] || STATE_TEXT.offline)
    + ' · ' + cfg.host + ':' + cfg.port
    + (cfg.source ? ' · Kamera-Quelle „' + cfg.source + '“' : '')
    + (errText ? ' — ' + errText : '');

  return (
    <article id="obs" className="card">
      <StatusHead ok={connected} title="OBS" text={summary} actions={(
        <>
          <Btn onClick={apply} disabled={!connected}>Kamera jetzt platzieren</Btn>
          <Btn aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen(!open)}>{open ? 'Schließen' : 'Bearbeiten'}</Btn>
        </>
      )} />
      {msg && <p role="status" aria-live="polite" className="hint" style={{ margin: 0 }}>{msg}</p>}
      {open && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <Lbl label="Host" hint="OBS muss auf diesem Computer laufen"><input className="in mono" value={cfg.host} readOnly /></Lbl>
            <Lbl label="Port"><input className="in mono" inputMode="numeric" value={form.port} onChange={set('port')} /></Lbl>
            <Lbl label="Passwort">
              <input className="in" type="password" autoComplete="off" value={form.password} onChange={set('password')}
                     placeholder={info.hasPassword ? 'gespeichert – leer lassen zum Behalten' : 'Passwort aus OBS eintragen'} />
            </Lbl>
            <Lbl label="Kamera-Quelle in OBS"><input className="in" value={form.source} onChange={set('source')} /></Lbl>
          </div>
          <div><Btn variant="p" onClick={save} disabled={needsPassword} title={needsPassword ? 'Erst das Passwort eintragen' : undefined}>Speichern &amp; verbinden</Btn></div>
          <details open={!connected}>
            <summary>Einrichtung Schritt für Schritt</summary>
            <ObsHowTo />
          </details>
        </>
      )}
    </article>
  );
}
