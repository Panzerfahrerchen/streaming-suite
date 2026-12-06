import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandsView } from './Commands.tsx';
import { hasOpenPlaceholder, openPlaceholders } from './commands/placeholders.ts';

describe('placeholders', () => {
  it('flags [...] patterns but not {user}', () => {
    expect(hasOpenPlaceholder('Komm in den [DISCORD-INVITE]')).toBe(true);
    expect(hasOpenPlaceholder('hallo {user}')).toBe(false);
    expect(hasOpenPlaceholder('')).toBe(false);
  });
  it('lists the distinct open placeholders across replies', () => {
    expect(openPlaceholders([{ reply: 'a [X] b' }, { reply: '[Y] [X]' }, { reply: 'ok' }])).toEqual(['[X]', '[Y]']);
  });
});

const cmds = [
  { trigger: '!discord', reply: 'Join [DISCORD-INVITE]', cooldownSeconds: 30, enabled: true },
  { trigger: 'bad', reply: 'hi {user}', cooldownSeconds: 10, enabled: false }
];
const info = { cards: [{ command: '!discord', title: 'Discord', sub: 'x', note: 'komm rein!' }, { command: '!socials', title: '', sub: '', note: '' }], showSeconds: 12, gapSeconds: 90 };
const html = renderToStaticMarkup(<CommandsView commands={cmds} info={info} onCommands={() => {}} onInfo={() => {}} />);

describe('CommandsView', () => {
  it('names its sidebar section above the title', () => {
    expect(html).toMatch(/<p class="crumb"[^>]*>Chat &amp; Twitch<\/p><h1 id="h-cmd"/);
  });
  it('has a table that shares the width (no scroll box) with a labelled remove button per row', () => {
    expect(html).toContain('class="ctable"');
    expect(html).not.toContain('scroll');
    expect(html).toContain('aria-label="Befehl !discord entfernen"');
    expect(html).toContain('aria-label="Befehl bad entfernen"');
  });
  it('lists the open placeholders in the accent colour', () => {
    expect(html).toContain('Platzhalter in Antworten noch offen');
    expect(html).toContain('[DISCORD-INVITE]');
  });
  it('warns when a trigger does not start with !', () => {
    expect(html).toContain('Trigger sollte mit ! beginnen');
  });
  it('shows the add button and the {user} note', () => {
    expect(html).toContain('Befehl hinzufügen');
    expect(html).toContain('{user}');
  });
  it('info cards: settings, empty card marked, add tile is last', () => {
    expect(html).toContain('Sichtbar für');
    expect(html).toContain('Pause dazwischen');
    expect(html).toContain('· noch leer');
    expect(html.lastIndexOf('Karte hinzufügen')).toBeGreaterThan(html.lastIndexOf('Karte 2'));
    expect(html).toContain('aria-label="Karte 1 entfernen"');
  });
  it('empty command list and empty deck still render', () => {
    const out = renderToStaticMarkup(<CommandsView commands={[]} info={{ ...info, cards: [] }} onCommands={() => {}} onInfo={() => {}} />);
    expect(out).toContain('Befehl hinzufügen');
    expect(out).toContain('Karte hinzufügen');
  });
});
