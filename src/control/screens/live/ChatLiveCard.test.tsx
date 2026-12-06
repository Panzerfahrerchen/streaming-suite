// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import ChatLiveCard from './ChatLiveCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let twitch: { loaded: boolean; status: { state: string; login: string | null; scopes: string[] }; defaults: { commands: unknown } };
vi.mock('../../twitch/useTwitch.ts', () => ({ useTwitch: () => twitch }));
vi.mock('../../../chat/useChat.ts', () => ({ useChatStatus: () => ({ state: 'connected', mode: 'anonymous', channel: 'examplechannel' }) }));
vi.mock('../../../router/index.tsx', () => ({ Link: ({ children }: { children: unknown }) => <a>{children as string}</a> }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  twitch = { loaded: true, status: { state: 'disconnected', login: null, scopes: [] }, defaults: { commands: [{ trigger: '!a', enabled: true }, { trigger: '!b', enabled: true }, { trigger: '!c', enabled: true }] } };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('ChatLiveCard', () => {
  it('shows how many commands and info cards are active, above the filter line', () => {
    act(() => root.render(<ChatLiveCard commands={undefined} infoCards={2} />));
    const text = container.textContent ?? '';
    expect(text).toContain('3 Befehle aktiv · 2 Info-Karten aktiv');
    expect(text.indexOf('Befehle aktiv')).toBeLessThan(text.indexOf('Filter für Bots'));
  });
  it('counts the stored commands, not the defaults, once there are some', () => {
    act(() => root.render(<ChatLiveCard commands={[{ trigger: '!x', enabled: true }]} infoCards={0} />));
    expect(container.textContent).toContain('1 Befehl aktiv · 0 Info-Karten aktiv');
  });
  it('names the Twitch login while logged in', () => {
    twitch = { ...twitch, status: { state: 'connected', login: 'examplechannel', scopes: [] } };
    act(() => root.render(<ChatLiveCard commands={undefined} infoCards={0} />));
    expect(container.textContent).toContain('Angemeldet als @examplechannel · #examplechannel');
    expect(container.textContent).not.toContain('Anonym');
  });
});
