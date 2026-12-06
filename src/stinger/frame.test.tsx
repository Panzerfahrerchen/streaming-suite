import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StingerFrame } from './Stinger.tsx';
import { CUT_MS } from './geometry.ts';

const frame = (t: number) => renderToStaticMarkup(<StingerFrame t={t} />);

describe('StingerFrame', () => {
  it('is fully transparent at the start and the end', () => {
    for (const t of [0, 650]) {
      const out = frame(t);
      expect(out).not.toContain('<polygon');
      expect(out).toContain('background:transparent');
    }
  });
  it('draws the dark panel between two white lines while sweeping', () => {
    const out = frame(200);
    expect(out.match(/<polygon/g)).toHaveLength(3);
    expect(out).toMatch(/data-part="panel"[^>]*fill="#0F1013"/);
    expect(out.match(/fill="#FFFFFF"/g)).toHaveLength(2);
  });
  it('shows the panel and no logo, aperture or blue rim over the cut', () => {
    const out = frame(CUT_MS);
    expect(out).toContain('data-part="panel"');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<circle');
    expect(out).not.toContain('#3393FA');
  });
});
