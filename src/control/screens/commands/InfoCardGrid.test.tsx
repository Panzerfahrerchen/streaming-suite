// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import InfoCardGrid from './InfoCardGrid.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const A = { command: '!a', title: 'A', sub: '', note: '' };
const B = { command: '!b', title: 'B', sub: '', note: '' };
const config = { cards: [A, B], showSeconds: 12, gapSeconds: 90 };
let root; let el; let save;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  save = vi.fn(() => Promise.resolve());
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); vi.useRealTimers(); });
const type = (node, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const titleInput = (n) => [...el.querySelectorAll('article')][n - 1].querySelectorAll('label.lbl')[2].querySelector('input');

describe('InfoCardGrid row identity', () => {
  it('deleting a card with a pending edit does not write the edit into the next card', async () => {
    await act(async () => { root.render(<InfoCardGrid config={config} onSave={save} />); });
    await act(async () => { type(titleInput(1), 'typo'); });
    await act(async () => { el.querySelector('[aria-label="Karte 1 entfernen"]').click(); });
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(save.mock.calls.at(-1)[0].cards).toEqual([B]);
  });
  it('an edit pending in a card below a deleted card still lands on that card', async () => {
    await act(async () => { root.render(<InfoCardGrid config={config} onSave={save} />); });
    await act(async () => { type(titleInput(2), 'neu'); });
    await act(async () => { el.querySelector('[aria-label="Karte 1 entfernen"]').click(); });
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(save.mock.calls.at(-1)[0].cards).toEqual([{ ...B, title: 'neu' }]);
  });
});

describe('InfoCardGrid header layout', () => {
  it('keeps the two timing fields in one plain flex row, not in .inline whose children each claim 140px and wrap into a stack', async () => {
    await act(async () => { root.render(<InfoCardGrid config={config} onSave={save} />); });
    const fields = [...el.querySelectorAll('section > div:first-child label.lbl')];
    expect(fields.map((l) => l.textContent)).toEqual(['Sichtbar fürs', 'Pause dazwischens']);
    expect(fields[0].parentElement).toBe(fields[1].parentElement);
    expect(fields[0].parentElement.classList.contains('inline')).toBe(false);
  });
});

describe('InfoCardGrid card columns', () => {
  it('lets a column be narrower than 340 px, so a card fits a 320 px screen', async () => {
    await act(async () => { root.render(<InfoCardGrid config={config} onSave={save} />); });
    const grid = el.querySelector('article')!.parentElement as HTMLElement;
    expect(grid.style.gridTemplateColumns).toContain('min(340px, 100%)');
  });
});
