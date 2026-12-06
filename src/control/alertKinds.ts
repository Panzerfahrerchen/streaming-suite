// The Twitch alert kinds, in panel order (same keys as twitch/alerts.js).
import type { AlertConfig, AlertKind } from '../../shared/types';

export const ALERT_KINDS: [AlertKind, string][] = [
  ['follow', 'Follow'], ['sub', 'Sub'], ['resub', 'Resub'], ['giftbomb', 'Sub-Bomb'],
  ['gift', 'Sub-Geschenk'], ['cheer', 'Bits'], ['raid', 'Raid']
];

export type AlertSettings = Partial<Record<AlertKind, Partial<AlertConfig>>>;

// One entry per alert kind: the stored settings over the server defaults over `base` (what the caller needs as its own
// floor). Both settings objects are stored loosely, so anything that is not an object counts as empty.
export function mergeAlerts<T extends object>(
  base: (kind: AlertKind) => T, defaults: AlertSettings | null | undefined, stored: AlertSettings | null | undefined
): Record<AlertKind, T & Partial<AlertConfig>> {
  const d: AlertSettings = defaults && typeof defaults === 'object' ? defaults : {};
  const s: AlertSettings = stored && typeof stored === 'object' ? stored : {};
  return Object.fromEntries(ALERT_KINDS.map(([k]) => [k, { ...base(k), ...d[k], ...(s[k] || {}) }])) as Record<AlertKind, T & Partial<AlertConfig>>;
}
