import { describe, it, expect } from 'vitest';
import { normalizeChannel } from './channel.ts';

describe('normalizeChannel', () => {
  it('strips url prefixes, hash and whitespace and lower-cases', () => {
    expect(normalizeChannel('https://www.twitch.tv/SomeName')).toBe('somename');
    expect(normalizeChannel('twitch.tv/Foo')).toBe('foo');
    expect(normalizeChannel('#Foo ')).toBe('foo');
    expect(normalizeChannel('  ')).toBe('');
    expect(normalizeChannel(undefined)).toBe('');
  });
});
