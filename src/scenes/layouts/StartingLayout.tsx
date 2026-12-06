import { InfoCard, resolveInfocard } from '../../usables/infocard/InfoCard.tsx';
import { TopBars, Footer, Kicker, MarkerNote, Hero, SceneBackground, ringsHole } from '../../theme/components.tsx';
import { resolveLook } from '../../theme/look.ts';
import { footerCopy, footerOf, liveKicker } from './channel.ts';
import type { TextSlice } from '../../../shared/types';
import type { LayoutProps } from './types.ts';

export const ground = 'base';
export const copy = {
  text: { kicker: liveKicker(''), headline: 'Stream\nstartet', note: 'schön, dass du da bist!', ...footerCopy('') },
  timer: { note: 'Snacks holen!', doneText: 'LIVE', doneNote: 'jeden Moment!' }
};
// The channel-aware defaults: kicker "<channel> · Live" (or just "Live").
export const copyFor = (channel: string) => ({ ...copy, text: { ...copy.text, kicker: liveKicker(channel), ...footerCopy(channel) } });

export function Layout({ slots, globals, slices, scene }: Pick<LayoutProps, 'slots' | 'globals' | 'slices' | 'scene'>) {
  const footer = footerOf(slices.text as TextSlice | undefined);
  return (
    <>
      <SceneBackground look={resolveLook(globals)} hole={ringsHole(1400, 540, 1200)} />
      <TopBars />
      <Hero logo={resolveLook(globals).logo} />
      <MarkerNote style={{ right: 120, top: 112 }}>{slots.note}</MarkerNote>
      <div className="column">
        {slots.kicker && <Kicker>{slots.kicker}</Kicker>}
        <div className="h headline">{slots.headline}</div>
        {slots.timer}
      </div>
      <Footer left={footer.left} right={footer.right} />
      <div className="infocard-slot" style={{ left: 128, bottom: 180 }}><InfoCard scene={scene} config={resolveInfocard(globals.infocard)} /></div>
    </>
  );
}
