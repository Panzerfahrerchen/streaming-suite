import type { AlertPlacement } from '../../../../shared/types';

// The German names of the six alert spots, shared by the source card and the Live-Steuerung card.
export const PLACEMENT_LABELS: Record<AlertPlacement, string> = {
  'top-left': 'Oben links', 'top-center': 'Oben Mitte', 'top-right': 'Oben rechts',
  'bottom-left': 'Unten links', 'bottom-center': 'Unten Mitte', 'bottom-right': 'Unten rechts',
};
