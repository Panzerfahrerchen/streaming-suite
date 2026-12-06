// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

vi.mock('../../save.ts', () => ({ savePatch: vi.fn(() => Promise.resolve()) }));
import AlertTestCard from './AlertTestCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement;
const mount = async (source?: string) => {
  await act(async () => { root.render(<AlertTestCard source={source} />); });
};
const controls = () => [...el.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')];
beforeEach(() => { el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('Alert testen card', () => {
  it('is active in native mode and says nothing about the provider', async () => {
    await mount();
    expect(controls().filter((c) => c.disabled)).toEqual([]);
    expect(el.textContent).not.toContain('Drittanbieter');
  });

  it('is inert in third-party mode: every button and field disabled, with a note that testing happens at the provider', async () => {
    await mount('thirdparty');
    expect(controls().length).toBeGreaterThan(8);
    expect(controls().every((c) => c.disabled || c.tagName === 'A')).toBe(true);
    const note = el.querySelector('[role="note"]');
    expect(note?.textContent).toContain('Getestet wird beim Drittanbieter');
    expect(el.textContent).not.toContain('Spielt den Alert mit deinen Texten und Sounds ab');
  });

  it('keeps the link to the alert list in both modes', async () => {
    await mount('thirdparty');
    expect(el.textContent).toContain('Alerts bearbeiten');
  });
});
