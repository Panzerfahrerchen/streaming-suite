import type { AlertPlacement, AlertSource, EmbedSize, EmbedSlot } from '../../../shared/types';

// Where alerts appear on the 1920x1080 design box, for the native banner and for an embedded
// third-party alert box. The settings are stored loosely, so every reader goes through resolve*.
export const ALERT_PLACEMENTS: readonly AlertPlacement[] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const SIZES: readonly EmbedSize[] = [100, 75, 50];

export const MARGIN = 48;

export function resolveSource(v: unknown): AlertSource {
  return v === 'thirdparty' ? 'thirdparty' : 'native';
}

// The embed slot the mode uses: third-party shows the full embed, native may add the donation embed.
export function activeSlot(source: unknown): EmbedSlot {
  return resolveSource(source) === 'thirdparty' ? 'full' : 'donation';
}

export function resolvePlacement(v: unknown): AlertPlacement {
  return ALERT_PLACEMENTS.find((p) => p === v) ?? 'top-left';
}

export function resolveEmbedSize(v: unknown): EmbedSize {
  return SIZES.find((s) => s === v) ?? 100;
}

const parts = (p: AlertPlacement) => p.split('-') as ['top' | 'bottom', 'left' | 'center' | 'right'];

// CSS offsets of the native banner's wrapper (position: absolute inside the stage).
type NativeBox = { left?: number | string; right?: number; top?: number; bottom?: number; transform?: string };

export function nativeBox(p: AlertPlacement): NativeBox {
  const [v, h] = parts(p);
  const box: NativeBox = { [v]: MARGIN };
  if (h === 'center') { box.left = '50%'; box.transform = 'translateX(-50%)'; }
  else box[h] = MARGIN;
  return box;
}

// The edge the native banner slides in from: vertical for the center spots, sideways for the corners.
export function slideFrom(p: AlertPlacement): 'top' | 'bottom' | 'left' | 'right' {
  const [v, h] = parts(p);
  return h === 'center' ? v : h;
}

// The embed is a frame in the edge cell of the chosen spot, and the SHAPE of that frame is how the provider's page learns
// the spot: the width depends on the column (left 960, center 1040, right 1120) and the height on the row (top 540,
// bottom 600), so the six aspect ratios all differ and the provider's CSS tells them apart with media queries (see
// EMBED_BANDS / anchorRules in snippets.ts). A resized iframe changes its viewport, so a changed spot applies at once, no reload and
// no script. The frame hugs the matching screen edge, so the card anchored in its corner sits in the screen's corner.
// The size draws the frame scaled down: at 50 % the provider lays the alert out on a frame twice as big (same ratio) and
// it is drawn at half size, so its text is half as big and the 48px margin shrinks with it.
// BREAKING CHANGE WARNING: these sizes (and the +-0.02 tolerance of EMBED_BANDS in snippets.ts) are baked into the
// media queries of every snippet a streamer already pasted into Streamlabs. Changing one makes those pasted snippets
// stop matching their spot until they are copied again.
export const EMBED_FRAME_W = { left: 960, center: 1040, right: 1120 } as const;
export const EMBED_FRAME_H = { top: 540, bottom: 600 } as const;
const CANVAS = { w: 1920, h: 1080 };

export function embedBox(p: AlertPlacement, size: EmbedSize): { left: number; top: number; width: number; height: number; transform: string; transformOrigin: string } {
  const [v, h] = parts(p);
  const k = size / 100;
  const w = EMBED_FRAME_W[h];
  const ht = EMBED_FRAME_H[v];
  return {
    left: h === 'left' ? 0 : h === 'right' ? CANVAS.w - w : (CANVAS.w - w) / 2,
    top: v === 'top' ? 0 : CANVAS.h - ht,
    width: w / k, height: ht / k,
    transform: `scale(${k})`, transformOrigin: 'top left'
  };
}
