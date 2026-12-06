// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { Screen } from './Live.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../twitch/useTwitch.ts', () => ({ useTwitch: () => ({ loaded: true, status: { state: 'disconnected', login: null, scopes: [] }, defaults: { commands: [] } }) }));
vi.mock('../../chat/useChat.ts', () => ({ useChatStatus: () => ({ state: 'disconnected', mode: 'anonymous', channel: '' }) }));
vi.mock('../../router/index.tsx', () => ({ Link: ({ children }: { children: unknown }) => <a>{children as string}</a> }));

afterEach(() => { document.body.innerHTML = ''; });

describe('Live-Steuerung', () => {
  it('puts the stream title card between the category card and the chat card', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => root.render(<Screen />));
    const headings = [...container.querySelectorAll('.card h2')].map((h) => h.textContent ?? '');
    const at = (prefix: string) => headings.findIndex((h) => h.startsWith(prefix));
    expect(at('Kategorie')).toBeGreaterThanOrEqual(0);
    expect(at('Stream-Titel')).toBe(at('Kategorie') + 1);
    expect(at('Chat')).toBe(at('Stream-Titel') + 1);
    act(() => root.unmount());
  });

  it('keeps countdown, camera and alert position as the top row and spreads the three cards below over one row', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => root.render(<Screen />));
    const cells = [...container.querySelectorAll('.flow > div')];
    const span = (i: number, v: string) => (cells[i] as HTMLElement).style.getPropertyValue(v);
    expect(cells.map((c) => c.querySelector('h2')?.textContent?.split(':')[0])).toEqual(['Countdown', 'Kamera', 'Alert-Position', 'Kategorie', 'Stream-Titel', 'Chat']);
    expect(cells.map((_, i) => span(i, '--s3'))).toEqual(['2', '2', '2', '2', '2', '2']);
    expect(cells.map((_, i) => span(i, '--s2'))).toEqual(['3', '3', '6', '3', '3', '6']);
    act(() => root.unmount());
  });
});
