import { useEffect, useRef, useState } from 'react';
import '../ui/panel.css';
import WizardShell from './WizardShell.tsx';
import Willkommen from './Willkommen.tsx';
import TwitchStep from './TwitchStep.tsx';
import ObsStep from './ObsStep.tsx';
import LookStep from './LookStep.tsx';
import AlertsStep from './AlertsStep.tsx';
import Fertig from './Fertig.tsx';
import { useSetup } from './useSetup.ts';
import { useTwitch } from '../twitch/useTwitch.ts';
import { useObsInfo } from '../shell/useConnections.ts';
import { useLive } from '../../state/useLive.ts';
import { useStore } from '../../state/store.ts';
import { navigate, type Route } from '../../router/index.tsx';
import type { SetupSnapshot } from '../../../shared/types';
import type { PostSetup } from './types.ts';

const WAIT_MS = 3000;

// Leaves the wizard for the panel. Posts at most once; navigates even when the post failed so
// nobody is trapped, but only claims "completed" when the server took it.
export function useExit(setup: SetupSnapshot | null, post: PostSetup) {
  const done = useRef(false);
  return async () => {
    if (done.current) return;
    done.current = true;
    await post({ completed: true, lastVersion: setup ? setup.version : undefined });
    navigate('/control/', true);
  };
}

// The first step that is not done yet.
export function firstIncomplete({ twitchConnected, hasChannel, obsConnected }: { twitchConnected: boolean; hasChannel: boolean; obsConnected: boolean }) {
  if (!twitchConnected && !hasChannel) return 'twitch';
  if (!obsConnected) return 'obs';
  return 'look';
}

// Willkommen, or (started, unfinished) a redirect to where the user left off.
function StartStep({ setup, failed, post }: { setup: SetupSnapshot | null; failed: boolean; post: PostSetup }) {
  const onExit = useExit(setup, post);
  const welcome = new URLSearchParams(window.location.search).get('welcome') === '1';
  const resume = !!(setup && setup.started && !setup.completed && !welcome);
  useLive();
  const twitch = useTwitch({ skip: !resume });
  const { info } = useObsInfo();
  const first = useRef(info);
  const global = useStore().__global__;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!resume) return undefined;
    const t = setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(t);
  }, [resume]);

  const ready = resume && (late || (twitch.loaded && info !== first.current && global));
  const target = ready ? firstIncomplete({
    twitchConnected: twitch.status.state === 'connected',
    hasChannel: !!(global && global.chat && global.chat.channel),
    obsConnected: info.state === 'connected'
  }) : null;
  useEffect(() => {
    if (target) navigate('/control/wizard/' + target + '/', true);
  }, [target]);

  if (!setup && !failed) return null;
  if (resume) return null;
  return (
    <WizardShell step={null}>
      <Willkommen onExit={onExit} post={post} />
    </WizardShell>
  );
}

export default function WizardApp({ route }: { route: Extract<Route, { name: 'wizard' }> }) {
  const { setup, failed, post } = useSetup();
  const exit = useExit(setup, post);
  const step = route && route.params ? route.params.step : 'start';
  // Update check: the twitch and obs steps fix one thing and return to /control/update/
  const fix = new URLSearchParams(window.location.search).get('fix') === '1';
  if (step === 'obs') return <ObsStep setup={setup} post={post} onClose={exit} fix={fix} />;
  if (step === 'twitch') return <TwitchStep setup={setup} post={post} onClose={exit} fix={fix} />;
  if (step === 'look') return <LookStep onClose={exit} />;
  if (step === 'alerts') return <AlertsStep onClose={exit} />;
  if (step === 'done') return <Fertig setup={setup} post={post} />;
  if (step === 'start') return <StartStep setup={setup} failed={failed} post={post} />;
  return null;
}
