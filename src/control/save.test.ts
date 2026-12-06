import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { savePatch, getSaveState, resetSaveState } from './save.ts';
import { getState, setTree } from '../state/store.ts';

const ok = (v) => ({ ok: v });

beforeEach(() => { setTree({}); resetSaveState(); });
afterEach(() => vi.unstubAllGlobals());

describe('savePatch', () => {
  it('ends saved with a timestamp after an ok response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(true)));
    await savePatch('starting', 'text', { headline: 'x' }, true);
    expect(getSaveState().state).toBe('saved');
    expect(typeof getSaveState().at).toBe('number');
  });

  it('ends in error and rejects when the server answers not ok', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(false)));
    await expect(savePatch('starting', 'text', { headline: 'x' }, true)).rejects.toThrow();
    expect(getSaveState().state).toBe('error');
  });

  it('ends in error when the request itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await expect(savePatch('starting', 'text', {}, true)).rejects.toThrow();
    expect(getSaveState().state).toBe('error');
  });

  it('does not change the local store when the server rejects', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(false)));
    await savePatch('starting', 'text', { headline: 'x' }, true).catch(() => {});
    expect(JSON.stringify(getState())).not.toContain('headline');
  });
});
