// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useTwitch, type TwitchData } from './useTwitch.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useTwitch', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('returns the same object while nothing changed, so context consumers do not re-render', async () => {
    globalThis.fetch = (async () => ({ ok: false })) as unknown as typeof fetch;
    const seen: (TwitchData & { refresh: () => Promise<void> })[] = [];
    function Probe({ n }: { n: number }) { seen.push(useTwitch()); return <span>{n}</span>; }
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => { root.render(<Probe n={1} />); });
    await act(async () => { root.render(<Probe n={2} />); });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen[seen.length - 1]).toBe(seen[seen.length - 2]);
    act(() => root.unmount());
  });
});
