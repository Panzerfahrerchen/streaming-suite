// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import FieldInput from './FieldInput.tsx';
import type { FormField } from './sceneForms.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const FIELD: FormField = { usable: 'timer', key: 'seconds', kind: 'duration', label: 'Standarddauer' };

let container: HTMLDivElement;
let root: Root;
let commits: unknown[];
const render = (value: number | undefined) => act(() => {
  root.render(<FieldInput field={FIELD} value={value} onCommit={(v) => commits.push(v)} />);
});
const input = (label: string) => container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
const type = (label: string, text: string) => act(() => {
  const el = input(label);
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, text);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const values = () => ['Stunden', 'Minuten', 'Sekunden'].map((l) => input(l).value);

beforeEach(() => {
  vi.useFakeTimers();
  commits = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('the scene editor duration field (hours, minutes, seconds)', () => {
  it('shows the stored duration in three fields, in the same format as the countdown card', () => {
    render(450);
    expect(values()).toEqual(['', '07', '30']);
    render(3900);
    expect(values()).toEqual(['1', '05', '00']);
    expect(container.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('Standarddauer');
  });

  it('saves a valid time once typing pauses, as seconds', () => {
    render(300);
    type('Minuten', '07');
    type('Sekunden', '30');
    expect(commits).toEqual([]);
    act(() => { vi.advanceTimersByTime(399); });
    expect(commits).toEqual([]);
    act(() => { vi.advanceTimersByTime(1); });
    expect(commits).toEqual([450]);
  });

  it('only flags an invalid time and saves nothing until it is valid', () => {
    render(300);
    type('Minuten', '');
    type('Sekunden', '');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(commits).toEqual([]);
    expect(container.textContent).toContain('Zeit zwischen 1 Sekunde und 24 Stunden');
    expect(input('Minuten').getAttribute('aria-invalid')).toBe('true');
    type('Sekunden', '45');
    act(() => { vi.advanceTimersByTime(400); });
    expect(commits).toEqual([45]);
    expect(container.textContent).not.toContain('Zeit zwischen');
  });

  it('keeps what is typed while the fields have the focus, and follows the stored value afterwards', () => {
    render(300);
    type('Minuten', '9');
    act(() => { vi.advanceTimersByTime(400); });
    expect(commits).toEqual([540]); // 9 min 00 s
    render(540); // the save came back
    expect(values()).toEqual(['', '9', '00']); // still as typed, not reformatted under the cursor
    act(() => { input('Minuten').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    render(540);
    expect(values()).toEqual(['', '09', '00']);
    render(600); // an outside change
    expect(values()).toEqual(['', '10', '00']);
  });

  it('saves a pending time right away when the fields are left', () => {
    render(300);
    type('Minuten', '2');
    act(() => { input('Minuten').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(commits).toEqual([120]); // 2 min, 00 s (the seconds field was 00)
  });

  it('drops an earlier pending save when the fields turn invalid before it fires', () => {
    render(30);
    type('Sekunden', '3'); // 3 s: valid, pending
    type('Sekunden', ''); // blank: invalid
    act(() => { vi.advanceTimersByTime(1000); });
    expect(commits).toEqual([]);
  });

  it('does not save a time equal to the stored one', () => {
    render(300);
    type('Minuten', '5');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(commits).toEqual([]);
  });

  it('shows the stored duration again when an invalid time is left, and follows outside changes', () => {
    render(300);
    type('Minuten', '');
    type('Sekunden', '');
    act(() => { input('Sekunden').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    render(300);
    expect(values()).toEqual(['', '05', '00']);
    expect(commits).toEqual([]);
    render(0); // e.g. the scene was reset to its defaults
    expect(values()).toEqual(['', '', '00']);
    render(90);
    expect(values()).toEqual(['', '01', '30']);
  });

  it('saves a pending time when it is unmounted', () => {
    render(300);
    type('Minuten', '8');
    act(() => root.unmount());
    expect(commits).toEqual([480]);
    root = createRoot(container); // afterEach unmounts this one
  });
});
