// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import type { AlertEmbedInfo } from '../../../../shared/types';

vi.mock('../../save.ts', () => ({ savePatch: vi.fn(() => Promise.resolve()) }));
import AlertSceneCard from './AlertSceneCard.tsx';
import { setTree } from '../../../state/store.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const info = (urlSet: boolean): AlertEmbedInfo => ({
  donation: { set: urlSet, host: urlSet ? 'streamlabs.com' : null }, full: { set: false, host: null }, secrets: { state: 'ready', backend: 'fake' },
});

let root: Root; let el: HTMLDivElement;
async function mount(urlSet: boolean) {
  setTree({ __global__: { alertSource: 'native', alertPlacement: 'top-left', alertEmbedSize: 100 } });
  globalThis.fetch = vi.fn((url: string) => Promise.resolve({
    ok: true, json: () => Promise.resolve(url === '/api/alerts/embed' ? info(urlSet) : []),
  })) as unknown as typeof fetch;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<AlertSceneCard><p id="obs-note">OBS-Einstellung</p></AlertSceneCard>); });
}
afterEach(() => { act(() => root.unmount()); el.remove(); });
beforeEach(() => { document.body.innerHTML = ''; });

const column = (inner: string) => [...el.children].find((c) => c.textContent?.includes(inner));

describe('AlertSceneCard columns', () => {
  it('puts source and position on the left and the theme snippets above the OBS note on the right', async () => {
    await mount(true);
    const left = column('Position der Alerts')!;
    const right = column('Theme für deinen Alert-Anbieter')!;
    expect(left).toBeDefined();
    expect(right).toBeDefined();
    expect(left).not.toBe(right);
    expect(left.textContent).toContain('Alert-Quelle');
    expect(left.textContent).not.toContain('Theme für deinen Alert-Anbieter');
    const text = right.textContent ?? '';
    expect(text.indexOf('Theme für deinen Alert-Anbieter')).toBeLessThan(text.indexOf('OBS-Einstellung'));
  });

  it('shows only the OBS note on the right while no URL is stored', async () => {
    await mount(false);
    expect(el.textContent).not.toContain('Theme für deinen Alert-Anbieter');
    expect(el.querySelector('#obs-note')).not.toBeNull();
  });
});
