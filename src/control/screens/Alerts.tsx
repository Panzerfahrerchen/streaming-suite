import { useEffect, useState } from 'react';
import type { AlertConfig, AlertKind, TwitchSounds } from '../../../shared/types';
import { Eyebrow } from '../ui/ui.tsx';
import { Link } from '../../router/index.tsx';
import { useStore } from '../../state/store.ts';
import { useTwitch } from '../twitch/useTwitch.ts';
import { useLatest } from '../useDraft.ts';
import { savePatch } from '../save.ts';
import { showToast } from '../shell/toast.ts';
import { postJson } from '../post.ts';
import { hrefFor } from '../routes.ts';
import { ALERT_KINDS, mergeAlerts, type AlertSettings } from '../alertKinds.ts';
import AlertRow, { type AlertSetter } from './alerts/AlertRow.tsx';
import { resolveSource } from '../../scenes/layouts/alertPlacement.ts';
import { useSettled } from '../useSettled.ts';

const FALLBACK: AlertConfig = { enabled: true, label: '', extra: '', note: '', sound: '', volume: 0.8 };

export type AlertsMap = Record<AlertKind, AlertConfig>;

// ready=false: the Twitch data (alert defaults, connection state) has not arrived yet. Only the title is drawn then:
// drawing the list early showed empty rows and the "not connected" banner for a moment, and the page jumped.
export function AlertsView({ merged, sounds, connected, openKind, onOpen, onSet, onTest, thirdParty, ready = true }: {
  merged: AlertsMap; sounds: string[]; connected: boolean; openKind: AlertKind | null; thirdParty?: boolean; ready?: boolean;
  onOpen: (kind: AlertKind | null) => void; onSet: AlertSetter; onTest: (kind: AlertKind, name: string) => void;
}) {
  if (!ready) {
    return (
      <div className="page">
        <Eyebrow>Chat &amp; Twitch</Eyebrow>
        <h1>Alerts</h1>
        <div aria-busy="true" />
      </div>
    );
  }
  return (
    <div className="page">
      <Eyebrow>Chat &amp; Twitch</Eyebrow>
      <h1>Alerts</h1>
      {thirdParty ? (
        <p role="note" className="crumb warn">Alerts kommen jetzt vom Drittanbieter. Hier bearbeitest du die Texte fürs Theme-CSS; Testen und Ton macht der Drittanbieter.{' '}
          <Link to={hrefFor('scene', 'alert')}>Quelle ändern</Link></p>
      ) : (
        <p className="crumb">Ein Eintrag pro Ereignis. Zeile anklicken zum Bearbeiten, ▶ zum Testen.</p>
      )}
      <div className="stack">
        {!thirdParty && !connected && (
          <div role="note" className="banner">
            <span className="dot" aria-hidden="true" style={{ background: 'var(--warn)' }} />
            <span style={{ flex: '1 1 300px' }}>Echte Alerts kommen erst, wenn das Twitch-Konto verbunden ist. Testen geht schon jetzt.</span>
            <Link className="btn" to={hrefFor('setup') + '#twitch'} style={{ minHeight: 34 }}>Twitch verbinden</Link>
          </div>
        )}
        <section aria-label="Alert-Liste" className="alist">
          <div className="alist-head" aria-hidden="true">
            <span style={{ width: 22 }} />
            <span style={{ width: 150 }}>EREIGNIS</span>
            <span style={{ flex: '1 1 auto' }}>WAS IM BILD STEHT</span>
            {!thirdParty && <span style={{ width: 120 }}>SOUND</span>}
            <span style={{ width: 132 }} />
          </div>
          {ALERT_KINDS.map(([kind, title]) => (
            <AlertRow key={kind} kind={kind} title={title} c={merged[kind]} sounds={sounds}
                      open={openKind === kind} thirdParty={thirdParty} onOpen={() => onOpen(openKind === kind ? null : kind)}
                      onSet={onSet} onTest={onTest} />
          ))}
        </section>
      </div>
    </div>
  );
}

export const title = 'Alerts';

// State around AlertsView: stored settings over the defaults, sounds, the open row, autosave.
// save(next) writes the whole twitchAlerts object and returns a promise.
export function AlertsPanel({ stored, defaults, connected, save, source, ready = true }: {
  stored: AlertSettings | null | undefined; defaults: AlertSettings | null | undefined; connected: boolean; save: (next: AlertsMap) => unknown;
  source?: unknown; ready?: boolean;
}) {
  const [sounds, setSounds] = useState<string[]>([]);
  const [openKind, setOpenKind] = useState<AlertKind | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/twitch/sounds').then((r) => (r.ok ? (r.json() as Promise<TwitchSounds>) : [])) // GET /api/twitch/sounds
      .then((l) => { if (live && Array.isArray(l)) setSounds(l); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const merged: AlertsMap = mergeAlerts(() => FALLBACK, defaults, stored);
  const latest = useLatest(merged);

  const onSet: AlertSetter = (kind, field, value) => {
    const cur = latest.get();
    const next = { ...cur, [kind]: { ...cur[kind], [field]: value } };
    latest.set(next);
    Promise.resolve(save(next)).catch(() => latest.fail(next));
  };
  const onTest = (kind: AlertKind, name: string) => postJson('/api/twitch/test/alert', { kind })
    .then(() => showToast('Test-Alert „' + name + '“ gesendet'))
    .catch(() => showToast('Test-Alert „' + name + '“ fehlgeschlagen'));

  return <AlertsView merged={merged} sounds={sounds} connected={connected}
                     openKind={openKind} onOpen={setOpenKind} onSet={onSet} onTest={onTest}
                     thirdParty={resolveSource(source) === 'thirdparty'} ready={ready} />;
}

export function Screen() {
  const twitch = useTwitch();
  const ready = useSettled(twitch.loaded);
  const global = useStore().__global__;
  const stored = global?.twitchAlerts;
  return (
    <AlertsPanel stored={stored} defaults={twitch.defaults.alerts} connected={twitch.status.state === 'connected'}
                 source={global?.alertSource} ready={ready}
                 save={(next) => savePatch('__global__', 'twitchAlerts', next, false)} />
  );
}
