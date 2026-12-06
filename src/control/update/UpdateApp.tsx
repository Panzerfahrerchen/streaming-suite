import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ObsSettings, ObsStatus, SetupCheckResult } from '../../../shared/types';
import '../ui/panel.css';
import { Icon } from '../ui/ui.tsx';
import WizardShell, { Arrow } from '../wizard/WizardShell.tsx';
import { useSetup } from '../wizard/useSetup.ts';
import { obsErrorText } from '../screens/setup/obsErrors.ts';
import { Link, navigate } from '../../router/index.tsx';
import { useUpdateCheck } from './useUpdateCheck.ts';
import { summarize } from './summary.ts';
import { useStore } from '../../state/store.ts';
import { useLive } from '../../state/useLive.ts';
import { savePatch } from '../save.ts';
import { hrefFor } from '../routes.ts';

const FAILED = 'Speichern fehlgeschlagen';
const GO = "Alles gut, los geht's";
const TWITCH_FIX = '/control/wizard/twitch/?fix=1';
const OBS_FIX = '/control/wizard/obs/?fix=1';

const TWITCH_DETAIL = { expired: 'Anmeldung abgelaufen', network: 'Twitch nicht erreichbar', timeout: 'Twitch antwortet nicht', invalid: 'Twitch hat die Anmeldung abgelehnt', keystore: 'Schlüsselbund nicht verfügbar' };
const CAMERA_DETAIL = { 'not-found': 'Quelle umbenannt oder entfernt', 'obs-unreachable': 'OBS nicht erreichbar' };
const hostPort = (o?: { host?: string; port?: number } | null) => (o && o.host ? o.host + ':' + o.port : '');
const obsError = (e?: string) => (e === 'timeout' ? 'Keine Antwort von OBS' : obsErrorText(e));

type RowKey = 'twitch' | 'obs' | 'camera';
type Tone = 'ok' | 'warn' | 'neutral' | 'load';

// Title, main line, optional detail line and tone for one finished row.
function describe(key: RowKey, result: SetupCheckResult, source?: string | null): { tone: Exclude<Tone, 'load'>; line: string; mono?: string; detail?: string } {
  if (key === 'twitch') {
    const row = result.twitch;
    if (row.code === 'none') return { tone: 'warn', line: 'Nicht eingerichtet', detail: 'Weder Twitch-Anmeldung noch Chat-Kanal gespeichert' };
    if (row.status === 'problem') return { tone: 'warn', line: 'Anmeldung ungültig', detail: TWITCH_DETAIL[row.code] };
    if (row.code === 'login') return { tone: 'ok', line: 'Angemeldet als ' + row.login };
    if (row.code === 'anonymous') return { tone: 'ok', line: 'Chat #' + row.channel + ' anonym, nur lesen' };
    return { tone: 'neutral', line: 'Nicht eingerichtet' };
  }
  if (key === 'obs') {
    const row = result.obs;
    const hp = hostPort(row);
    if (row.status === 'problem') return { tone: 'warn', line: 'Keine Verbindung', mono: hp, detail: obsError(row.error) };
    return { tone: 'ok', line: 'Verbunden', mono: hp };
  }
  const row = result.camera;
  const name = row.source || source;
  if (row.status === 'problem') return { tone: 'warn', line: (name ? '„' + name + '“ ' : 'Kamera-Quelle ') + 'nicht gefunden', detail: CAMERA_DETAIL[row.code as keyof typeof CAMERA_DETAIL] }; // no-source and a missing code have no detail
  if (row.status === 'neutral') return { tone: 'neutral', line: 'Keine Kamera-Quelle eingetragen' };
  return { tone: 'ok', line: '„' + (row.source || source) + '“ in OBS gefunden' };
}
const TITLES: Record<RowKey, string> = { twitch: 'Twitch', obs: 'OBS', camera: 'Kamera-Quelle' };

function Mark({ tone }: { tone: Tone }) {
  if (tone === 'load') return <span className="mark load"><span className="spin" role="img" aria-label="wird geprüft" /></span>;
  if (tone === 'warn') return <span className="mark warn"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M12 7v6M12 17v.5" /></svg></span>;
  if (tone === 'neutral') return <span className="mark neutral"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg></span>;
  return <span className="mark"><Icon name="check" size={14} /></span>;
}

function Row({ title, tone, line, mono, detail, fix }: { title: string; tone: Tone; line: string; mono?: string; detail?: string; fix?: ReactNode }) {
  return (
    <div className={'row' + (tone === 'warn' ? ' bad' : '')}>
      <span className="rl">
        <Mark tone={tone} />
        <span>
          <span className="rt">{title}</span><br />
          <span className={'rd' + (tone === 'warn' ? ' warn' : '')}>
            {line}{mono && <> · <span className="mono">{mono}</span></>}
          </span>
          {detail && <><br /><span className="rd2">{detail}</span></>}
        </span>
      </span>
      {fix}
    </div>
  );
}

