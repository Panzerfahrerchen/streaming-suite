import type { AlertKind } from '../../../../shared/types';
import { ALERT_KINDS } from '../../alertKinds.ts';

export type SnippetKind = AlertKind | 'donation';
export type SnippetText = { label: string; note: string };

// The built-in alert defaults (label and note), the fallback when the card has no live alert settings.
// Same texts as DEFAULT_COPY in server/twitch/alertMap.ts (pinned by snippetTexts.drift.test.ts).
export const DEFAULT_ALERT_TEXTS: Record<AlertKind, SnippetText> = {
  follow: { label: 'Neuer Follower', note: 'danke!' },
  sub: { label: 'Neuer Sub', note: 'willkommen!' },
  resub: { label: 'Resub · {n} Monate', note: 'danke fürs Bleiben!' },
  giftbomb: { label: 'Sub-Geschenk', note: 'Ehrenmann!' },
  gift: { label: 'Sub-Geschenk', note: 'danke!' },
  cheer: { label: '{n} Bits', note: 'danke!' },
  raid: { label: 'Raid', note: 'willkommen, Raider!' },
};

// A CSS label is static text, so the placeholders of a built-in label are cut off ('Resub · {n} Monate' -> 'Resub');
// a label that is only a placeholder falls back to the kind's title ('{n} Bits' -> 'Bits').
function staticLabel(label: string, kind: AlertKind): string {
  if (!label.includes('{')) return label;
  const kept = label.slice(0, label.indexOf('{')).replace(/[\s·:-]+$/, '');
  return kept || (ALERT_KINDS.find(([k]) => k === kind)?.[1] ?? '');
}

export function snippetTexts(alerts: Record<AlertKind, SnippetText>): Record<SnippetKind, SnippetText> {
  const out = { donation: { label: 'Spende', note: 'danke!' } } as Record<SnippetKind, SnippetText>;
  for (const [kind] of ALERT_KINDS) out[kind] = { label: staticLabel(alerts[kind].label, kind), note: alerts[kind].note };
  return out;
}

const SUBSCRIPTION = 'Streamlabs: Alert-Typ „Subscription“';
const VARIATION_NOTE: Partial<Record<SnippetKind, string>> = {
  sub: SUBSCRIPTION + '.',
  resub: SUBSCRIPTION + ', Variation „Resub“.',
  giftbomb: SUBSCRIPTION + ', Variation „Sub-Bomb“.',
  gift: SUBSCRIPTION + ', Variation „Sub-Geschenk“.',
};

// Streamlabs has one Subscription tab; resub, gift sub and sub bomb are variations of it, not tabs of their own.
// The note just names where the chosen type lives.
export function variationNote(kind: SnippetKind): string | null {
  return VARIATION_NOTE[kind] ?? null;
}
