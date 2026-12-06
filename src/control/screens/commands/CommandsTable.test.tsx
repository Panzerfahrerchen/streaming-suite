// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import CommandsTable from './CommandsTable.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const list = [
  { trigger: '!discord', reply: 'D', cooldownSeconds: 30, enabled: true },
  { trigger: '!lurk', reply: 'Hi {user}', cooldownSeconds: 10, enabled: true }
];
let root; let el; let save;
const table = (l = list) => <CommandsTable list={l} onSave={save} />;
const mount = async (node) => { el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(node); }); };
const tick = () => act(async () => { vi.advanceTimersByTime(400); });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); save = vi.fn(() => Promise.resolve()); });
afterEach(() => { act(() => root.unmount()); el.remove(); vi.useRealTimers(); });

const type = (node, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const by = (name) => el.querySelector(`[aria-label="${name}"]`);
const last = () => save.mock.calls.at(-1)[0];

describe('CommandsTable layout', () => {
  it('is not inside a horizontal scroll container and has no minimum width', async () => {
    await mount(table());
    expect(el.querySelector('.scroll')).toBeNull();
    const t = el.querySelector('table');
    expect(t.className).toBe('ctable');
    expect(t.getAttribute('style') || '').not.toMatch(/min-width/i);
  });
  it('keeps the "!" hint inside the trigger cell, so a stacked row keeps it under the trigger', async () => {
    await mount(table([{ trigger: 'discord', reply: 'D', cooldownSeconds: 30, enabled: true }]));
    const cell = by('Trigger 1').closest('td');
    expect(cell.querySelector('.hint')).not.toBeNull();
  });
  it('has all five controls in order within a row (the stacked grid areas rely on it)', async () => {
    await mount(table());
    const cells = [...el.querySelectorAll('tbody tr')[0].children];
    expect(cells.map((c) => c.querySelector('input,button').getAttribute('aria-label').split(' ')[0])).toEqual(['Trigger', 'Antwort', 'Cooldown', 'Aktiv', 'Befehl']);
  });
});

describe('CommandsTable', () => {
  it('editing a reply saves the whole list after the debounce', async () => {
    await mount(table());
    await act(async () => { type(by('Antwort 1'), 'neu'); });
    expect(save).not.toHaveBeenCalled();
    await tick();
    expect(last()).toEqual([{ ...list[0], reply: 'neu' }, list[1]]);
  });
  it('enabled and cooldown save; a cleared cooldown is not saved until it is a valid number', async () => {
    await mount(table());
    await act(async () => { by('Aktiv 2').click(); });
    expect(last()[1].enabled).toBe(false);
    save.mockClear();
    await act(async () => { type(by('Cooldown in Sekunden 1'), ''); });
    await tick();
    expect(by('Cooldown in Sekunden 1').value).toBe('');
    expect(save).not.toHaveBeenCalled();
    await act(async () => { type(by('Cooldown in Sekunden 1'), '12'); });
    await tick();
    expect(last()[0].cooldownSeconds).toBe(12);
  });
  it('add appends the exact new row', async () => {
    await mount(table());
    const add = [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Befehl hinzufügen'));
    await act(async () => { add.click(); });
    expect(last().at(-1)).toEqual({ trigger: '!', reply: '', cooldownSeconds: 30, enabled: true });
  });
  it('a trigger without ! is saved but flagged; an empty trigger is not saved and the draft stays', async () => {
    await mount(table());
    await act(async () => { type(by('Trigger 1'), 'hallo'); });
    await tick();
    expect(last()[0].trigger).toBe('hallo');
    expect(el.textContent).toContain('Trigger sollte mit ! beginnen');
    save.mockClear();
    await act(async () => { type(by('Trigger 1'), ''); });
    await tick();
    expect(save).not.toHaveBeenCalled();
    expect(by('Trigger 1').value).toBe('');
  });
  it('removing the last command saves [] and shows no rows', async () => {
    await mount(table([list[0]]));
    await act(async () => { by('Befehl !discord entfernen').click(); });
    expect(save).toHaveBeenCalledWith([]);
    await act(async () => { root.render(table([])); });
    expect(el.querySelectorAll('tbody tr')).toHaveLength(0);
  });
  it('two quick edits both survive in the second save', async () => {
    await mount(table());
    await act(async () => { type(by('Antwort 1'), 'neu'); });
    await tick();
    await act(async () => { by('Aktiv 2').click(); });
    expect([last()[0].reply, last()[1].enabled]).toEqual(['neu', false]);
  });
  it('a rejected save is not re-sent with the next edit', async () => {
    await mount(table());
    save.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { by('Aktiv 1').click(); });
    await act(async () => { await Promise.resolve(); });
    await act(async () => { by('Aktiv 2').click(); });
    expect([last()[0].enabled, last()[1].enabled]).toEqual([true, false]);
  });
});

describe('CommandsTable row identity', () => {
  it('deleting a row with a pending edit does not write that edit into the next row', async () => {
    await mount(table());
    await act(async () => { type(by('Antwort 1'), 'typo'); });
    await act(async () => { by('Befehl !discord entfernen').click(); });
    await tick();
    expect(last()).toEqual([list[1]]);
    expect(save.mock.calls.every(([l]) => l.every((c) => c.reply !== 'typo'))).toBe(true);
  });
  it('an edit pending in a row below a deleted row still lands on that row', async () => {
    await mount(table());
    await act(async () => { type(by('Antwort 2'), 'neu'); });
    await act(async () => { by('Befehl !discord entfernen').click(); });
    await tick();
    expect(last()).toEqual([{ ...list[1], reply: 'neu' }]);
  });
});
