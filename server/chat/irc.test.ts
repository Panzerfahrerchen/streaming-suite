import { describe, it, expect } from 'vitest';

import { parseLine, parseMessage, subTier } from './irc.js';
import { shouldShow, parseUserList, DEFAULTS } from './filters.js';

const line = (tags, text, user = 'alice') =>
  '@' + Object.entries(tags).map(([k, v]) => k + '=' + v).join(';') + ' :' + user + '!' + user + '@' + user + '.tmi.twitch.tv PRIVMSG #chan :' + text;
const msg = (tags, text, opts) => parseMessage(parseLine(line({ id: 'm1', ...tags }, text)), opts);

describe('parseLine', () => {
  it('splits tags, prefix, command, params and trailing', () => {
    const p = parseLine('@badges=vip/1;color=#FF0000;id=abc :alice!alice@alice.tmi.twitch.tv PRIVMSG #chan :Kappa hi');
    expect(p).toMatchObject({ prefix: 'alice!alice@alice.tmi.twitch.tv', command: 'PRIVMSG', params: ['#chan'], trailing: 'Kappa hi' });
    expect(p.tags).toMatchObject({ badges: 'vip/1', color: '#FF0000', id: 'abc' });
  });
  it('unescapes tag values', () => {
    expect(parseLine('@display-name=A\\sB\\:C\\\\D :x!x@x PRIVMSG #c :hi').tags['display-name']).toBe('A B;C\\D');
  });
  it('parses a line without tags or prefix', () => {
    expect(parseLine('PING :tmi.twitch.tv')).toMatchObject({ command: 'PING', trailing: 'tmi.twitch.tv', tags: {} });
  });
  it('parses CLEARCHAT with and without a user', () => {
    expect(parseLine(':tmi.twitch.tv CLEARCHAT #chan :bob')).toMatchObject({ command: 'CLEARCHAT', trailing: 'bob' });
    expect(parseLine(':tmi.twitch.tv CLEARCHAT #chan').trailing).toBe('');
  });
});

describe('subTier (months -> badge tier)', () => {
  it.each([[1, 1], [4, 3], [7, 6], [13, 12], [3, 3], [6, 6], [12, 12], [2, 1], [0, 1]])('%i months -> %i', (m, t) => {
    expect(subTier(m)).toBe(t);
  });
});

describe('parseMessage: roles and tiers', () => {
  it('reads roles from the badges tag', () => {
    const m = msg({ badges: 'broadcaster/1,moderator/1,vip/1,subscriber/12' }, 'hi');
    expect(m.roles).toEqual(['broadcaster', 'moderator', 'vip', 'subscriber']);
  });
  it.each([[1, 1], [4, 3], [7, 6], [13, 12]])('badge-info months %i -> tier %i', (months, tier) => {
    expect(msg({ badges: 'subscriber/0', 'badge-info': 'subscriber/' + months }, 'hi').subMonths).toBe(tier);
  });
  it('treats a subscriber badge without badge-info as tier 1, and a non-sub as 0', () => {
    expect(msg({ badges: 'subscriber/0' }, 'hi').subMonths).toBe(1);
    expect(msg({ badges: '' }, 'hi').subMonths).toBe(0);
  });
  it('takes the login from the prefix and falls back to it for the display name', () => {
    const m = msg({ 'display-name': '' }, 'hi', undefined);
    expect(m.user).toBe('alice');
    expect(m.displayName).toBe('alice');
    expect(msg({ 'display-name': 'Alice' }, 'hi').displayName).toBe('Alice');
  });
  it('returns null for anything that is not a PRIVMSG', () => {
    expect(parseMessage(parseLine(':tmi.twitch.tv 001 justinfan1 :Welcome'))).toBeNull();
  });
});

