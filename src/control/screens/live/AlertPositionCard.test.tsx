// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

vi.mock('../../save.ts', () => ({ savePatch: vi.fn(() => Promise.resolve()) }));
const showToast = vi.fn();
vi.mock('../../shell/toast.ts', () => ({ showToast: (m: string) => showToast(m) }));
import { savePatch } from '../../save.ts';
import AlertPositionCard from './AlertPositionCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement;
const mount = (placement?: unknown) => act(async () => { root.render(<AlertPositionCard placement={placement} />); });
const tiles = () => [...el.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Alert-Position"] button')];
beforeEach(() => {
  vi.mocked(savePatch).mockClear(); showToast.mockClear();
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('AlertPositionCard', () => {
  it('lists the six spots in order and marks the current one pressed', async () => {
    await mount('bottom-center');
    expect(tiles().map((t) => t.textContent)).toEqual(['Oben links', 'Oben Mitte', 'Oben rechts', 'Unten links', 'Unten Mitte', 'Unten rechts']);
    expect(tiles().filter((t) => t.getAttribute('aria-pressed') === 'true').map((t) => t.textContent)).toEqual(['Unten Mitte']);
  });
  it('an absent placement means top-left', async () => {
    await mount(undefined);
    expect(tiles()[0]!.getAttribute('aria-pressed')).toBe('true');
  });
  it('clicking saves the placement and toasts', async () => {
    await mount();
    await act(async () => { tiles()[2]!.click(); });
    expect(savePatch).toHaveBeenCalledWith('__global__', 'alertPlacement', 'top-right', false);
    expect(showToast).toHaveBeenCalledWith('Alert-Position: Oben rechts');
  });
  it('a failed save toasts the failure', async () => {
    vi.mocked(savePatch).mockRejectedValueOnce(new Error('x'));
    await mount();
    await act(async () => { tiles()[4]!.click(); });
    expect(showToast).toHaveBeenCalledWith('Alert-Position: Speichern fehlgeschlagen');
  });
});
