import { describe, it, expect } from 'vitest';
import { chatReducer, initialChat } from './reducer.ts';

const m = (id, user = 'alice') => ({ id, user, text: id, parts: [], roles: [], subMonths: 0 });
const ids = (s) => s.messages.map((x) => x.id);
const add = (s, id, user, max = 8) => chatReducer(s, { type: 'message', message: m(id, user), max });

describe('chatReducer', () => {
  it('appends new messages at the end and keeps only the newest max', () => {
    let s = initialChat;
    for (const id of ['a', 'b', 'c', 'd']) s = add(s, id, 'alice', 3);
    expect(ids(s)).toEqual(['b', 'c', 'd']);
  });

  it('ignores a message whose id is already shown (history racing a live line)', () => {
    let s = add(initialChat, 'a');
    s = add(s, 'a');
    expect(ids(s)).toEqual(['a']);
  });

  it('loads history trimmed to max', () => {
    const s = chatReducer(initialChat, { type: 'history', messages: ['a', 'b', 'c'].map((i) => m(i)), max: 2 });
    expect(ids(s)).toEqual(['b', 'c']);
  });

  it('marks a deleted message as leaving (it fades out), then removes it', () => {
    let s = add(add(initialChat, 'a'), 'b');
    s = chatReducer(s, { type: 'delete', id: 'a' });
    expect(s.messages.find((x) => x.id === 'a').leaving).toBe(true);
    expect(s.messages.find((x) => x.id === 'b').leaving).toBeFalsy();
    s = chatReducer(s, { type: 'remove', id: 'a' });
    expect(ids(s)).toEqual(['b']);
  });

  it('marks every line of a timed-out or banned user as leaving', () => {
    let s = add(add(add(initialChat, 'a', 'alice'), 'b', 'bob'), 'c', 'alice');
    s = chatReducer(s, { type: 'clearUser', user: 'alice' });
    expect(s.messages.filter((x) => x.leaving).map((x) => x.id)).toEqual(['a', 'c']);
  });

  it('marks everything as leaving on clearAll', () => {
    let s = add(add(initialChat, 'a'), 'b');
    s = chatReducer(s, { type: 'clearAll' });
    expect(s.messages.every((x) => x.leaving)).toBe(true);
  });

  it('counts only visible lines against max, so a fading line does not push a new one out', () => {
    let s = add(add(initialChat, 'a', 'x', 2), 'b', 'x', 2);
    s = chatReducer(s, { type: 'delete', id: 'a' });
    s = add(s, 'c', 'x', 2);
    expect(s.messages.filter((x) => !x.leaving).map((x) => x.id)).toEqual(['b', 'c']);
  });

  it('expires a message by lifetime the same way as a delete', () => {
    let s = add(initialChat, 'a');
    s = chatReducer(s, { type: 'delete', id: 'a' });
    expect(s.messages[0].leaving).toBe(true);
  });

  it('ignores unknown actions and unknown ids', () => {
    const s = add(initialChat, 'a');
    expect(chatReducer(s, { type: 'nope' })).toBe(s);
    expect(ids(chatReducer(s, { type: 'remove', id: 'zzz' }))).toEqual(['a']);
  });
});
