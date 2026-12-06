import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AlertsView } from './Alerts.tsx';
import { insertAtCursor, fillSample } from './alerts/chips.ts';

describe('insertAtCursor', () => {
  it('replaces the selection', () => {
    expect(insertAtCursor('Danke {n}!', { start: 6, end: 9 }, '{tier}')).toEqual({ value: 'Danke {tier}!', cursor: 12 });
  });
  it('inserts at a collapsed cursor', () => {
    expect(insertAtCursor('ab', { start: 1, end: 1 }, '{n}')).toEqual({ value: 'a{n}b', cursor: 4 });
  });
  it('appends when there is no selection info', () => {
    expect(insertAtCursor('ab', null, '{n}')).toEqual({ value: 'ab{n}', cursor: 5 });
  });
});

describe('fillSample', () => {
  it('replaces the placeholders with sample values', () => {
    expect(fillSample('{n} Monate von {recipient}')).toBe('6 Monate von Empfänger');
  });
});

const merged = Object.fromEntries(['follow', 'sub', 'resub', 'giftbomb', 'gift', 'cheer', 'raid'].map((k) => [k,
  { enabled: true, label: k.toUpperCase() + ' Label', extra: '', note: 'Notiz ' + k, sound: '', volume: 0.8 }]));
const view = (extra = {}) => renderToStaticMarkup(
  <AlertsView merged={merged} sounds={['a.mp3']} connected openKind={null} onOpen={() => {}} onSet={() => {}} onTest={() => {}} {...extra} />
);

describe('AlertsView', () => {
  it('names its sidebar section above the title', () => {
    expect(view()).toMatch(/<p class="crumb"[^>]*>Chat &amp; Twitch<\/p><h1>Alerts<\/h1>/);
  });
  it('shows the not-connected banner only while Twitch is missing', () => {
    expect(view({ connected: false })).toContain('Echte Alerts kommen erst');
    expect(view({ connected: false })).toContain('/control/setup/#twitch');
    expect(view()).not.toContain('Echte Alerts kommen erst');
  });
  it('lists seven rows with a summary and an expand button each, all collapsed', () => {
    const html = view();
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(7);
    expect(html).not.toContain('aria-expanded="true"');
    expect(html).toContain('RAID Label');
    expect(html).toContain('Notiz raid');
  });
  it('expands exactly one row, with chips, sound and volume', () => {
    const html = view({ openKind: 'raid' });
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
    for (const chip of ['{n}', '{tier}', '{recipient}', '{message}']) expect(html).toContain(chip);
    expect(html).toContain('Überschrift');
    expect(html).toContain('Lautstärke');
  });
  it('keeps a stored sound that is no longer in the sound folder selectable', () => {
    const html = view({ openKind: 'follow', merged: { ...merged, follow: { ...merged.follow, sound: 'gone.mp3' } } });
    expect(html).toContain('<option value="gone.mp3"');
    expect(html).toContain('a.mp3');
  });
});
