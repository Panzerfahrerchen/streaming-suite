// Where the cam frame sits on the 1920x1080 design canvas, per layout. Mirrors
// src/scenes/layouts/gameCam.js (game) and TalkLayout.jsx (talk); src/obs/frames.test.js
// keeps the two in step.
const W = 480;
const H = 270;
const MARGIN = 48;
const LEFT = MARGIN;
const RIGHT = 1920 - MARGIN - W;
const TAG_CLEARANCE = 120;

export interface Frame { left: number; top: number; width: number; height: number }
type Spot = 'top-left' | 'top-right' | 'middle-left' | 'middle-right' | 'bottom-left' | 'bottom-right';

const SPOTS: Record<Spot, { left: number; top: number }> = {
  'top-left': { left: LEFT, top: TAG_CLEARANCE },
  'top-right': { left: RIGHT, top: MARGIN },
  'middle-left': { left: LEFT, top: (1080 - H) / 2 },
  'middle-right': { left: RIGHT, top: (1080 - H) / 2 },
  'bottom-left': { left: LEFT, top: 1080 - 96 - H },
  'bottom-right': { left: RIGHT, top: 1080 - 96 - H }
};

// {left, top, width, height} or null when the layout has no cam frame.
function camFrame(layout: string | undefined, position: string | undefined): Frame | null {
  if (layout === 'talk') return { left: 80, top: 160, width: 1200, height: 676 };
  if (layout !== 'game') return null;
  if (position === 'fullscreen') return { left: 0, top: 0, width: 1920, height: 1080 };
  return { ...(SPOTS[position as Spot] || SPOTS['bottom-left']), width: W, height: H }; // the position is stored state, so it may be anything; unknown ones fall back
}

export { camFrame };
