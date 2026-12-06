// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import CategoryCard from './CategoryCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../twitch/useTwitch.ts', () => ({ useTwitch: () => ({ status: { state: 'disconnected', scopes: [] } }) }));
const savePatch = vi.fn(async () => undefined);
vi.mock('../../save.ts', () => ({ savePatch: (...args: unknown[]) => (savePatch as (...a: unknown[]) => Promise<unknown>)(...args) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  savePatch.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('CategoryCard', () => {
  it('shows the stored kicker', () => {
    act(() => root.render(<CategoryCard kicker="Elden Ring" />));
    expect(container.querySelector('input')?.value).toBe('Elden Ring');
    expect(container.textContent).toContain('Kategorie');
  });

  it('puts the current category in the card header', () => {
    act(() => root.render(<CategoryCard kicker="Elden Ring" />));
    expect(container.querySelector('h2')?.textContent).toBe('Kategorie: Elden Ring');
    expect(container.textContent).not.toContain('Aktuell:');
  });

  it('is a normal grid card, not a full-width one, so Live-Steuerung stays two by two', () => {
    act(() => root.render(<CategoryCard kicker="Elden Ring" />));
    expect(container.querySelector('.card')?.classList.contains('full')).toBe(false);
  });

  it('typing without a Twitch login writes text.kicker of the game scene', async () => {
    act(() => root.render(<CategoryCard kicker="Elden Ring" />));
    const input = container.querySelector('input') as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Hades');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(savePatch).toHaveBeenCalledWith('game', 'text', { kicker: 'Hades' }, true);
  });
});
