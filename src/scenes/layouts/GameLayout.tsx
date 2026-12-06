import { CamBrackets } from '../../theme/components.tsx';
import { gameCamBox } from './gameCam.ts';
import type { LayoutProps } from './types.ts';

export const ground = 'transparent';
export const copy = {
  text: { kicker: 'Gameplay', headline: '' },
  cam: { position: 'bottom-left' }
};
export const copyFor = (channel: string) => ({ ...copy, text: { ...copy.text, headline: channel } });

export function Layout({ slots, slices }: Pick<LayoutProps, 'slots' | 'slices'>) {
  const { frame, plate } = gameCamBox(slices.cam && slices.cam.position);
  return (
    <>
      <div style={frame}>{slots.cam}{frame.width < 1920 && <CamBrackets single />}</div>
      {slots.headline && <div className="h game-plate" style={plate}>{slots.headline}</div>}
      {slots.kicker && <div className="m game-tag"><span className="dot" />{slots.kicker}</div>}
    </>
  );
}
