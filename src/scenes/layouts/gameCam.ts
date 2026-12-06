// Cam frame + name plate placement for the game overlay (1920x1080 design box).
export const GAME_POSITIONS = ['fullscreen', 'top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right'];

const W = 480;
const H = 270;
const MARGIN = 48;
const LEFT = MARGIN;
const RIGHT = 1920 - MARGIN - W;
const TAG_CLEARANCE = 120; // top-left sits below the game tag (top-left, 48px + its height)

const SPOTS = {
  'top-left': { left: LEFT, top: TAG_CLEARANCE },
  'top-right': { left: RIGHT, top: MARGIN },
  'middle-left': { left: LEFT, top: (1080 - H) / 2 },
  'middle-right': { left: RIGHT, top: (1080 - H) / 2 },
  'bottom-left': { left: LEFT, top: 1080 - 96 - H },
  'bottom-right': { left: RIGHT, top: 1080 - 96 - H }
};

// {frame: {left, top, width, height}, plate: {left, top} | {left, bottom}}. The plate sits
// directly below the frame, or inside it (bottom-left) when the frame fills the canvas.
export function gameCamBox(position: unknown) {
  if (position === 'fullscreen') {
    return { frame: { left: 0, top: 0, width: 1920, height: 1080 }, plate: { left: MARGIN, bottom: MARGIN } };
  }
  // an unknown position (or an inherited member) is looked up as before
  const at = SPOTS[position as keyof typeof SPOTS] || SPOTS['bottom-left'];
  return { frame: { ...at, width: W, height: H }, plate: { left: at.left, top: at.top + H } };
}
