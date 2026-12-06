import { Rings, Kicker, MarkerNote, SceneBackground, ringsHole } from '../../theme/components.tsx';
import { InfoCard, resolveInfocard } from '../../usables/infocard/InfoCard.tsx';
import { useMarkerPhase } from '../../theme/motion.ts';
import { resolveLook } from '../../theme/look.ts';
import type { TextSlice } from '../../../shared/types';
import type { LayoutProps } from './types.ts';

export const ground = 'main';
export const copy = {
  text: { kicker: 'Kurze Pause', headline: 'Bin gleich\nzurück', note: 'nicht weglaufen!', slot: '!discord' }
};
// The note sits on a tape strip: the tape rolls on, the note is written on it, and the
// whole thing reverses. Longer write/fade windows leave room for the tape.
const TAPE_CYCLE = { writeMs: 1800, fadeMs: 1200 };

export function Layout({ slots, globals, slices, scene }: Pick<LayoutProps, 'slots' | 'globals' | 'slices' | 'scene'>) {
  const phase = useMarkerPhase(TAPE_CYCLE);
  const look = resolveLook(globals);
  const media = look.background.kind === 'image' || look.background.kind === 'video';
  const slot = (slices.text as TextSlice | undefined)?.slot ?? '';
  return (
    <>
      <SceneBackground look={look} onMain hole={ringsHole(1427, 534, 1480)} />
      <Rings dot={false} color="var(--rings-on-main)" style={{ right: -247, top: -206, width: 1480, height: 1480 }} />
      <div className="column" style={{ color: media ? 'var(--text)' : 'var(--ink-on-main)' }}>
        {slots.kicker && <Kicker onMain>{slots.kicker}</Kicker>}
        <div className="h headline">{slots.headline}</div>
        {slot && <div style={{ fontSize: 40, fontWeight: 700 }}>{slot}</div>}
        {slots.note && (
          <div className="tape" data-phase={phase}>
            <MarkerNote size={40} rotate={0} className="after-tape" phase={phase}>{slots.note}</MarkerNote>
          </div>
        )}
      </div>
      <div className="infocard-slot" style={{ left: 128, bottom: 80 }}><InfoCard scene={scene} config={resolveInfocard(globals.infocard)} onMain /></div>
    </>
  );
}
