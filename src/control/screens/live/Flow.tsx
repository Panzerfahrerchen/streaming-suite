import { Children, type CSSProperties, type ReactNode } from 'react';
import { flowLayout } from './flow.ts';

// The cards of Live-Steuerung. The first `lead` cards are a fixed top row (three side by side once there is room;
// two plus one full-width at the medium width); the rest are laid out in balanced rows of up to three (see rowSizes).
// Each card carries its width in a 6-column grid for the two- and three-column widths; the panel.css container
// queries pick which one applies.
export default function Flow({ lead = 3, children }: { lead?: number; children: ReactNode }) {
  const cards = Children.toArray(children);
  const { two, three } = flowLayout(cards.length, lead);
  return (
    <div className="flowbox">
      <div className="grid flow">
        {cards.map((card, i) => <div key={i} style={{ '--s2': two[i], '--s3': three[i] } as CSSProperties}>{card}</div>)}
      </div>
    </div>
  );
}
