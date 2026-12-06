import { describe, it, expect } from 'vitest';
import { resolveChat, chatDefaults } from './settings.ts';

import { DEFAULTS } from '../../server/chat/filters.js';

describe('chat settings', () => {
  it('match the server defaults exactly (one source of truth in tests)', () => {
    expect(chatDefaults).toEqual(DEFAULTS);
  });
  it('merge stored values over the defaults', () => {
    expect(resolveChat({ maxMessages: 5 })).toMatchObject({ maxMessages: 5, channel: '', hideCommands: true });
  });
  it('fall back for missing or malformed values', () => {
    expect(resolveChat(undefined)).toEqual(chatDefaults);
    expect(resolveChat({ maxMessages: 'lots', lifetimeSeconds: -3 })).toMatchObject({ maxMessages: 20, lifetimeSeconds: 0 });
    expect(resolveChat({ maxMessages: 0 }).maxMessages).toBe(20);
  });
  it('clamp max messages to a sane range', () => {
    expect(resolveChat({ maxMessages: 500 }).maxMessages).toBe(30);
  });
  it('keep enough lines by default to fill the 676px chat column with single-line messages', () => {
    const feedHeight = 575;               // the feed inside the chat box at 1920x1080
    const singleLine = 26 * 1.45 + 14;    // font-size * line-height + margin
    expect(chatDefaults.maxMessages).toBeGreaterThanOrEqual(Math.ceil(feedHeight / singleLine));
  });
});
