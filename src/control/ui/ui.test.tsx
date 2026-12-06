import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Btn, Lbl, Tile, Seg, Pill } from './ui.tsx';

describe('ui primitives', () => {
  it('Pill carries its tone so the stylesheet can pulse it', () => {
    expect(renderToStaticMarkup(<Pill tone="ok">OBS</Pill>)).toContain('data-tone="ok"');
    expect(renderToStaticMarkup(<Pill tone="warn" href="/control/setup/#obs">OBS</Pill>)).toContain('data-tone="warn"');
  });
  it('Lbl puts the label first, then the control, then the hint', () => {
    const html = renderToStaticMarkup(<Lbl label="Kanal" hint="ohne #"><input className="in" /></Lbl>);
    expect(html.indexOf('Kanal')).toBeLessThan(html.indexOf('<input'));
    expect(html.indexOf('<input')).toBeLessThan(html.indexOf('ohne #'));
  });
  it('Tile exposes its pressed state', () => {
    expect(renderToStaticMarkup(<Tile pressed>oben</Tile>)).toContain('aria-pressed="true"');
    expect(renderToStaticMarkup(<Tile pressed={false}>oben</Tile>)).toContain('aria-pressed="false"');
  });
  it('Btn maps variants to classes', () => {
    expect(renderToStaticMarkup(<Btn variant="w">x</Btn>)).toContain('class="btn w"');
    expect(renderToStaticMarkup(<Btn>x</Btn>)).toContain('class="btn"');
  });
  it('Seg marks the selected option', () => {
    const html = renderToStaticMarkup(<Seg label="Auflösung" value="1080p" options={[{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }]} onChange={() => {}} />);
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/aria-checked="true"[^>]*>1080p/);
  });
});
