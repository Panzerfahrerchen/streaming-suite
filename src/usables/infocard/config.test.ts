import { describe, it, expect } from 'vitest';
import { resolveInfocard, infocardDefaults } from './InfoCard.tsx';
import { registry } from '../registry.ts';

describe('resolveInfocard (global deck config)', () => {
  it('returns the defaults when nothing is stored', () => {
    expect(resolveInfocard(undefined)).toEqual(infocardDefaults);
  });
  it('lets stored timings override but keeps the default cards', () => {
    const r = resolveInfocard({ showSeconds: 5 });
    expect(r.showSeconds).toBe(5);
    expect(r.cards).toEqual(infocardDefaults.cards);
  });
  it('falls back to the default deck when stored cards is not an array', () => {
    expect(resolveInfocard({ cards: 'nope' }).cards).toEqual(infocardDefaults.cards);
  });
  it('is not a per-scene usable any more', () => {
    expect(registry.infocard).toBeUndefined();
  });
});
