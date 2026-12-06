// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatList } from './ChatFeed.tsx';

const base = { id: 'm1', user: 'alice', displayName: 'Alice', color: '#FF0000', roles: [], subMonths: 0, action: false };
const msg = (over) => ({ ...base, parts: [{ type: 'text', text: 'hello' }], text: 'hello', ...over });
const dom = (messages) => {
  const el = document.createElement('div');
  el.innerHTML = renderToStaticMarkup(<ChatList messages={messages} />);
  return el;
};
const line = (over) => dom([msg(over)]).querySelector('.chat-line');

describe('ChatList roles', () => {
  it('shows a viewer with no tag and the muted name colour class', () => {
    const l = line({});
    expect(l.querySelector('.chat-tag')).toBeNull();
    expect(l.querySelector('.chat-name').className).toContain('name-viewer');
  });
  it('shows Host, Mod and VIP text tags with their name colours', () => {
    expect(line({ roles: ['broadcaster'] }).querySelector('.chat-tag').textContent).toBe('Host');
    expect(line({ roles: ['broadcaster'] }).querySelector('.chat-name').className).toContain('name-host');
    expect(line({ roles: ['moderator'] }).querySelector('.chat-tag').textContent).toBe('Mod');
    expect(line({ roles: ['moderator'] }).querySelector('.chat-name').className).toContain('name-mod');
    expect(line({ roles: ['vip'] }).querySelector('.chat-tag').textContent).toBe('VIP');
    expect(line({ roles: ['vip'] }).querySelector('.chat-name').className).toContain('name-vip');
  });
  it('shows a Sub text tag, no badge image, and the sub name colour', () => {
    const l = line({ roles: ['subscriber'], subMonths: 6 });
    expect(l.querySelector('.chat-tag').textContent).toBe('Sub');
    expect(l.querySelector('.chat-tag').className).toContain('tag-sub');
    expect(l.querySelector('img.chat-badge')).toBeNull();
    expect(l.querySelector('.chat-name').className).toContain('name-sub');
  });
  it('lets the highest role decide the name colour when someone has several', () => {
    const l = line({ roles: ['subscriber', 'moderator'], subMonths: 3 });
    expect(l.querySelector('.chat-name').className).toContain('name-mod');
    expect([...l.querySelectorAll('.chat-tag')].map((t) => t.textContent)).toEqual(['Mod', 'Sub']);
  });
  it('does not use the Twitch name colour', () => {
    expect(line({ color: '#FF0000' }).querySelector('.chat-name').getAttribute('style') || '').not.toMatch(/ff0000/i);
  });
  it('follows the name with a colon', () => {
    expect(line({}).querySelector('.chat-name').textContent).toBe('Alice:');
  });
});

describe('ChatList content', () => {
  it('renders emotes inline from the Twitch CDN', () => {
    const l = line({ parts: [{ type: 'text', text: 'a ' }, { type: 'emote', id: '25', alt: 'Kappa' }, { type: 'text', text: ' b' }] });
    const e = l.querySelector('img.emote');
    expect(e.getAttribute('src')).toBe('https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0');
    expect(e.getAttribute('alt')).toBe('Kappa');
    expect(l.textContent).toContain('a ');
  });
  it('shows an emote with an unsafe id as its alt text, never as a URL', () => {
    const l = line({ parts: [{ type: 'emote', id: '../evil"onerror="x', alt: 'Kappa' }] });
    expect(l.querySelector('img.emote')).toBeNull();
    expect(l.textContent).toContain('Kappa');
  });
  it('shows hostile markup as plain text, creating no elements', () => {
    const l = line({ parts: [{ type: 'text', text: '<img src=x onerror=alert(1)>' }] });
    expect(l.querySelectorAll('img')).toHaveLength(0);
    expect(l.querySelector('.chat-text').textContent).toBe('<img src=x onerror=alert(1)>');
  });
  it('renders /me messages in italics', () => {
    const l = line({ action: true, parts: [{ type: 'text', text: 'waves' }] });
    expect(l.querySelector('.chat-text').className).toContain('action');
  });
  it('marks a line that is going away so it can fade out', () => {
    const el = dom([msg({ leaving: true })]);
    expect(el.querySelector('.chat-line').className).toContain('leaving');
  });
  it('is a labelled log region', () => {
    const el = dom([msg({})]);
    expect(el.querySelector('[role=log]')).not.toBeNull();
  });
});
