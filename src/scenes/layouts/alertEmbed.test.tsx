import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Global, SceneEntry } from '../../../shared/types';
import { setTree } from '../../state/store.ts';
import { SceneView } from '../Scene.tsx';

const entry: SceneEntry = { name: 'x', url: '/x', theme: {}, layout: 'alert', usables: [{ usable: 'alert' }] };
const view = (globals: Global = {}): string =>
  renderToStaticMarkup(<SceneView id="s" entry={entry} globals={globals} />);
const frames = (out: string): number => out.split('<iframe').length - 1;

beforeEach(() => setTree({}));

describe('alert layout placement and embed', () => {
  it("keeps today's look with no settings", () => {
    const out = view();
    expect(out).toContain('left:48px;top:48px');
    expect(out).toContain('data-from="left"');
    expect(frames(out)).toBe(0);
  });
  it('places the native alert at the chosen spot', () => {
    const out = view({ alertPlacement: 'bottom-right' });
    expect(out).toContain('right:48px;bottom:48px');
    expect(out).toContain('data-from="right"');
  });
  it('renders only the full embed for the third-party source', () => {
    const out = view({ alertSource: 'thirdparty', alertEmbed: { donation: false, full: true, rev: 3 } });
    expect(out).toContain('src="/api/alerts/embed/full/frame?rev=3"');
    expect(out).toContain('referrerPolicy="no-referrer"');
    expect(out).toContain('width:960px;height:540px');
    expect(out).toContain('transform:scale(1)');
    expect(out).not.toContain('data-from');
    expect(frames(out)).toBe(1);
  });
  it('renders the donation embed next to the native alert', () => {
    const out = view({ alertSource: 'native', alertEmbed: { donation: true, full: false, rev: 1 } });
    expect(out).toContain('/api/alerts/embed/donation/frame?rev=1');
    expect(out).toContain('data-from="left"');
    expect(frames(out)).toBe(1);
  });
  it('renders nothing for third-party without a full embed', () => {
    const out = view({ alertSource: 'thirdparty', alertEmbed: { donation: true, full: false, rev: 1 } });
    expect(frames(out)).toBe(0);
    expect(out).not.toContain('data-from');
  });
  it('scales the embed by the chosen size', () => {
    const out = view({ alertSource: 'thirdparty', alertEmbedSize: 50, alertEmbed: { donation: false, full: true, rev: 1 } });
    expect(out).toContain('width:1920px;height:1080px');
    expect(out).toContain('transform:scale(0.5)');
  });
  it('never renders both embeds for the third-party source', () => {
    const out = view({ alertSource: 'thirdparty', alertEmbed: { donation: true, full: true, rev: 1 } });
    expect(frames(out)).toBe(1);
    expect(out).toContain('/embed/full/');
    expect(out).not.toContain('/embed/donation/');
  });
});
