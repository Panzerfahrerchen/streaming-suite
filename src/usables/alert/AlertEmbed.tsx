import type { AlertPlacement, EmbedSize, EmbedSlot } from '../../../shared/types';
import { embedBox } from '../../scenes/layouts/alertPlacement.ts';

// The streamer's own third-party alert page, served as a frame by our server; never takes clicks. The spot is the
// frame's shape and position (see embedBox): the src does not depend on it, so a changed spot only resizes the running
// iframe and never reloads the page.
export function AlertEmbed({ slot, rev, placement, size }: { slot: EmbedSlot; rev: number; placement: AlertPlacement; size: EmbedSize }) {
  return (
    <iframe
      src={`/api/alerts/embed/${slot}/frame?rev=${rev}`}
      referrerPolicy="no-referrer"
      allow="autoplay"
      title="Alert des Drittanbieters"
      tabIndex={-1}
      style={{ ...embedBox(placement, size), border: 0, background: 'transparent', pointerEvents: 'none' }}
    />
  );
}
