// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useSetup } from './useSetup.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let hook;
function Probe() { hook = useSetup(); return null; }
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
async function mount(fetchImpl) {
  vi.stubGlobal('fetch', fetchImpl);
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<Probe />); });
}

describe('useSetup', () => {
  it('loads the record', async () => {
    await mount(vi.fn(async () => ({ ok: true, json: async () => ({ completed: true }) })));
    expect(hook.setup).toEqual({ completed: true });
    expect(hook.failed).toBe(false);
  });
  it('sets failed when the load rejects', async () => {
    await mount(vi.fn(() => Promise.reject(new Error('down'))));
    expect(hook.setup).toBeNull();
    expect(hook.failed).toBe(true);
  });
  it('post resolves null on a network error and on a non-ok response', async () => {
    await mount(vi.fn(async () => ({ ok: true, json: async () => ({ completed: false }) })));
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('down'))));
    let r; await act(async () => { r = await hook.post({ started: true }); });
    expect(r).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 400 })));
    await act(async () => { r = await hook.post({ started: true }); });
    expect(r).toBeNull();
  });
});
