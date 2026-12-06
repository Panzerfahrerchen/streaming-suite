import type { CamPosition } from '../../../../shared/types';

export const POSITIONS: { value: Exclude<CamPosition, 'fullscreen'>; label: string }[] = [
  { value: 'top-left', label: 'Oben links' }, { value: 'top-right', label: 'Oben rechts' },
  { value: 'middle-left', label: 'Mitte links' }, { value: 'middle-right', label: 'Mitte rechts' },
  { value: 'bottom-left', label: 'Unten links' }, { value: 'bottom-right', label: 'Unten rechts' }
];

export const PRESET_MINUTES: number[] = [3, 5, 10];

// Quick pick: store the new default duration, then restart the countdown.
export function pickAction(minutes: number): { seconds: number } {
  return { seconds: minutes * 60 };
}

// Scenes that show the info-card deck (see the layouts).
export const INFOCARD_SCENES: string[] = ['starting', 'intermission', 'ending', 'just-chatting'];