describe('parseMessage: emotes', () => {
  it('splits text and emotes in order', () => {
    const m = msg({ emotes: '25:0-4,6-10/1902:12-16' }, 'Kappa Kappa Keepo hi');
    expect(m.parts).toEqual([
      { type: 'emote', id: '25', alt: 'Kappa' },
      { type: 'text', text: ' ' },
      { type: 'emote', id: '25', alt: 'Kappa' },
      { type: 'text', text: ' ' },
      { type: 'emote', id: '1902', alt: 'Keepo' },
      { type: 'text', text: ' hi' }
    ]);
  });
  it('counts code points, so an emote after an emoji lands in the right place', () => {
    const m = msg({ emotes: '25:3-7' }, 'a😀 Kappa');
    expect(m.parts).toEqual([{ type: 'text', text: 'a😀 ' }, { type: 'emote', id: '25', alt: 'Kappa' }]);
  });
  it('treats an emote with an unsafe id as plain text', () => {
    const m = msg({ emotes: 'a.b:0-4' }, 'Kappa');
    expect(m.parts).toEqual([{ type: 'text', text: 'Kappa' }]);
  });
  it('ignores out-of-range or malformed emote indices', () => {
    expect(msg({ emotes: '25:40-50' }, 'hi').parts).toEqual([{ type: 'text', text: 'hi' }]);
    expect(msg({ emotes: 'garbage' }, 'hi').parts).toEqual([{ type: 'text', text: 'hi' }]);
  });
});

describe('parseMessage: text', () => {
  it('keeps hostile markup as inert plain text', () => {
    const m = msg({}, '<img src=x onerror=alert(1)>');
    expect(m.parts).toEqual([{ type: 'text', text: '<img src=x onerror=alert(1)>' }]);
    expect(m.text).toBe('<img src=x onerror=alert(1)>');
  });
  it('marks /me messages as actions and strips the CTCP wrapper', () => {
    const m = msg({}, '\x01ACTION waves\x01');
    expect(m.action).toBe(true);
    expect(m.text).toBe('waves');
    expect(m.parts).toEqual([{ type: 'text', text: 'waves' }]);
  });
  it('truncates to maxLength code points with an ellipsis', () => {
    const m = msg({}, 'x'.repeat(400), { maxLength: 300 });
    expect(Array.from(m.text)).toHaveLength(300);
    expect(m.text.endsWith('…')).toBe(true);
  });
  it('drops an emote that lies beyond the truncation point', () => {
    const text = 'x'.repeat(10) + ' Kappa';
    const m = msg({ emotes: '25:11-15' }, text, { maxLength: 5 });
    expect(m.parts.some((p) => p.type === 'emote')).toBe(false);
  });
});

describe('filters', () => {
  const base = { ...DEFAULTS };
  const m = (text, user = 'alice') => ({ text, user });
  it('hides !commands by default', () => {
    expect(shouldShow(m('!discord'), base)).toBe(false);
    expect(shouldShow(m('hello !x'), base)).toBe(true);
  });
  it('shows !commands when hideCommands is off', () => {
    expect(shouldShow(m('!discord'), { ...base, hideCommands: false })).toBe(true);
  });
  it('hides the default bot users case-insensitively', () => {
    for (const u of ['nightbot', 'StreamElements', 'STREAMLABS', 'moobot', 'fossabot', 'sery_bot']) expect(shouldShow(m('hi', u), base)).toBe(false);
  });
  it('accepts the user list as a comma / space separated string or an array', () => {
    expect(parseUserList('Foo, bar  baz,,')).toEqual(['foo', 'bar', 'baz']);
    expect(shouldShow(m('hi', 'Bar'), { ...base, hiddenUsers: ['bar'] })).toBe(false);
    expect(shouldShow(m('hi', 'Bar'), { ...base, hiddenUsers: 'foo, bar' })).toBe(false);
  });
  it('falls back to the defaults for missing or malformed settings', () => {
    expect(shouldShow(m('!x'), undefined)).toBe(false);
    expect(shouldShow(m('hi'), { hiddenUsers: 42 })).toBe(true);
  });
  it('defaults match the brief', () => {
    expect(DEFAULTS).toMatchObject({ channel: '', hideCommands: true, maxLength: 300, maxMessages: 20, lifetimeSeconds: 0 });
    expect(parseUserList(DEFAULTS.hiddenUsers)).toEqual(['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'sery_bot']);
  });
});
