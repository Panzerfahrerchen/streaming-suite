import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { SetupSnapshot } from '../../../shared/types';
import { resolveLook } from '../../theme/look.ts';
import { ACCENT_PRESETS, MAIN_PRESETS } from '../../theme/colors.ts';
import { Icon } from '../ui/ui.tsx';
import WizardShell, { Arrow } from './WizardShell.tsx';
import { colorName } from '../screens/setup/LookCard.tsx';
import { useTwitch } from '../twitch/useTwitch.ts';
import { useObsInfo } from '../shell/useConnections.ts';
import { hrefFor, orderedSceneIds } from '../routes.ts';
import { useLive, getScenes } from '../../state/useLive.ts';
import { useStore } from '../../state/store.ts';
import { navigate } from '../../router/index.tsx';
import type { PostSetup } from './types.ts';

const FAILED = 'Speichern fehlgeschlagen';
const setupLink = (anchor: string) => hrefFor('setup') + '#' + anchor;
const lookHref = hrefFor('look');
const stingerHref = hrefFor('stinger');

function Row({ tone = 'ok', title, children, to, go, label = 'Ändern' }: {
  tone?: 'ok' | 'warn' | 'load'; title: string; children?: ReactNode; to: string; go: (target: string) => (e: MouseEvent<HTMLAnchorElement>) => void; label?: string;
}) {
  const warn = tone === 'warn';
  const load = tone === 'load';
  return (
    <div className="row">
      <span className="rl">
        <span className={'mark ' + tone}>
          {load ? null : warn
            ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>
            : <Icon name="check" size={14} />}
        </span>
        <span><span className="rt">{title}</span><br /><span className={'rd' + (warn ? ' warn' : '')}>{children}</span></span>
      </span>
      <a href={to} onClick={go(to)} className={'btn' + (warn ? ' warnbtn' : '') + ' small'}>{label}</a>
    </div>
  );
}

// Last screen: summary, next steps, and the one place that marks the setup completed.
export default function Fertig({ setup, post }: { setup: SetupSnapshot | null; post: PostSetup }) {
  useLive();
  const { status, loaded: twitchLoaded } = useTwitch();
  const { info } = useObsInfo();
  const global = useStore().__global__ || {};
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const sending = useRef(false);

  const scenesHref = (() => { const ids = orderedSceneIds(getScenes()); return ids.length ? hrefFor('scene', ids[0]) : hrefFor('live'); })();
  const connected = status.state === 'connected';
  const channel = global.chat && global.chat.channel ? String(global.chat.channel) : '';
  const cfg = info.config;
  const look = resolveLook(global);
  const res = global.resolution && global.resolution.label ? global.resolution.label : '1080p';

  // Marks the setup completed, then goes to `target`; the panel gate would send an unfinished setup back here.
  const finish = async (target: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice('');
    const r = await post({ completed: true, lastVersion: setup ? setup.version : undefined });
    if (!r) { setNotice(FAILED); sending.current = false; setBusy(false); return; }
    navigate(target);
  };
  // real <a href>s stay (new tab, copy link); only a plain left click is intercepted
  const go = (target: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    finish(target);
  };

  return (
    <WizardShell step={null}>
      <div className="wiz-intro">
        <p className="sec">FERTIG</p>
        <h1>Das Panel ist startklar</h1>
        <p className="lead">Alles ist gespeichert. Jede Einstellung lässt sich später unter Einrichtung ändern.</p>
      </div>

      <section className="card sum" aria-label="Zusammenfassung">
        {!twitchLoaded
          ? <Row go={go} tone="load" title="Twitch" to={setupLink('twitch')}>Wird geladen …</Row>
          : connected
          ? <Row go={go} title="Twitch" to={setupLink('twitch')}>Angemeldet als {status.login} · Chat, Alerts und Bot-Antworten aktiv</Row>
          : <Row go={go} tone="warn" title="Twitch · ohne Anmeldung" to={setupLink('twitch')} label="Jetzt anmelden">
              {channel ? 'Chat #' + channel + ' anonym, nur lesen · ' : ''}Alerts und Bot-Antworten sind aus
            </Row>}
        {cfg === undefined
          ? <Row go={go} tone="load" title="OBS" to={setupLink('obs')}>Wird geladen …</Row>
          : !cfg
            ? <Row go={go} tone="warn" title="OBS" to={setupLink('obs')}>Nicht eingerichtet</Row>
            : <Row go={go} title="OBS" to={setupLink('obs')}><span className="mono">{cfg.host}:{cfg.port}</span>{cfg.source ? ' · Kamera-Quelle „' + cfg.source + '“' : ''}</Row>}
        <Row go={go} title="Ausgabe & Look" to={lookHref}>
          <span className="rswatch">{res} · <span className="sw" style={{ background: look.main }} aria-hidden="true" />{colorName(look.main, MAIN_PRESETS)} · <span className="sw" style={{ background: look.accent }} aria-hidden="true" />{colorName(look.accent, ACCENT_PRESETS)}</span>
        </Row>
      </section>

      <section className="next" aria-labelledby="h-next">
        <h2 id="h-next">Als Nächstes: Szenen und Stinger einbinden</h2>
        <p>Die Verbindungen stehen. Jetzt kopierst du die Szenen und den Stinger in dein Streaming-Programm – das geht in den jeweiligen Bereichen:</p>
        <ul>
          <li><a href={scenesHref} onClick={go(scenesHref)}>Szenen</a> · den Link jeder Szene kopieren und in OBS eintragen</li>
          <li><a href={stingerHref} onClick={go(stingerHref)}>Einrichtung › Stinger</a> · den Dateipfad kopieren und den Übergang einrichten</li>
        </ul>
      </section>

      {notice && <p role="alert" className="hint warn">{notice}</p>}
      <div className="wiz-foot end">
        <button type="button" className="btn p wide" onClick={() => finish(scenesHref)} disabled={busy}>
          Einrichtung abschließen<Arrow dir="right" />
        </button>
      </div>
    </WizardShell>
  );
}
