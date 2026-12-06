// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import Shell from './Shell.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as unknown as { EventSource: unknown }).EventSource = class { close() {} };
window.scrollTo = () => {};

let root: Root | null = null;
let el: HTMLElement | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); el?.remove(); root = null; el = null; vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

async function mount() {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })));
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root!.render(<Shell view="live"><p>Inhalt</p><input id="field" aria-label="Feld" /></Shell>); });
}
const cp = () => el!.querySelector('.cp') as HTMLElement;
const button = () => el!.querySelector('.menu-btn') as HTMLButtonElement;
const aside = () => el!.querySelector('.frame > aside') as HTMLElement;
const click = (node: Element) => act(() => { node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const press = (key: string) => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });

describe('Shell compact menu', () => {
  it('starts closed and the container says so', async () => {
    await mount();
    expect(cp().dataset.menu).toBe('closed');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(button().getAttribute('aria-controls')).toBe(aside().id);
  });
  it('opens on a click on the button and shows the current page in it', async () => {
    await mount();
    click(button());
    expect(cp().dataset.menu).toBe('open');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(button().textContent).toContain('Live-Steuerung');
  });
  it('Esc closes it and puts focus back on the button', async () => {
    await mount();
    click(button());
    press('Escape');
    expect(cp().dataset.menu).toBe('closed');
    expect(document.activeElement).toBe(button());
  });
  it('a pointerdown outside the menu and the button closes it; one inside does not', async () => {
    await mount();
    click(button());
    act(() => { aside().dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(cp().dataset.menu).toBe('open');
    act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(cp().dataset.menu).toBe('closed');
  });
  it('choosing an entry closes it', async () => {
    await mount();
    click(button());
    click(aside().querySelector('a[href="/control/alerts/"]')!);
    expect(cp().dataset.menu).toBe('closed');
  });
  it('opening it with the button moves focus to the current entry, so Tab starts in the menu', async () => {
    await mount();
    click(button());
    expect(document.activeElement).toBe(aside().querySelector('a[aria-current="page"]'));
  });
  it('focus moving on from the menu into the page closes it, so it never covers the focused field', async () => {
    await mount();
    click(button());
    act(() => { el!.querySelector('#field')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    expect(cp().dataset.menu).toBe('closed');
  });
  it('focus moving between the button and the entries keeps it open', async () => {
    await mount();
    click(button());
    act(() => { aside().querySelector('a')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    act(() => { button().dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    expect(cp().dataset.menu).toBe('open');
  });
  it('choosing an entry moves focus to the page, not to nowhere', async () => {
    await mount();
    click(button());
    click(aside().querySelector('a[href="/control/alerts/"]')!);
    expect(document.activeElement).toBe(el!.querySelector('main'));
  });
  it('Esc does not pull focus out of a field when the menu was only hover-opened', async () => {
    await mount();
    const field = el!.querySelector('#field') as HTMLInputElement;
    field.focus();
    // jsdom has no PointerEvent: a plain event that carries the pointer type
    act(() => { button().dispatchEvent(Object.assign(new Event('pointerover', { bubbles: true }), { pointerType: 'mouse' })); });
    expect(cp().dataset.menu).toBe('open');
    press('Escape');
    expect(cp().dataset.menu).toBe('closed');
    expect(document.activeElement).toBe(field);
  });
});
