// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import TitleCard from './TitleCard.tsx';
import { emit } from '../../../state/commandBus.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCOPE = 'channel:manage:broadcast';
let twitch: { status: { state: string; scopes: string[] } };
vi.mock('../../twitch/useTwitch.ts', () => ({ useTwitch: () => twitch }));
vi.mock('../../../router/index.tsx', () => ({ Link: ({ to, children }: { to: string; children: unknown }) => <a href={to}>{children as string}</a> }));
const showToast = vi.fn();
vi.mock('../../shell/toast.ts', () => ({ showToast: (m: string) => showToast(m) }));

let container: HTMLDivElement;
let root: Root;
let posts: { title: string }[];
let postResult: Promise<{ ok: boolean }> | null; // set to hold a save in flight
let postOk: boolean;
let getResults: ({ ok: boolean; title?: string })[]; // answers for GET /api/twitch/title, one per call; the last one repeats

const input = () => container.querySelector('input') as HTMLInputElement;
const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const type = (value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input(), value);
  input().dispatchEvent(new Event('input', { bubbles: true }));
});
const fromTwitch = (title: unknown) => act(() => { emit('__global__', 'twitch.title', { title }); });
const render = async () => { await act(async () => { root.render(<TitleCard />); }); };

beforeEach(() => {
  twitch = { status: { state: 'connected', scopes: [SCOPE] } };
  posts = []; postResult = null; postOk = true; getResults = [{ ok: true, title: 'Blind run' }];
  showToast.mockClear();
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === 'POST') {
      posts.push(JSON.parse(init.body ?? '{}') as { title: string });
      if (postResult) return postResult;
      return { ok: postOk, json: async () => ({}) };
    }
    const g = getResults.length > 1 ? getResults.shift() : getResults[0];
    return { ok: g?.ok ?? true, json: async () => ({ title: g?.title }) };
  }));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

describe('TitleCard without Twitch', () => {
  it('says the tool must be connected and links to the connection setup', async () => {
    twitch = { status: { state: 'disconnected', scopes: [] } };
    await render();
    expect(container.textContent).toContain('verbunden');
    const link = container.querySelector('a') as HTMLAnchorElement;
    expect(link.textContent).toBe('Mit Twitch verbinden');
    expect(link.getAttribute('href')).toBe('/control/setup/#twitch');
    expect(container.querySelector('input')).toBeNull();
  });
  it('offers a new login when the token lacks the broadcast right', async () => {
    twitch = { status: { state: 'connected', scopes: ['bits:read'] } };
    await render();
    const link = container.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/auth/twitch/start');
    expect(container.querySelector('input')).toBeNull();
  });
  it('switches to the connect note when the connection drops mid-edit', async () => {
    await render();
    type('half typed');
    twitch = { status: { state: 'expired', scopes: [] } };
    await render();
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain('Mit Twitch verbinden');
  });
});

