import { describe, it, expect, afterEach } from 'vitest';
import { serverNow, syncClock, setClockOffset } from './clock.ts';

afterEach(() => setClockOffset(0));

describe('server clock', () => {
  it('follows this device until it has been synced', () => {
    expect(Math.abs(serverNow() - Date.now())).toBeLessThan(5);
  });
  it('measures the offset against the server, corrected for half the round trip', async () => {
    const t = Date.now();
    await syncClock(async () => ({ ok: true, json: async () => ({ now: t + 10_000 }) }));
    expect(serverNow() - Date.now()).toBeGreaterThan(9_900);
    expect(serverNow() - Date.now()).toBeLessThan(10_100);
  });
  it.each([
    ['a failed request', async () => ({ ok: false })],
    ['a network error', async () => { throw new Error('offline'); }],
    ['a nonsense answer', async () => ({ ok: true, json: async () => ({ now: 'later' }) })]
  ])('keeps the previous offset after %s', async (_, fake) => {
    setClockOffset(2_000);
    await syncClock(fake);
    expect(serverNow() - Date.now()).toBeGreaterThan(1_900);
    expect(serverNow() - Date.now()).toBeLessThan(2_100);
  });
});
