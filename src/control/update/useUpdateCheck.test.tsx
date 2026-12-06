// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useUpdateCheck } from './useUpdateCheck.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let hook;
function Probe({ minRunningMs = 0 }) { hook = useUpdateCheck({ minRunningMs }); return null; }
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); vi.useRealTimers(); });
async function mount(fetchImpl, props = {}) {
  vi.stubGlobal('fetch', fetchImpl);
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<Probe {...props} />); });
}
const ok = (body) => ({ ok: true, json: async () => body });
function deferred() { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; }

describe('useUpdateCheck', () => {
  it('goes from running to done with the result', async () => {
    const d = deferred();
    await mount(vi.fn(() => d.promise));
    expect(hook.phase).toBe('running');
    await act(async () => { d.resolve(ok({ obs: { status: 'ok' } })); });
    expect(hook.phase).toBe('done');
    expect(hook.result).toEqual({ obs: { status: 'ok' } });
    expect(hook.failed).toBe(false);
  });
  it('ends failed on a rejected fetch and on a non-ok answer', async () => {
    await mount(vi.fn(() => Promise.reject(new Error('down'))));
    expect(hook).toMatchObject({ phase: 'done', failed: true, result: null });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
    await act(async () => { hook.rerun(); });
    expect(hook).toMatchObject({ phase: 'done', failed: true, result: null });
  });
  it('ends failed after 20 s without an answer', async () => {
    vi.useFakeTimers();
    await mount(vi.fn(() => new Promise(() => {})));
    expect(hook.phase).toBe('running');
    await act(async () => { vi.advanceTimersByTime(20000); });
    expect(hook).toMatchObject({ phase: 'done', failed: true, result: null });
  });
  it('rerun goes back to running and ignores a late older response', async () => {
    const a = deferred(); const b = deferred();
    const f = vi.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    await mount(f);
    await act(async () => { hook.rerun(); });
    expect(hook.phase).toBe('running');
    await act(async () => { a.resolve(ok({ old: true })); });
    expect(hook.phase).toBe('running');
    expect(hook.result).toBeNull();
    await act(async () => { b.resolve(ok({ fresh: true })); });
    expect(hook.phase).toBe('done');
    expect(hook.result).toEqual({ fresh: true });
  });
  it('keeps showing running for the minimum time when the answer comes fast', async () => {
    vi.useFakeTimers();
    await mount(vi.fn(async () => ok({ fresh: true })), { minRunningMs: 600 });
    await act(async () => { await Promise.resolve(); });
    expect(hook.phase).toBe('running');
    await act(async () => { vi.advanceTimersByTime(599); });
    expect(hook.phase).toBe('running');
    await act(async () => { vi.advanceTimersByTime(2); });
    expect(hook).toMatchObject({ phase: 'done', result: { fresh: true } });
  });
});
