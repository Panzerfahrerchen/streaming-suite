import { describe, it, expect } from 'vitest';
import { gameCamBox, GAME_POSITIONS } from './gameCam.ts';

describe('gameCamBox', () => {
  it('keeps the original bottom-left placement with the plate right below the frame', () => {
    expect(gameCamBox('bottom-left')).toEqual({
      frame: { left: 48, top: 714, width: 480, height: 270 },
      plate: { left: 48, top: 984 }
    });
  });
  it.each([
    ['top-left', { left: 48, top: 120 }],       // below the game tag
    ['top-right', { left: 1392, top: 48 }],
    ['middle-left', { left: 48, top: 405 }],
    ['middle-right', { left: 1392, top: 405 }],
    ['bottom-right', { left: 1392, top: 714 }]
  ])('places %s', (pos, at) => {
    const { frame, plate } = gameCamBox(pos);
    expect(frame).toEqual({ ...at, width: 480, height: 270 });
    expect(plate).toEqual({ left: at.left, top: at.top + 270 });
  });
  it('fullscreen covers the whole canvas and puts the plate inside, bottom-left', () => {
    expect(gameCamBox('fullscreen')).toEqual({
      frame: { left: 0, top: 0, width: 1920, height: 1080 },
      plate: { left: 48, bottom: 48 }
    });
  });
  it('falls back to bottom-left for an unknown position', () => {
    expect(gameCamBox('nope')).toEqual(gameCamBox('bottom-left'));
    expect(gameCamBox(undefined)).toEqual(gameCamBox('bottom-left'));
  });
  it('offers all seven positions, fullscreen included', () => {
    expect(GAME_POSITIONS).toEqual(['fullscreen', 'top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']);
  });
  it('keeps every frame inside the 1920x1080 canvas', () => {
    for (const p of GAME_POSITIONS) {
      const { frame } = gameCamBox(p);
      expect(frame.left + frame.width).toBeLessThanOrEqual(1920);
      expect(frame.top + frame.height).toBeLessThanOrEqual(1080);
    }
  });
});
