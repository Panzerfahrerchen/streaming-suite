import { describe, it, expect } from 'vitest';

import { createMapper, DEFAULT_COPY } from './alertMap.js';

const chat = (notice_type, extra = {}, base = {}) => ({
  chatter_user_name: 'Alice', chatter_is_anonymous: false, message: { text: '' },
  notice_type, ...extra, ...base,
});
const mk = () => createMapper({ copy: DEFAULT_COPY });
const N = 'channel.chat.notification';

describe('alertMap', () => {
  it('follow', () => {
    expect(mk().map('channel.follow', { user_name: 'Bob' })).toEqual({
      kind: 'follow', label: 'Neuer Follower', name: 'Bob', extra: '', note: 'danke!' });
  });
  it('sub tiers and prime', () => {
    const m = mk();
    const a = m.map(N, chat('sub', { sub: { sub_tier: '1000', is_prime: false } }));
    expect(a).toEqual({ kind: 'sub', label: 'Neuer Sub', name: 'Alice', extra: 'Tier 1', note: 'willkommen!' });
    expect(m.map(N, chat('sub', { sub: { sub_tier: '1000', is_prime: true } })).extra).toBe('Prime');
    expect(m.map(N, chat('sub', { sub: { sub_tier: '3000', is_prime: false } })).extra).toBe('Tier 3');
  });
  it('resub with months, badge and truncation', () => {
    const m = mk();
    const a = m.map(N, chat('resub', { resub: { cumulative_months: 7, sub_tier: '2000' } }, { message: { text: 'hi <b>x</b>' } }));
    expect(a).toEqual({ kind: 'resub', label: 'Resub · 7 Monate', name: 'Alice', extra: 'hi <b>x</b>', note: 'danke fürs Bleiben!' });
    const long = m.map(N, chat('resub', { resub: { cumulative_months: 1 } }, { message: { text: 'a'.repeat(300) } }));
    expect([...long.extra].length).toBe(140);
    expect(long.extra.endsWith('…')).toBe(true);
    expect(m.map(N, chat('resub', { resub: { cumulative_months: 1 } }, { message: { text: 'b'.repeat(140) } })).extra).toBe('b'.repeat(140));
    const emoji = m.map(N, chat('resub', { resub: { cumulative_months: 1 } }, { message: { text: '😀'.repeat(200) } }));
    expect([...emoji.extra].length).toBe(140);
  });
  it('community_sub_gift, anonymous', () => {
    const m = mk();
    expect(m.map(N, chat('community_sub_gift', { community_sub_gift: { id: 'c1', total: 5 } }))).toEqual({
      kind: 'giftbomb', label: 'Sub-Geschenk', name: 'Alice', extra: 'verschenkt 5 Subs', note: 'Ehrenmann!' });
    expect(m.map(N, chat('community_sub_gift', { community_sub_gift: { id: 'c2', total: 2 } }, { chatter_is_anonymous: true })).name).toBe('Anonym');
  });
  it('lone sub_gift and suppression of bomb gifts', () => {
    const m = mk();
    expect(m.map(N, chat('sub_gift', { sub_gift: { recipient_user_name: 'Carl', community_gift_id: null } }))).toEqual({
      kind: 'gift', label: 'Sub-Geschenk', name: 'Alice', extra: 'an Carl', note: 'danke!' });
    m.map(N, chat('community_sub_gift', { community_sub_gift: { id: 'c1', total: 5 } }));
    expect(m.map(N, chat('sub_gift', { sub_gift: { recipient_user_name: 'Carl', community_gift_id: 'c1' } }))).toBeNull();
    expect(m.map(N, chat('sub_gift', { sub_gift: { recipient_user_name: 'Carl', community_gift_id: 'other' } }))).not.toBeNull();
  });
  it('bomb id set is capped', () => {
    const m = mk();
    for (let i = 0; i < 250; i++) m.map(N, chat('community_sub_gift', { community_sub_gift: { id: 'b' + i, total: 1 } }));
    const g = (id) => m.map(N, chat('sub_gift', { sub_gift: { recipient_user_name: 'C', community_gift_id: id } }));
    expect(g('b249')).toBeNull();
    expect(g('b0')).not.toBeNull();
  });
  it('cheer', () => {
    const m = mk();
    expect(m.map('channel.cheer', { user_name: 'Dan', is_anonymous: false, bits: 1000, message: 'cheer1000 yo' })).toEqual({
      kind: 'cheer', label: '1000 Bits', name: 'Dan', extra: 'cheer1000 yo', note: 'danke!' });
    expect(m.map('channel.cheer', { user_name: 'x', is_anonymous: true, bits: 5, message: '' }).name).toBe('Anonym');
  });
  it('raid', () => {
    expect(mk().map('channel.raid', { from_broadcaster_user_name: 'Eve', viewers: 42 })).toEqual({
      kind: 'raid', label: 'Raid', name: 'Eve', extra: 'mit 42 Leuten', note: 'willkommen, Raider!' });
  });
  it('unknown types and notices give null', () => {
    const m = mk();
    expect(m.map(N, chat('announcement'))).toBeNull();
    expect(m.map(N, chat('charity_donation'))).toBeNull();
    expect(m.map('channel.unknown', {})).toBeNull();
    expect(m.map(N, null)).toBeNull();
  });
  it('html untouched; placeholders in user text not expanded; custom copy', () => {
    const m = createMapper({ copy: { ...DEFAULT_COPY, raid: { label: 'R {n}', extra: '{n}$&', note: '' } } });
    expect(m.map('channel.raid', { from_broadcaster_user_name: '<img src=x>', viewers: 3 })).toMatchObject({ name: '<img src=x>', label: 'R 3', extra: '3$&' });
    const a = m.map(N, chat('resub', { resub: { cumulative_months: 2 } }, { message: { text: '{n} $& {months}' } }));
    expect(a.extra).toBe('{n} $& {months}');
  });
  it('copy may be a function evaluated per call', () => {
    let c = { raid: { label: 'A' } };
    const m = createMapper({ copy: () => c });
    expect(m.map('channel.raid', { viewers: 1 }).label).toBe('A');
    c = { raid: { label: 'B' } };
    expect(m.map('channel.raid', { viewers: 1 }).label).toBe('B');
  });
});
