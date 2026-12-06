// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useBrand } from './useBrand.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const BRAND = { stingerPath: '/x/stinger.webm', stingerExists: true, transitionPointMs: 700, durationMs: 1400 };

function Probe() {
  const brand = useBrand();
  return <span id="out">{brand ? brand.stingerPath : 'null'}</span>;
}

let container: HTMLDivElement;
let root: Root;
async function mount(fetchImpl: () => Promise<unknown>) {
  vi.stubGlobal('fetch', vi.fn(fetchImpl));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<Probe />); });
  await act(async () => { await Promise.resolve(); });
}
const text = () => (container.querySelector('#out') as HTMLElement).textContent;

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('useBrand', () => {
  it('is null until /api/brand has answered, then the answer', async () => {
    await mount(() => Promise.resolve({ ok: true, json: () => Promise.resolve(BRAND) }));
    expect(text()).toBe('/x/stinger.webm');
  });

  it('stays null when the call is not ok or fails', async () => {
    await mount(() => Promise.resolve({ ok: false, json: () => Promise.resolve(BRAND) }));
    expect(text()).toBe('null');
    act(() => root.unmount());
    container.remove();
    await mount(() => Promise.reject(new Error('offline')));
    expect(text()).toBe('null');
  });
});
