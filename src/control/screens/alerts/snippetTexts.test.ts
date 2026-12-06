import { describe, it, expect } from 'vitest';
import type { AlertKind } from '../../../../shared/types';
import { snippetTexts, variationNote, DEFAULT_ALERT_TEXTS, type SnippetText } from './snippetTexts.ts';

const base = (): Record<AlertKind, SnippetText> => structuredClone(DEFAULT_ALERT_TEXTS);

describe('snippetTexts', () => {
  it('keeps plain labels and the note as they are', () => {
    const t = snippetTexts(base());
    expect(t.follow).toEqual({ label: 'Neuer Follower', note: 'danke!' });
    expect(t.raid.note).toBe('willkommen, Raider!');
  });
  it('strips placeholders from the label', () => {
    expect(snippetTexts(base()).resub.label).toBe('Resub');
    const a = base(); a.sub.label = 'Sub: {tier}'; a.gift.label = 'Geschenk - {n}';
    const t = snippetTexts(a);
    expect(t.sub.label).toBe('Sub');
    expect(t.gift.label).toBe('Geschenk');
  });
  it('falls back to the kind title when nothing is left', () => {
    expect(snippetTexts(base()).cheer.label).toBe('Bits');
    const a = base(); a.giftbomb.label = '{n}';
    expect(snippetTexts(a).giftbomb.label).toBe('Sub-Bomb');
  });
  it('adds the donation text', () => {
    expect(snippetTexts(base()).donation).toEqual({ label: 'Spende', note: 'danke!' });
  });
});

describe('variationNote', () => {
  it('just names where the chosen type lives in Streamlabs', () => {
    expect(variationNote('sub')).toBe('Streamlabs: Alert-Typ „Subscription“.');
    expect(variationNote('resub')).toBe('Streamlabs: Alert-Typ „Subscription“, Variation „Resub“.');
    expect(variationNote('giftbomb')).toBe('Streamlabs: Alert-Typ „Subscription“, Variation „Sub-Bomb“.');
    expect(variationNote('gift')).toBe('Streamlabs: Alert-Typ „Subscription“, Variation „Sub-Geschenk“.');
  });
  it('has no note for the types with their own tab', () => {
    for (const k of ['follow', 'cheer', 'raid', 'donation'] as const) expect(variationNote(k)).toBeNull();
  });
});
