import type { CamUpdate, TextSlice, TimerConfig } from '../../../shared/types';
import { useStore, getInstanceSlice } from '../../state/store.ts';
import { LAYOUTS } from '../../scenes/layouts/index.ts';
import { resolveInfocard } from '../../usables/infocard/InfoCard.tsx';
import CountdownCard from './live/CountdownCard.tsx';
import CameraCard from './live/CameraCard.tsx';
import CategoryCard from './live/CategoryCard.tsx';
import Flow from './live/Flow.tsx';
import TitleCard from './live/TitleCard.tsx';
import ChatLiveCard from './live/ChatLiveCard.tsx';
import AlertTestCard from './live/AlertTestCard.tsx';
import AlertPositionCard from './live/AlertPositionCard.tsx';
import InfoCardsCard from './live/InfoCardsCard.tsx';

export const title = 'Live-Steuerung';

export function Screen() {
  const state = useStore();
  const timer = getInstanceSlice<TimerConfig>('starting', { usable: 'timer' }, LAYOUTS.starting.copy);
  const cam = getInstanceSlice<CamUpdate>('game', { usable: 'cam' }, LAYOUTS.game.copy);
  const text = getInstanceSlice<TextSlice>('game', { usable: 'text' }, LAYOUTS.game.copy);
  const infocard = resolveInfocard(state.__global__ && state.__global__.infocard);
  void state; // re-render on every store change
  return (
    <div className="page">
      <h1>Live-Steuerung</h1>
      <p className="crumb">Nur das, was du während des Streams anfasst. Texte und Einrichtung liegen links.</p>
      <Flow>
        <CountdownCard slice={timer} />
        <CameraCard position={cam.position} slice={cam} />
        <AlertPositionCard placement={state.__global__?.alertPlacement} />
        <CategoryCard kicker={text.kicker} />
        <TitleCard />
        <ChatLiveCard commands={state.__global__?.twitchCommands} infoCards={infocard.cards.filter((c) => c && c.title).length} />
      </Flow>
      <div className="grid">
        <AlertTestCard source={state.__global__?.alertSource} />
        <InfoCardsCard config={infocard} />
      </div>
    </div>
  );
}
