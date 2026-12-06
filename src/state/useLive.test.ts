import { describe, it, expect, vi, afterEach } from 'vitest';
import { patch, startTimer } from './useLive.ts';
import { getState, setTree } from './store.ts';

afterEach(() => vi.unstubAllGlobals());

describe('patch', () => {
  it('rejects and leaves the store alone when the response is not ok', async () => {
    setTree({});
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await expect(patch('a', 'text', { x: 1 }, true)).rejects.toThrow();
    expect(JSON.stringify(getState())).not.toContain('"x"');
  });
});

describe('startTimer', () => {
  it('posts the scene and duration, then mirrors the run the server stored into the store', async () => {
    setTree({});
    const run = { endsAt: 1_900_000_000_000, seconds: 90 };
    const fake = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, run }) }));
    vi.stubGlobal('fetch', fake);
    await startTimer('starting', 90);
    expect(fake).toHaveBeenCalledWith('/api/timer/start', expect.objectContaining({ method: 'POST', body: JSON.stringify({ scene: 'starting', seconds: 90 }) }));
    expect(getState().starting.timer.run).toEqual(run);
  });
  it('rejects and leaves the store alone when the server refuses', async () => {
    setTree({});
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await expect(startTimer('starting', 90)).rejects.toThrow();
    expect(getState().starting).toBeUndefined();
  });
});
