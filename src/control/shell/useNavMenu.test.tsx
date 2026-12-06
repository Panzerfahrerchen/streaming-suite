// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useNavMenu, type NavMenu } from './useNavMenu.ts';
import type { ScenesConfig } from '../../../shared/types';
import { viewLabel } from '../routes.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement | null = null;
let menu: NavMenu;
function Probe() { menu = useNavMenu(); return null; }
const mount = async () => {
  vi.useFakeTimers();
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<Probe />); });
};
afterEach(() => { if (root) act(() => root!.unmount()); el?.remove(); root = null; el = null; vi.useRealTimers(); });
const mouse = { pointerType: 'mouse' };

describe('useNavMenu', () => {
  it('starts closed', async () => {
    await mount();
    expect(menu.open).toBe(false);
  });
  it('opens on a mouse hover and closes 250 ms after the pointer leaves, not before', async () => {
    await mount();
    act(() => menu.hoverEnter(mouse));
    expect(menu.open).toBe(true);
    act(() => menu.hoverLeave(mouse));
    act(() => { vi.advanceTimersByTime(249); });
    expect(menu.open).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(menu.open).toBe(false);
  });
  it('entering again before the delay cancels the close', async () => {
    await mount();
    act(() => menu.hoverEnter(mouse));
    act(() => menu.hoverLeave(mouse));
    act(() => { vi.advanceTimersByTime(100); });
    act(() => menu.hoverEnter(mouse));
    act(() => { vi.advanceTimersByTime(500); });
    expect(menu.open).toBe(true);
  });
  it.each(['touch', 'pen'])('a %s pointer never opens it on hover', async (pointerType) => {
    await mount();
    act(() => menu.hoverEnter({ pointerType }));
    expect(menu.open).toBe(false);
  });
  it('a click on a hover-opened menu keeps it open and pins it: leaving does not close it', async () => {
    await mount();
    act(() => menu.hoverEnter(mouse));
    act(() => menu.toggle());
    expect(menu.open).toBe(true);
    act(() => menu.hoverLeave(mouse));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(menu.open).toBe(true);
  });
  it('a second click on a pinned menu closes it', async () => {
    await mount();
    act(() => menu.hoverEnter(mouse));
    act(() => menu.toggle());
    act(() => menu.toggle());
    expect(menu.open).toBe(false);
  });
  it('a click on a closed menu opens and pins it (touch)', async () => {
    await mount();
    act(() => menu.toggle());
    expect(menu.open).toBe(true);
    act(() => menu.hoverLeave(mouse));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(menu.open).toBe(true);
  });
  it('close() closes and unpins', async () => {
    await mount();
    act(() => menu.toggle());
    act(() => menu.close());
    expect(menu.open).toBe(false);
    act(() => menu.hoverEnter(mouse));
    act(() => menu.hoverLeave(mouse));
    act(() => { vi.advanceTimersByTime(250); });
    expect(menu.open).toBe(false);
  });
});

describe('useNavMenu on a wide screen', () => {
  it('ignores hover where the menu button is hidden (900 px and up)', async () => {
    window.matchMedia = ((q: string) => ({ matches: !q.includes('max-width') })) as unknown as typeof window.matchMedia;
    try {
      await mount();
      act(() => menu.hoverEnter({ pointerType: 'mouse' }));
      expect(menu.open).toBe(false);
    } finally { delete (window as { matchMedia?: unknown }).matchMedia; }
  });
});

describe('viewLabel', () => {
  const scenes = { game: { name: 'Game' }, chat: { name: 'Chat overlay' } } as unknown as ScenesConfig; // only the names matter here
  it.each([
    ['live', undefined, 'Live-Steuerung'], ['alerts', undefined, 'Alerts'], ['commands', undefined, 'Befehle & Info-Karten'],
    ['setup', undefined, 'Verbindungen'], ['look', undefined, 'Ausgabe & Look'], ['stinger', undefined, 'Stinger'],
    ['scene', 'game', 'Game'], ['scene', 'chat', 'Chat-Overlay'], ['scene', 'mystery', 'mystery']
  ] as const)('%s %s is "%s"', (view, id, label) => {
    expect(viewLabel(view, id, scenes)).toBe(label);
  });
});
