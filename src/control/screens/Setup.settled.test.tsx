// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useSettled } from '../useSettled.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root; let el;
function Probe({ loaded, ms }) { return <span>{useSettled(loaded, ms) ? 'ready' : 'waiting'}</span>; }
const mount = async (loaded) => {
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<Probe loaded={loaded} ms={1500} />); });
};
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = el = null; vi.useRealTimers(); });

describe('useSettled', () => {
  it('waits while the status has not loaded', async () => {
    vi.useFakeTimers();
    await mount(false);
    expect(el.textContent).toBe('waiting');
    await act(async () => { vi.advanceTimersByTime(1400); });
    expect(el.textContent).toBe('waiting');
  });
  it('is ready as soon as the status has loaded', async () => {
    vi.useFakeTimers();
    await mount(true);
    expect(el.textContent).toBe('ready');
  });
  it('gives up waiting after the timeout so a silent server cannot leave the page empty', async () => {
    vi.useFakeTimers();
    await mount(false);
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect(el.textContent).toBe('ready');
  });
});
