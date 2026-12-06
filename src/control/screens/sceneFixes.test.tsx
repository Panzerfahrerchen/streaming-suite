// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { Screen } from './Scene.tsx';
import { setScenes } from '../../state/useLive.ts';
import { setTree } from '../../state/store.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SCENES = {
  starting: { name: 'Starting', url: 'http://localhost:4000/scenes/starting/', layout: 'starting', usables: [{ usable: 'text' }, { usable: 'timer' }] },
  ending: { name: 'Ending', url: 'http://localhost:4000/scenes/ending/', layout: 'ending', usables: [{ usable: 'text' }] }
};
let root; let el; let patches;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  setScenes(SCENES); setTree({});
  patches = [];
  globalThis.fetch = vi.fn((url, opts) => {
    if (opts && opts.method === 'PATCH') patches.push(JSON.parse(opts.body));
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); vi.useRealTimers(); });

const type = (node, value) => {
  const proto = node.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const field = (label) => [...el.querySelectorAll('label.lbl')].find((l) => l.textContent.startsWith(label)).querySelector('input,textarea');
const flushTimers = () => act(async () => { vi.advanceTimersByTime(500); });

describe('scene editor', () => {
  it('a pending edit goes to the scene it was typed in, even after switching scenes', async () => {
    await act(async () => { root.render(<Screen id="starting" />); });
    await act(async () => { type(field('Kicker'), 'NEU fuer starting'); });
    await act(async () => { root.render(<Screen id="ending" />); });
    await flushTimers();
    expect(patches.filter((p) => p.scene === 'ending')).toEqual([]);
    expect(patches.some((p) => p.scene === 'starting' && p.value.kicker === 'NEU fuer starting')).toBe(true);
  });
  it('the reset confirmation does not carry over to another scene', async () => {
    await act(async () => { root.render(<Screen id="starting" />); });
    const reset = () => [...el.querySelectorAll('button')].find((b) => b.textContent.includes('zurücksetzen'));
    await act(async () => { reset().click(); });
    expect(reset().textContent).toContain('Wirklich');
    await act(async () => { root.render(<Screen id="ending" />); });
    expect(reset().textContent).not.toContain('Wirklich');
  });
  it('a field saves only itself, so two quick edits cannot revert each other', async () => {
    await act(async () => { root.render(<Screen id="starting" />); });
    await act(async () => { type(field('Kicker'), 'k1'); });
    await act(async () => { type(field('Überschrift'), 'h1'); });
    await flushTimers();
    const texts = patches.filter((p) => p.scene === 'starting' && p.keyPath === 'text');
    expect(texts.map((p) => Object.keys(p.value))).toEqual([['kicker'], ['headline']]);
    expect(texts.every((p) => p.merge === true)).toBe(true);
  });
});
