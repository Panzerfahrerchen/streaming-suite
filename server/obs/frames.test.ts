import { describe, it, expect } from 'vitest';
import { gameCamBox, GAME_POSITIONS } from '../../src/scenes/layouts/gameCam.js';

import { camFrame } from './frames.js';

describe('obs/frames (server) stays in step with the scene layouts', () => {
  it.each(GAME_POSITIONS)('game %s matches gameCamBox', (pos) => {
    expect(camFrame('game', pos)).toEqual(gameCamBox(pos).frame);
  });
  it('game falls back to bottom-left like gameCamBox', () => {
    expect(camFrame('game', 'nowhere')).toEqual(gameCamBox('nowhere').frame);
  });
  it('talk is the fixed 1200x676 frame the layout draws', () => {
    expect(camFrame('talk', 'whatever')).toEqual({ left: 80, top: 160, width: 1200, height: 676 });
  });
  it('other layouts have no cam frame', () => {
    expect(camFrame('starting', 'x')).toBeNull();
  });
});