// /control/update: one automatic check after an update, then either "all fine" or what needs fixing.
export default function UpdateApp({ minRunningMs }: { minRunningMs?: number } = {}) {
  const { setup, post } = useSetup();
  const { phase, result, failed, rerun } = useUpdateCheck({ minRunningMs });
  const [obsCfg, setObsCfg] = useState<ObsSettings | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const loaded = useLive(); // nothing else on this route loads the state
  const globals = useStore().__global__;
  const askSource = loaded && !globals?.alertSource; // absent in the loaded state = not decided yet
  const saved = useRef(false);
  const sending = useRef(false);
  const version = setup ? setup.version : undefined;
  const sum = summarize(result);
  const running = phase === 'running';
  const showAllOk = !running && !failed && sum.allOk;

  useEffect(() => {
    let live = true;
    fetch('/api/obs').then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d: ObsStatus | null) => { if (live && d && d.config) setObsCfg(d.config); });
    return () => { live = false; };
  }, []);

  // all fine: remember the version without asking; a failed save is retried by the button
  useEffect(() => {
    if (!showAllOk || version === undefined || saved.current || sending.current) return;
    sending.current = true;
    post({ lastVersion: version }).then((r) => { if (r) saved.current = true; sending.current = false; });
  }, [showAllOk, version, post]);

  const leave = async (force: boolean, to = '/control/') => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice('');
    if (!saved.current && version !== undefined) {
      const r = await post({ lastVersion: version });
      if (r) saved.current = true;
      else if (!force) { setNotice(FAILED); sending.current = false; setBusy(false); return; }
    }
    navigate(to, true);
  };
  const restart = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice('');
    const r = await post(version !== undefined ? { completed: true, lastVersion: version } : { completed: true });
    if (!r) { setNotice(FAILED); sending.current = false; setBusy(false); return; }
    navigate('/control/wizard/twitch/', true);
  };

  const problem = !running && !showAllOk;
  const blocked = problem && (failed || sum.blocking);
  const next = running
    ? { label: 'Prüft …', disabled: true, arrow: false, title: 'Die Prüfung läuft noch' }
    : { label: GO, onClick: () => leave(false), disabled: busy || blocked, arrow: !blocked, title: blocked ? 'Erst die Probleme beheben' : undefined };
  const restartBtn = <button type="button" className="btn" onClick={restart} disabled={busy}>Assistenten lieber neu durchgehen</button>;
  const extra = problem ? (
    <>
      <button type="button" className="btn g" onClick={rerun} disabled={busy}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>Erneut prüfen
      </button>
    </>
  ) : null;
  const below = problem ? <button type="button" className="btn g" onClick={() => leave(true)} disabled={busy}>Trotzdem weiter</button> : null;

  const camName = obsCfg && obsCfg.source;
  const fix = (key: RowKey) => {
    if (!result) return null;
    // anonymous chat is fine, but the user can still sign in from here (plain button, not a warning)
    if (key === 'twitch' && result.twitch.code === 'anonymous') return <Link to={TWITCH_FIX} className="btn fixbtn">Anmelden</Link>;
    if (result[key].status !== 'problem') return null;
    const twitch = key === 'twitch';
    return <Link to={twitch ? TWITCH_FIX : OBS_FIX} className="btn warnbtn fixbtn">{twitch ? (result.twitch.code === 'none' ? 'Einrichten' : 'Neu anmelden') : 'Jetzt beheben'}</Link>;
  };

  let title = 'Kurz prüfen, ob alles läuft';
  let lead: ReactNode = 'Nach dem Update testet das Panel alle Punkte gleichzeitig und zeigt danach jedes Ergebnis. Das dauert nur ein paar Sekunden.';
  if (showAllOk) { title = 'Alles läuft noch'; lead = 'Alle Verbindungen funktionieren auch mit der neuen Version.'; }
  else if (problem) {
    title = 'Da funktioniert was nicht …';
    lead = failed
      ? 'Die Prüfung konnte nicht abgeschlossen werden.'
      : (<>Alle Punkte wurden geprüft. <strong className="need">{sum.count} von 3 brauchen dich</strong> – unten steht jeder Fehler einzeln. Sobald du nach dem Beheben hierher zurückkommst, prüft das Panel automatisch alles erneut.</>);
  }

  return (
    <WizardShell step={null} subtitle="Update-Check" next={next} extra={extra} below={below} footLeft={restartBtn}>
      <div className="wiz-intro">
        <p className="sec">NEUE VERSION{version ? ' · ' + version : ''}</p>
        <h1>{title}</h1>
        <p className="lead">{lead}</p>
      </div>
      {!failed && (
        <section className={'card sum' + (problem ? ' bads' : '')} aria-label={running ? 'Prüfung' : 'Ergebnis'} aria-live="polite">
          {running
            ? (['twitch', 'obs', 'camera'] as const).map((k) => (
              <Row key={k} title={TITLES[k]} tone="load"
                   line={k === 'camera' && camName ? 'Wird geprüft … „' + camName + '“' : 'Wird geprüft …'}
                   mono={k === 'obs' ? hostPort(obsCfg) : undefined} />
            ))
            : (['twitch', 'obs', 'camera'] as const).map((k) => {
              const d = describe(k, result as SetupCheckResult, camName); // a finished check without `failed` always has its result
              return <Row key={k} title={TITLES[k]} {...d} fix={fix(k)} />;
            })}
        </section>
      )}
      {!running && askSource && (
        <section className="card newsrc" aria-label="Alert-Quelle">
          <p className="nt">Neu: Alert-Quelle</p>
          <p className="nd">Alerts können jetzt auch aus Streamlabs kommen.</p>
          <div className="nbtns">
            <button type="button" className="btn" onClick={() => { savePatch('__global__', 'alertSource', 'native', false).catch(() => setNotice(FAILED)); }}>Eigene Alerts behalten</button>
            <button type="button" className="btn" onClick={() => leave(true, hrefFor('scene', 'alert'))} disabled={busy}>Drittanbieter einrichten</button>
          </div>
        </section>
      )}
      {notice && <p role="alert" className="hint warn">{notice}</p>}
    </WizardShell>
  );
}
