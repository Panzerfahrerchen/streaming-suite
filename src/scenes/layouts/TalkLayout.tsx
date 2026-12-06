import { InfoCard, resolveInfocard } from '../../usables/infocard/InfoCard.tsx';
import { Rings, MarkerNote, CamBrackets, SceneBackground, ringsHole } from '../../theme/components.tsx';
import ChatFeed from '../../chat/ChatFeed.tsx';
import { resolveChat } from '../../chat/settings.ts';
import { AlertBanner, defaults as alertDefaults } from '../../usables/alert/Alert.tsx';
import { getSlice } from '../../state/store.ts';
import { resolveLook } from '../../theme/look.ts';
import type { LayoutProps } from './types.ts';

// transparent stage: the ground (.talk-ground) has a hole where the cam frame sits,
// so a native OBS webcam source placed behind the browser source shows through it
export const ground = 'transparent';
export const copy = {
  text: { kicker: 'Just Chatting', headline: '', note: 'hi chat!' }
};
export const copyFor = (channel: string) => ({ ...copy, text: { ...copy.text, headline: channel } });

export function Layout({ slots, globals, scene }: Pick<LayoutProps, 'slots' | 'globals' | 'scene'>) {
  const look = resolveLook(globals);
  return (
    <>
      <div className="talk-ground">
        <SceneBackground look={look} hole={ringsHole(200, 960, 1040)} />
        <Rings color="var(--rings)" style={{ left: -320, bottom: -400, width: 1040, height: 1040 }} />
      </div>
      {slots.kicker && <div className="m talk-chip">{slots.kicker}</div>}
      <div style={{ left: 80, top: 160, width: 1200, height: 676 }}>
        {slots.cam}
        <CamBrackets />
      </div>
      <div className="talk-plate-row">
        {slots.headline && <div className="h talk-plate">{slots.headline}</div>}
        <MarkerNote size={40} rotate={-3}>{slots.note}</MarkerNote>
      </div>
      <div className="chat">
        <div className="m chat-label">Chat</div>
        <ChatFeed settings={resolveChat(globals.chat)} />
      </div>
      <div className="talk-alert"><AlertBanner compact slice={{ ...alertDefaults, ...getSlice('alert', 'alert.update') }} /></div>
      <div className="infocard-slot" style={{ left: 80, bottom: 24 }}><InfoCard scene={scene} config={resolveInfocard(globals.infocard)} /></div>
    </>
  );
}