describe('TitleCard connected', () => {
  it('loads the title into the field', async () => {
    await render();
    expect(input().value).toBe('Blind run');
  });

  it('enables "Speichern" only for a changed, non-blank title of at most 140 characters', async () => {
    await render();
    expect(button('Speichern')?.disabled).toBe(true); // unchanged
    type('');
    expect(button('Speichern')?.disabled).toBe(true);
    type('   ');
    expect(button('Speichern')?.disabled).toBe(true);
    type('x'.repeat(141));
    expect(button('Speichern')?.disabled).toBe(true);
    type('😀'.repeat(140));
    expect(button('Speichern')?.disabled).toBe(false);
    type('Neuer Titel');
    expect(button('Speichern')?.disabled).toBe(false);
  });

  it('posts the title on save', async () => {
    await render();
    type('Neuer Titel');
    await act(async () => { button('Speichern')?.click(); });
    expect(posts).toEqual([{ title: 'Neuer Titel' }]);
    expect(button('Speichern')?.disabled).toBe(true); // saved, so no longer a change
  });

  it('keeps the text and shows a toast when the save fails', async () => {
    await render();
    type('Neuer Titel');
    postOk = false;
    await act(async () => { button('Speichern')?.click(); });
    expect(input().value).toBe('Neuer Titel');
    expect(showToast).toHaveBeenCalledWith('Titel konnte nicht gesetzt werden');
    expect(button('Speichern')?.disabled).toBe(false);
  });

  it('follows a title from Twitch when the field is untouched, without a notice', async () => {
    await render();
    fromTwitch('Von einem Mod');
    expect(input().value).toBe('Von einem Mod');
    expect(container.textContent).not.toContain('geändert');
  });

  it('asks before replacing an unsaved edit that Twitch changed', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Von einem Mod');
    expect(container.textContent).toContain('Der Titel wurde auf Twitch geändert: „Von einem Mod“');
    expect(input().value).toBe('Mein Titel');
  });

  it('"Meinen behalten" keeps the text and closes the notice', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Von einem Mod');
    act(() => { button('Meinen behalten')?.click(); });
    expect(container.textContent).not.toContain('geändert');
    expect(input().value).toBe('Mein Titel');
    expect(button('Speichern')?.disabled).toBe(false);
  });

  it('"Twitch-Titel übernehmen" replaces the text and closes the notice', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Von einem Mod');
    act(() => { button('Twitch übernehmen')?.click(); });
    expect(container.textContent).not.toContain('geändert');
    expect(input().value).toBe('Von einem Mod');
    expect(button('Speichern')?.disabled).toBe(true);
  });

  it('a second change from Twitch replaces the text of an open notice', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Erste');
    fromTwitch('Zweite');
    expect(container.textContent).toContain('„Zweite“');
    expect(container.textContent).not.toContain('„Erste“');
  });

  it('shows no notice for the echo of its own save that arrives before the answer', async () => {
    await render();
    type('Neuer Titel');
    let answer: (r: { ok: boolean }) => void = () => {};
    postResult = new Promise((resolve) => { answer = resolve; });
    await act(async () => { button('Speichern')?.click(); });
    fromTwitch('Neuer Titel'); // channel.update beats the POST answer
    expect(container.textContent).not.toContain('geändert');
    await act(async () => { answer({ ok: true }); });
    expect(input().value).toBe('Neuer Titel');
    expect(container.textContent).not.toContain('geändert');
  });

  it('ignores an event without a title', async () => {
    await render();
    fromTwitch(5);
    fromTwitch('');
    expect(input().value).toBe('Blind run');
  });

  it('closes the notice when Twitch changes back to the title it had before', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Von einem Mod');
    fromTwitch('Blind run'); // the mod reverts
    expect(container.textContent).not.toContain('geändert');
    expect(input().value).toBe('Mein Titel');
  });

  it('says so and offers a retry when the first read fails, then recovers', async () => {
    getResults = [{ ok: false }, { ok: true, title: 'Blind run' }];
    await render();
    expect(container.textContent).toContain('nicht von Twitch gelesen');
    expect(input().disabled).toBe(true);
    await act(async () => { button('Erneut versuchen')?.click(); });
    expect(container.textContent).not.toContain('nicht von Twitch gelesen');
    expect(input().value).toBe('Blind run');
    expect(input().disabled).toBe(false);
  });

  it('lets a channel with an empty title set its first one', async () => {
    getResults = [{ ok: true, title: '' }];
    await render();
    expect(input().disabled).toBe(false);
    type('Erster Titel');
    expect(button('Speichern')?.disabled).toBe(false);
  });

  it('shows how many characters are left while typing', async () => {
    await render();
    expect(container.textContent).toContain('131 Zeichen übrig'); // "Blind run" is 9 of 140
    type('x'.repeat(100));
    expect(container.textContent).toContain('40 Zeichen übrig');
    type('😀'.repeat(140));
    expect(container.textContent).toContain('0 Zeichen übrig'); // emoji count as one character each
    type('x'.repeat(145));
    expect(container.textContent).toContain('5 Zeichen zu viel');
    expect(container.textContent).not.toContain('übrig');
  });

  it('the field and Speichern share one row that never wraps, so the button stays beside the field in a narrow card', async () => {
    await render();
    const row = button('Speichern')?.parentElement as HTMLElement;
    expect(row.classList.contains('nowrap')).toBe(true);
    expect(row.querySelector('input')).not.toBeNull();
  });

  it('disables "Speichern" while the notice is open, and enables it again once it is answered', async () => {
    await render();
    type('Mein Titel');
    expect(button('Speichern')?.disabled).toBe(false);
    fromTwitch('Von einem Mod');
    expect(button('Speichern')?.disabled).toBe(true);
    act(() => { button('Meinen behalten')?.click(); });
    expect(button('Speichern')?.disabled).toBe(false);
  });

  it('does not save with Enter while the notice is open', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Von einem Mod');
    act(() => { input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(posts).toEqual([]);
  });

  it('shows the notice as an accent banner with both answers side by side in one row', async () => {
    await render();
    type('Mein Titel');
    fromTwitch('Von einem Mod');
    const notice = container.querySelector('[role="status"]') as HTMLElement;
    expect(notice.classList.contains('banner')).toBe(true);
    expect(button('Meinen behalten')?.parentElement).toBe(button('Twitch übernehmen')?.parentElement);
    expect(button('Meinen behalten')?.parentElement?.classList.contains('banner-actions')).toBe(true);
  });
});
