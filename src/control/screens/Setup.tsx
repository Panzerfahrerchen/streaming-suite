import { useEffect } from 'react';
import type { Global } from '../../../shared/types';
import { Eyebrow } from '../ui/ui.tsx';
import { navigate } from '../../router/index.tsx';
import { useSettled } from '../useSettled.ts';
import { hrefFor } from '../routes.ts';
import { useStore } from '../../state/store.ts';
import { useTwitch, type TwitchData } from '../twitch/useTwitch.ts';
import { useObsInfo, type ObsInfo } from '../shell/useConnections.ts';
import { resolveChat } from '../../chat/settings.ts';
import TwitchCard from './setup/TwitchCard.tsx';
import ObsCard from './setup/ObsCard.tsx';
import ChatSetupCard from './setup/ChatSetupCard.tsx';

interface SetupViewProps {
  twitch: TwitchData & { refresh: () => Promise<void> };
  obs: ObsInfo;
  refreshObs: () => Promise<void>;
  globals: Global;
  ready?: boolean;
}

// ready=false: the Twitch status has not arrived yet. The cards are held back because the card order
// depends on it (an unconnected Twitch card goes first), and drawing them early made the page jump.
export function SetupView({ twitch, obs, refreshObs, globals, ready = true }: SetupViewProps) {
  const connected = twitch.status.state === 'connected';
  const twitchCard = <TwitchCard key="twitch" twitch={twitch} />;
  return (
    <div className="page">
      <Eyebrow>Einrichtung</Eyebrow>
      <h1>Verbindungen</h1>
      <p className="crumb">Einmal einstellen, dann in Ruhe lassen. Jede Verbindung zeigt oben ihren Zustand.</p>

      <section id="verbindungen" aria-labelledby="h-con" className="stack" aria-busy={ready ? undefined : 'true'}>
        <h2 className="sec" id="h-con">VERBINDUNGEN</h2>
        {ready && (
          <>
            {!connected && twitchCard}
            <ObsCard info={obs} refresh={refreshObs} />
            <ChatSetupCard settings={resolveChat(globals.chat)} lockedChannel={connected && twitch.status.login ? twitch.status.login.toLowerCase() : null} />
            {connected && twitchCard}
          </>
        )}
      </section>
    </div>
  );
}

export const title = 'Verbindungen';

// Old bookmarks /control/setup/#look and #stinger now live on their own pages.
export function redirectOldAnchor(hash: string, go: (to: string, replace?: boolean) => void = navigate) {
  if (hash === '#look' || hash === '#stinger') go(hrefFor(hash.slice(1) as 'look' | 'stinger'), true);
}

export function Screen() {
  const twitch = useTwitch();
  const ready = useSettled(twitch.loaded);
  const { info, refresh } = useObsInfo();
  const globals = useStore().__global__ || {};
  useEffect(() => { redirectOldAnchor(window.location.hash); }, []);
  return <SetupView twitch={twitch} obs={info} refreshObs={refresh} globals={globals} ready={ready} />;
}
