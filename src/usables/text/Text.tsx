import type { TextSlice } from '../../../shared/types';
import type { Usable } from '../types.ts';
import './Text.css';

export const defaults = { headline: '', subtext: '', kicker: '', note: '', visible: true };

export function Scene({ slice }: { slice: TextSlice }) {
  return (
    <div className="usable" style={{ display: slice.visible === false ? 'none' : 'flex' }}>
      <div className="text">{slice.headline || ''}</div>
      <div className="subtext">{slice.subtext || ''}</div>
    </div>
  );
}

// Named slots for layout components. Headline lines are split on \n.
export function Slots({ slice }: { slice: TextSlice }) {
  const lines = String(slice.headline || '').split('\n');
  return {
    kicker: slice.kicker || null,
    headline: slice.headline
      ? lines.map((line, i) => (i === 0 ? line : [<br key={i} />, line]))
      : null,
    note: slice.note || null
  };
}

export default { name: 'text', events: ['text'], stateEvent: 'text', defaults, Scene, Slots } satisfies Usable<TextSlice>;
