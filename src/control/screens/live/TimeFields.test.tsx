// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useState } from 'react';
import TimeFields from './TimeFields.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let commits;
const input = (label) => container.querySelector('input[aria-label="' + label + '"]');

function Harness({ initial = { h: '', m: '', s: '' } }) {
  const [value, setValue] = useState(initial);
  return <TimeFields value={value} onChange={setValue} onCommit={() => { commits += 1; }} />;
}
const typeInto = (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});

beforeEach(() => {
  commits = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(<Harness />); });
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });

describe('TimeFields', () => {
  it('has hours, minutes and seconds with their units', () => {
    expect(['Stunden', 'Minuten', 'Sekunden'].map((l) => input(l).placeholder)).toEqual(['0', '00', '00']);
    expect(container.textContent).toMatch(/h.*min.*s/);
  });
  it('keeps digits only, at most two per field', async () => {
    await typeInto(input('Minuten'), 'a1b2c3');
    expect(input('Minuten').value).toBe('12');
    await typeInto(input('Sekunden'), '-5');
    expect(input('Sekunden').value).toBe('5');
  });
  it('jumps on to the next field after two digits, not after one', async () => {
    input('Stunden').focus();
    await typeInto(input('Stunden'), '1');
    expect(document.activeElement).toBe(input('Stunden'));
    await typeInto(input('Minuten'), '30');
    expect(document.activeElement).toBe(input('Sekunden'));
    await typeInto(input('Sekunden'), '45'); // the last field has nowhere to jump to
    expect(document.activeElement).toBe(input('Sekunden'));
  });
  it('selects the content of a field when it gets the focus, so typing replaces it', () => {
    act(() => { root.render(<Harness initial={{ h: '', m: '07', s: '30' }} />); });
    const spy = vi.spyOn(HTMLInputElement.prototype, 'select');
    act(() => { input('Minuten').focus(); });
    expect(spy).toHaveBeenCalled();
  });
  it('a click into a field does not undo the selection, so typing replaces what was there', () => {
    const up = new MouseEvent('mouseup', { bubbles: true, cancelable: true });
    act(() => { input('Minuten').dispatchEvent(up); });
    expect(up.defaultPrevented).toBe(true);
  });
  it('commits on Enter in any field', async () => {
    await act(async () => { input('Minuten').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(commits).toBe(1);
  });
  it('commits when the focus leaves the group, but not when it only moves between the fields', async () => {
    await act(async () => { input('Minuten').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: input('Sekunden') })); });
    expect(commits).toBe(0);
    await act(async () => { input('Minuten').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })); });
    expect(commits).toBe(1);
  });
});
