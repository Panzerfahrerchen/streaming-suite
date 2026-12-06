import { describe, it, expect } from 'vitest';
import type { CommandConfig } from '../../../../shared/types';
import { activeCommands, activityLabel, chatSubtitle } from './chatSummary.ts';

const DEFAULTS: CommandConfig[] = ['!discord', '!socials', '!lurk'].map((trigger) => ({ trigger, reply: 'x', cooldownSeconds: 30, enabled: true }));

describe('activeCommands', () => {
  it('counts the defaults while nothing is stored', () => expect(activeCommands(undefined, DEFAULTS)).toBe(3));
  it('a stored list replaces the defaults and only enabled commands count', () => {
    expect(activeCommands([{ trigger: '!a', enabled: true }, { trigger: '!b', enabled: false }, { trigger: '!c' }], DEFAULTS)).toBe(2);
  });
  it('an empty stored list means no commands', () => expect(activeCommands([], DEFAULTS)).toBe(0));
  it('ignores entries without a trigger', () => expect(activeCommands([null, {}, { trigger: '!a' }], DEFAULTS)).toBe(1));
  it('is unknown while the defaults have not loaded and nothing is stored', () => expect(activeCommands(undefined, undefined)).toBeNull());
});

describe('activityLabel', () => {
  it('plural', () => expect(activityLabel(3, 2)).toBe('3 Befehle aktiv · 2 Info-Karten aktiv'));
  it('singular', () => expect(activityLabel(1, 1)).toBe('1 Befehl aktiv · 1 Info-Karte aktiv'));
  it('zero', () => expect(activityLabel(0, 0)).toBe('0 Befehle aktiv · 0 Info-Karten aktiv'));
  it('leaves out the commands while unknown', () => expect(activityLabel(null, 2)).toBe('2 Info-Karten aktiv'));
});

describe('chatSubtitle', () => {
  it('anonymous reading without a Twitch login', () => {
    expect(chatSubtitle({ mode: 'anonymous', channel: 'examplechannel', login: null })).toBe('Anonym, nur lesen · #examplechannel');
  });
  it('names the Twitch login instead of "anonym" while logged in', () => {
    expect(chatSubtitle({ mode: 'anonymous', channel: 'examplechannel', login: 'Examplechannel' })).toBe('Angemeldet als @examplechannel · #examplechannel');
  });
  it('token mode keeps its label', () => expect(chatSubtitle({ mode: 'token', channel: 'x', login: null })).toBe('Mit Login · #x'));
  it('no channel, no suffix', () => expect(chatSubtitle({ mode: 'anonymous', channel: '', login: null })).toBe('Anonym, nur lesen'));
});
