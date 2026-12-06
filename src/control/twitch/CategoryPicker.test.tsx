// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import CategoryPicker from './CategoryPicker.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const showToast = vi.fn();
vi.mock('../shell/toast.ts', () => ({ showToast: (m: string) => showToast(m) }));
let twitch: { status: { state: string; scopes: string[] } };
vi.mock('./useTwitch.ts', () => ({ useTwitch: () => twitch }));

const SCOPE = 'channel:manage:broadcast';
let container: HTMLDivElement;
let root: Root;
let commits: string[];
let requests: { url: string; method: string; body?: string }[];
let postOk: boolean;

const ok = (body: unknown): Response => ({ ok: true, json: async () => body }) as Response;
const render = () => act(() => {
  root.render(<CategoryPicker label="Spielname" value="Elden Ring" onCommit={(v) => commits.push(v)} />);
});
const input = () => container.querySelector('input') as HTMLInputElement;
const type = (text: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input(), text);
  input().dispatchEvent(new Event('input', { bubbles: true }));
});
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

beforeEach(() => {
  vi.useFakeTimers();
  commits = []; requests = []; postOk = true; showToast.mockClear();
  twitch = { status: { state: 'disconnected', scopes: [] } };
  globalThis.fetch = (async (url: string, init?: { method?: string; body?: string }) => {
    requests.push({ url, method: init?.method ?? 'GET', body: init?.body });
    if (init?.method === 'POST') return postOk ? ok({ ok: true }) : ({ ok: false, json: async () => ({}) }) as Response;
    return ok([{ id: '1', name: 'Elden Ring' }, { id: '2', name: 'Elder Scrolls Online' }]);
  }) as typeof fetch;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('CategoryPicker', () => {
  it('not connected: typing is free text that goes to onCommit', async () => {
    render();
    type('Hades');
    await settle();
    expect(commits).toEqual(['Hades']);
    expect(requests).toEqual([]);
  });

  it('connected without the scope: read-only, with a link to log in again', () => {
    twitch = { status: { state: 'connected', scopes: ['bits:read'] } };
    render();
    expect(input().readOnly).toBe(true);
    expect(input().value).toBe('Elden Ring');
    expect(container.querySelector('a[href="/auth/twitch/start"]')).not.toBeNull();
  });

  const option = (name: string) => [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find((o) => o.textContent === name);
  const apply = () => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Übernehmen') as HTMLButtonElement;
  const connect = async () => {
    twitch = { status: { state: 'connected', scopes: [SCOPE] } };
    render();
    await settle();
    type('eld');
    await settle();
  };

  it('the field and Übernehmen share one row that never wraps, so the button stays beside the field in a narrow card', async () => {
    await connect();
    const row = apply().parentElement as HTMLElement;
    expect(row.classList.contains('nowrap')).toBe(true);
    expect(row.querySelector('input')).not.toBeNull();
  });

  it('connected with the scope: typing searches', async () => {
    await connect();
    expect(requests.map((r) => r.url)).toEqual(['/api/twitch/categories?q=', '/api/twitch/categories?q=eld']);
    expect(commits).toEqual([]);
  });

  it('clicking a result only selects it; Übernehmen then sets it', async () => {
    await connect();
    expect(apply().disabled).toBe(true);
    await act(async () => { option('Elder Scrolls Online')?.click(); });
    expect(option('Elder Scrolls Online')?.getAttribute('aria-selected')).toBe('true');
    expect(requests.some((r) => r.method === 'POST')).toBe(false);
    expect(apply().disabled).toBe(false);
    await act(async () => { apply().click(); });
    const post = requests.find((r) => r.method === 'POST');
    expect(post?.url).toBe('/api/twitch/category');
    expect(JSON.parse(post?.body ?? '')).toEqual({ id: '2', name: 'Elder Scrolls Online' });
    expect(apply().disabled).toBe(true);
    expect(commits).toEqual([]);
  });

  it('selecting another result moves the selection', async () => {
    await connect();
    await act(async () => { option('Elden Ring')?.click(); });
    await act(async () => { option('Elder Scrolls Online')?.click(); });
    expect(option('Elden Ring')?.getAttribute('aria-selected')).toBe('false');
    expect(option('Elder Scrolls Online')?.getAttribute('aria-selected')).toBe('true');
  });

  it('typing again drops a selection that may no longer be in the list', async () => {
    await connect();
    await act(async () => { option('Elden Ring')?.click(); });
    type('eldx');
    expect(apply().disabled).toBe(true);
  });

  it('Enter in the search field applies the selection', async () => {
    await connect();
    await act(async () => { option('Elden Ring')?.click(); });
    await act(async () => { input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(requests.some((r) => r.method === 'POST')).toBe(true);
  });

  it('shows the popular categories before anything is typed', async () => {
    twitch = { status: { state: 'connected', scopes: [SCOPE] } };
    render();
    await settle();
    expect(requests[0]).toMatchObject({ url: '/api/twitch/categories?q=', method: 'GET' });
    expect(container.querySelectorAll('[role="listbox"] button')).toHaveLength(2);
  });

  it('does not ask Twitch for anything without a login', async () => {
    render();
    await settle();
    expect(requests).toEqual([]);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });

  it('the list box has one fixed height of five rows, with results, with none and while empty, so the card never resizes', async () => {
    twitch = { status: { state: 'connected', scopes: [SCOPE] } };
    render();
    const list = () => container.querySelector('[role="listbox"]') as HTMLElement;
    const before = list().style.height;
    expect(parseInt(before, 10)).toBe(5 * 40);
    expect(list().style.overflowY).toBe('auto');
    await settle();
    expect(list().style.height).toBe(before);
    globalThis.fetch = (async () => ok([])) as typeof fetch;
    type('zzzz');
    await settle();
    expect(list().style.height).toBe(before);
    expect(container.textContent).toContain('Keine Kategorie gefunden');
  });

  it('a refused change keeps the selection and the current category and says so', async () => {
    postOk = false;
    await connect();
    await act(async () => { option('Elder Scrolls Online')?.click(); });
    await act(async () => { apply().click(); });
    expect(showToast).toHaveBeenCalledWith('Kategorie konnte nicht gesetzt werden');
    expect(option('Elder Scrolls Online')?.getAttribute('aria-selected')).toBe('true');
    expect(container.textContent).toContain('Kategorie: Elden Ring');
  });

  it('shows the current category as a heading above the search field, in the same words as the Live card', async () => {
    twitch = { status: { state: 'connected', scopes: [SCOPE] } };
    render();
    await settle();
    const heading = container.querySelector('.ct') as HTMLElement;
    expect(heading.textContent).toBe('Kategorie: Elden Ring');
    expect(heading.compareDocumentPosition(input()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.textContent).not.toContain('Aktuell');
  });

  it('read-only keeps the hint', () => {
    twitch = { status: { state: 'connected', scopes: ['bits:read'] } };
    act(() => root.render(<CategoryPicker label="Spielname" hint="Ein Hinweis" value="Elden Ring" onCommit={() => {}} />));
    expect(container.textContent).toContain('Ein Hinweis');
  });
});
