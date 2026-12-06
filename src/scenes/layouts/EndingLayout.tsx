import { InfoCard, resolveInfocard } from '../../usables/infocard/InfoCard.tsx';
import { TopBars, Footer, Kicker, MarkerNote, Hero, SceneBackground, ringsHole } from '../../theme/components.tsx';
import { resolveLook } from '../../theme/look.ts';
import { footerCopy, footerOf } from './channel.ts';
import type { TextSlice } from '../../../shared/types';
import type { LayoutProps } from './types.ts';

export const ground = 'base';
export const copy = {
  text: { kicker: 'Stream vorbei', headline: 'Danke fürs\nZuschauen', note: 'bis zum nächsten Mal!', ...footerCopy('') }
};
export const copyFor = (channel: string) => ({ ...copy, text: { ...copy.text, ...footerCopy(channel) } });

export function Layout({ slots, globals, slices, scene }: Pick<LayoutProps, 'slots' | 'globals' | 'slices' | 'scene'>) {
  const look = resolveLook(globals);
  const footer = footerOf(slices.text as TextSlice | undefined);
  return (
    <>
      <SceneBackground look={look} hole={ringsHole(1400, 540, 1200)} />
      <TopBars />
      <Hero logo={look.logo} />
      <div className="column">
        {slots.kicker && <Kicker style={{ color: 'var(--muted)' }}>{slots.kicker}</Kicker>}
        <div className="h headline">{slots.headline}</div>
        <div><MarkerNote size={44} rotate={-5}>{slots.note}</MarkerNote></div>
      </div>
      <Footer left={footer.left} right={footer.right} />
      <div className="infocard-slot" style={{ left: 128, bottom: 180 }}><InfoCard scene={scene} config={resolveInfocard(globals.infocard)} /></div>
    </>
  );
}
