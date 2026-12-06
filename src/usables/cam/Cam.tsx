import type { CamUpdate } from '../../../shared/types';
import type { Usable } from '../types.ts';
import './Cam.css';

export const defaults = { position: 'fullscreen', shape: '16:9' };

// The camera itself is an OBS source behind this browser source; the frame only draws the
// border (and OBS moves the source to it, see obs/). Fills its parent: the layout sets the size.
export function CamFrame() {
  return <div className="cam-frame" />;
}

// Legacy (layout-less) rendering: just the frame, positioned by slice.position/shape.
export function Scene({ slice }: { slice: CamUpdate }) {
  return (
    <div className={'usable cam cam-' + slice.position + ' cam-shape-' + slice.shape}>
      <CamFrame />
    </div>
  );
}

export function Slots() {
  return { cam: <CamFrame /> };
}

export default { name: 'cam', events: ['cam.update'], stateEvent: 'cam.update', defaults, Scene, Slots } satisfies Usable<CamUpdate>;
