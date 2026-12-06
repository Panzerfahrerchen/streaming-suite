// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import type { AlertEmbedInfo } from '../../../../shared/types';

vi.mock('../../save.ts', () => ({ savePatch: vi.fn((..._a: unknown[]) => Promise.resolve()) }));
import { savePatch } from '../../save.ts';
import AlertSceneCard from '../scene/AlertSceneCard.tsx';
import { setTree } from '../../../state/store.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const URL_ = 'https://streamlabs.com/alert-box/v3/X';
const mk = (over: Partial<AlertEmbedInfo> = {}): AlertEmbedInfo => ({
  donation: { set: false, host: null }, full: { set: false, host: null }, secrets: { state: 'ready', backend: 'fake' }, ...over,
});

let root: Root; let el: HTMLDivElement;
let current: AlertEmbedInfo; let postOk: boolean; let postStatus: number | null; let getOk: boolean; let posts: string[];

async function mount(): Promise<void> {
  posts = [];
  globalThis.fetch = vi.fn((url: string, opts?: RequestInit) => {
    if (opts?.method === 'POST') {
      posts.push(url);
      const status = postStatus ?? (postOk ? 200 : 500);
      return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve({ ok: status < 400 }) });
    }
    if (!getOk) return Promise.reject(new Error('offline'));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(current) });
  }) as unknown as typeof fetch;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  setTree({ __global__: { alertSource: 'native', alertPlacement: 'top-left', alertEmbedSize: 100 } });
  await act(async () => { root.render(<AlertSceneCard />); });
}
beforeEach(() => { current = mk(); postOk = true; postStatus = null; getOk = true; vi.mocked(savePatch).mockReset(); vi.mocked(savePatch).mockResolvedValue(undefined); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

const input = (label: string): HTMLInputElement => el.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const btn = (name: string): HTMLButtonElement =>
  [...el.querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const type = (node: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const alerts = (): string => [...el.querySelectorAll('[role="alert"]')].map((a) => a.textContent).join('|');

describe('SourceCard error feedback', () => {
  it('a failed Entfernen does not claim the URL was not saved', async () => {
    current = mk({ donation: { set: true, host: 'streamlabs.com' } });
    postOk = false;
    await mount();
    await act(async () => { btn('Entfernen').click(); });
    expect(alerts()).toContain('Das hat nicht geklappt');
    expect(alerts()).not.toContain('nicht gespeichert');
  });

  it('disables the Speichern button while the keystore is unavailable, even with text typed', async () => {
    current = mk({ secrets: { state: 'unavailable', backend: 'unavailable' } });
    await mount();
    await act(async () => { type(input('Nur Spenden (optional)'), URL_); });
    expect(btn('Nur Spenden (optional): Speichern').disabled).toBe(true);
  });

  it('shows "Speichern fehlgeschlagen" in the card whose save rejected and clears it after that card\'s next success', async () => {
    await mount();
    vi.mocked(savePatch).mockRejectedValueOnce(new Error('x'));
    await act(async () => { btn('Drittanbieter').click(); });
    const cards = () => [...el.querySelectorAll('section.card')].map((c) => c.textContent ?? '');
    expect(cards()[0]).toContain('Speichern fehlgeschlagen');
    expect(cards()[1]).not.toContain('Speichern fehlgeschlagen');
    await act(async () => { btn('Drittanbieter').click(); });
    expect(el.textContent).not.toContain('Speichern fehlgeschlagen');
    vi.mocked(savePatch).mockRejectedValueOnce(new Error('x'));
    await act(async () => { btn('Unten Mitte').click(); });
    expect(cards()[0]).not.toContain('Speichern fehlgeschlagen');
    expect(cards()[1]).toContain('Speichern fehlgeschlagen');
    await act(async () => { btn('Oben Mitte').click(); });
    expect(el.textContent).not.toContain('Speichern fehlgeschlagen');
  });

  it('a 400 on save says which links are accepted instead of the generic note', async () => {
    postStatus = 400;
    await mount();
    await act(async () => { type(input('Nur Spenden (optional)'), 'https://example.com/alert-box'); });
    await act(async () => { btn('Nur Spenden (optional): Speichern').click(); });
    expect(alerts()).toContain('Nur https-Links von streamlabs.com oder streamelements.com werden akzeptiert.');
    expect(alerts()).not.toContain('Das hat nicht geklappt');
    expect(input('Nur Spenden (optional)').value).toBe('https://example.com/alert-box');
  });

  it('a 400 on Entfernen keeps the generic note', async () => {
    current = mk({ donation: { set: true, host: 'streamlabs.com' } });
    postStatus = 400;
    await mount();
    await act(async () => { btn('Entfernen').click(); });
    expect(alerts()).toContain('Das hat nicht geklappt');
    expect(alerts()).not.toContain('Nur https-Links');
  });

  it('a save whose follow-up refresh fails reports error but the POST went out', async () => {
    await mount();
    getOk = false;
    await act(async () => { type(input('Nur Spenden (optional)'), URL_); });
    await act(async () => { btn('Nur Spenden (optional): Speichern').click(); });
    expect(posts).toEqual(['/api/alerts/embed']);
    expect(alerts()).toContain('Das hat nicht geklappt');
  });
});

describe('placement radiogroup keyboard', () => {
  it('ArrowRight moves focus and selection to the next position', async () => {
    await mount();
    const first = btn('Oben links');
    first.focus();
    await act(async () => { first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(btn('Oben Mitte'));
    expect(savePatch).toHaveBeenCalledWith('__global__', 'alertPlacement', 'top-center', false);
  });
});
