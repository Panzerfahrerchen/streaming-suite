import { describe, it, expect } from 'vitest';
import { streamlabsCss, streamelementsCss, snippetInputs, STREAMLABS_SELECTORS, STREAMELEMENTS_SELECTORS } from './snippets.ts';
import { resolveLook } from '../../../theme/look.ts';

const cases = [
  ['Streamlabs', streamlabsCss, STREAMLABS_SELECTORS],
  ['StreamElements', streamelementsCss, STREAMELEMENTS_SELECTORS],
] as const;

describe.each(cases)('%s css', (_name, css, selectors) => {
  const out = css();
  it('uses the default colours and the three fonts', () => {
    for (const s of ['Unbounded', 'Caveat Brush', 'Instrument Sans', '#0F1013', '#D3A54A', '#F2F3F5']) expect(out).toContain(s);
    for (const gone of ['Archivo', 'Permanent Marker', 'BLENDE', '#3393FA', '#070B14']) expect(out).not.toContain(gone);
  });
  it('follows the user colours and ground', () => {
    const look = resolveLook({ mainColor: '#A994E0', ground: 'light' });
    const custom = css === streamlabsCss ? streamlabsCss({ look }) : streamelementsCss(look);
    expect(custom).toContain('#A994E0');
    expect(custom).toContain('#EEF0F3');
    expect(custom).not.toContain('#D3A54A');
  });
  it('has exactly one @import, from Google Fonts', () => {
    const imports = out.match(/@import[^;]*;/g) ?? [];
    expect(imports).toHaveLength(1);
    expect(imports[0]).toContain('fonts.googleapis.com');
  });
  it('requests Unbounded 800, Caveat Brush and Instrument Sans 400/700 as the first line', () => {
    expect(out.split('\n')[0]).toBe("@import url('https://fonts.googleapis.com/css2?family=Unbounded:wght@800&family=Caveat+Brush&family=Instrument+Sans:wght@400;700&display=swap');");
  });
  it('contains every selector as a rule start', () => {
    for (const sel of Object.values(selectors)) {
      const esc = sel.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&');
      expect(out).toMatch(new RegExp('^' + esc + '(,| \\{| span \\{)', 'm'));
    }
  });
  it('does not load anything from localhost', () => {
    expect(out).not.toMatch(/url\([^)]*localhost/i);
    expect(out).not.toMatch(/127\.0\.0\.1/);
  });
});

describe('snippetInputs', () => {
  it('changes with colours and ground, not with anything else', () => {
    const base = snippetInputs(resolveLook({}));
    expect(snippetInputs(resolveLook({ mainColor: '#A994E0' }))).not.toBe(base);
    expect(snippetInputs(resolveLook({ accentColor: '#F5CF6B' }))).not.toBe(base);
    expect(snippetInputs(resolveLook({ ground: 'light' }))).not.toBe(base);
    expect(snippetInputs(resolveLook({ resolution: { label: '720p', width: 1280, height: 720 }, logo: { file: 'x.png' } }))).toBe(base);
  });
});

describe('name highlight colour', () => {
  it('StreamElements css colours the name highlight with the readable main colour', () => {
    expect(streamelementsCss()).toMatch(/span \{\s*color: #D3A54A/);
  });
  it('Streamlabs colours the whole name in the text colour, also its spans, so the editor highlight never shows', () => {
    expect(streamlabsCss()).toMatch(/#alert-message,\n#alert-message span \{[^}]*color: #F2F3F5 !important/);
  });
});

describe('Streamlabs css against the real alert box structure', () => {
  const out = streamlabsCss();
  it('never paints the full-canvas wrapper or the box (that made the whole strip black)', () => {
    expect(out).not.toContain('#wrap');
    expect(out).not.toMatch(/#alert-box \{[^}]*background/);
  });
  it('hides the image area, so an empty or removed image reserves no room', () => {
    expect(out).toMatch(/#alert-image-wrap \{[^}]*display: none !important/);
  });
  it('centres the card in the box by itself, whatever layout or positioning the editor uses', () => {
    expect(out).toMatch(/#alert-text-wrap \{[^}]*position: absolute !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*left: 50% !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*top: 50% !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*transform: translate\(-50%, -50%\) !important/);
  });
  it('sizes the card to its text whatever width and height the editor gives the text block', () => {
    expect(out).toMatch(/#alert-text-wrap \{[^}]*width: max-content !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*height: auto !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*max-width: 86% !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*right: auto !important/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*bottom: auto !important/);
  });
  it('makes only the text block the card, with a main-colour ring block as its background instead of a logo or badge', () => {
    expect(out).toMatch(/#alert-text-wrap \{[^}]*url\("data:image\/svg\+xml,[^}]*-100px 50% \/ 200px 200px no-repeat/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*linear-gradient\(#D3A54A, #D3A54A\) 0 0 \/ 96px 100% no-repeat/);
    expect(out).toMatch(/#alert-text-wrap \{[^}]*border: 1px solid #24262C/);
    expect(out).not.toMatch(/#alert-text-wrap \{[^}]*overflow: hidden/); // the background is clipped by the card itself; hiding overflow would cut long words
  });
  it('draws the rings (outer group only) in the colour of the native ring block', () => {
    const svg = decodeURIComponent(out.match(/data:image\/svg\+xml,([^"]*)"/)![1]!);
    expect(svg).toContain('viewBox="-100 -100 200 200"');
    expect(svg).toContain('stroke="' + resolveLook({}).theme.ringsOnMain + '"');
    expect(svg.match(/<circle /g)).toHaveLength(3); // no counter-rotating dot ring
  });
  it('wraps a word that fits a line on its own to the next line instead of splitting it', () => {
    expect(out).toMatch(/#alert-message span \{[^}]*overflow-wrap: break-word/);
    expect(out).not.toContain('overflow-wrap: anywhere');
  });
  it('turns the per-letter boxes of the editor into plain inline text, so only spaces can break a line', () => {
    expect(out).toMatch(/#alert-message span \{\s*display: inline !important;\s*\}/);
  });
  it('resets the baseline alignment once on the card; label and note add no alignment of their own', () => {
    expect(out).toMatch(/#alert-text \{[^}]*text-align: left !important/);
    expect(out.match(/#alert-text::before \{[^}]*\}/)?.[0]).not.toContain('text-align');
    expect(out.match(/#alert-text::after \{[^}]*\}/)?.[0]).not.toContain('text-align');
  });
  it('wins over the editor font settings and removes its text shadow', () => {
    expect(out).toMatch(/#alert-message span \{[^}]*font-family: 'Unbounded'[^}]*!important/);
    expect(out).toMatch(/#alert-user-message \{[^}]*font-family: 'Instrument Sans'[^}]*!important/);
    expect(out).toMatch(/#alert-text \{[^}]*text-shadow: none !important/);
  });
});

describe('Streamlabs css draws the alert layout of the built-in card', () => {
  const out = streamlabsCss({ label: 'Neuer Follower', note: 'danke!' });
  it('builds a two-column grid with the native padding on the text block', () => {
    expect(out).toMatch(/#alert-text \{[^}]*display: grid !important/);
    expect(out).toMatch(/#alert-text \{[^}]*grid-template-columns: auto auto/);
    expect(out).toMatch(/#alert-text \{[^}]*padding: 20px 40px 20px 124px !important/);
  });
  it('draws the label above the name in the readable main colour', () => {
    expect(out).toMatch(/#alert-text::before \{[^}]*content: "Neuer Follower"/);
    expect(out).toMatch(/#alert-text::before \{[^}]*grid-column: 1;[^}]*grid-row: 1/);
    expect(out).toMatch(/#alert-text::before \{[^}]*letter-spacing: 0\.14em/);
    expect(out).toMatch(/#alert-text::before \{[^}]*color: #D3A54A/);
  });
  it('sets the name huge in the second row', () => {
    expect(out).toMatch(/#alert-message,\n#alert-message span \{[^}]*font-size: 36px !important/);
    expect(out).toMatch(/#alert-message \{[^}]*grid-row: 2/);
    expect(out).toMatch(/#alert-message \{[^}]*text-align: left !important/);
  });
  it('puts the viewer message in the third row and hides it when empty', () => {
    expect(out).toMatch(/#alert-user-message \{[^}]*grid-row: 3/);
    expect(out).toMatch(/#alert-user-message \{[^}]*font-size: 26px !important/);
    expect(out).toMatch(/#alert-user-message:empty \{[^}]*display: none !important/);
  });
  it('draws the note rotated, vertically centred in the second column', () => {
    expect(out).toMatch(/#alert-text::after \{[^}]*content: "danke!"/);
    expect(out).toMatch(/#alert-text::after \{[^}]*grid-column: 2;[^}]*grid-row: 1 \/ span 3/);
    expect(out).toMatch(/#alert-text::after \{[^}]*align-self: center/);
    expect(out).toMatch(/#alert-text::after \{[^}]*rotate\(-4deg\)/);
    expect(out).toMatch(/#alert-text::after \{[^}]*white-space: nowrap/);
  });
  it('defaults to the Follow look', () => {
    expect(streamlabsCss()).toBe(out);
  });
  it('leaves out the label rule when the label is empty', () => {
    expect(streamlabsCss({ label: '' })).not.toContain('::before');
  });
  it('leaves out the note rule and the second column when the note is empty', () => {
    const o = streamlabsCss({ note: '' });
    expect(o).not.toContain('::after');
    expect(o).toMatch(/grid-template-columns: auto;/);
  });
  it('escapes backslash, double quote and newline in the texts', () => {
    const o = streamlabsCss({ label: 'a"b\\c\nd', note: 'x' });
    expect(o).toContain('content: "a\\"b\\\\c\\A d"');
  });
});

describe('Streamlabs spot anchoring by frame shape', () => {
  const out = streamlabsCss();
  type Band = { min: number; max: number; body: string };
  const bands: Band[] = [...out.matchAll(/@media \(min-aspect-ratio: (\d+)\/1000\) and \(max-aspect-ratio: (\d+)\/1000\) \{\s*#alert-text-wrap \{([^}]*)\}\s*\}/g)]
    .map((m) => ({ min: Number(m[1]) / 1000, max: Number(m[2]) / 1000, body: m[3] ?? '' }));
  const matching = (ratio: number): Band[] => bands.filter((b) => ratio >= b.min && ratio <= b.max);
  const decls = (body: string): string[] => body.split(';').map((d) => d.trim()).filter(Boolean);
  const W = { left: 960, center: 1040, right: 1120 } as const;
  const H = { top: 540, bottom: 600 } as const;
  const cases: [string, number, string[]][] = [
    ['top-left', W.left / H.top, ['top: 48px !important', 'left: 48px !important', 'right: auto !important', 'bottom: auto !important', 'transform: none !important']],
    ['top-center', W.center / H.top, ['top: 48px !important', 'left: 50% !important', 'right: auto !important', 'bottom: auto !important', 'transform: translateX(-50%) !important']],
    ['top-right', W.right / H.top, ['top: 48px !important', 'right: 48px !important', 'left: auto !important', 'bottom: auto !important', 'transform: none !important']],
    ['bottom-left', W.left / H.bottom, ['bottom: 48px !important', 'left: 48px !important', 'right: auto !important', 'top: auto !important', 'transform: none !important']],
    ['bottom-center', W.center / H.bottom, ['bottom: 48px !important', 'left: 50% !important', 'right: auto !important', 'top: auto !important', 'transform: translateX(-50%) !important']],
    ['bottom-right', W.right / H.bottom, ['bottom: 48px !important', 'right: 48px !important', 'left: auto !important', 'top: auto !important', 'transform: none !important']],
  ];
  it('has one media block per spot and no script or attribute', () => {
    expect(bands).toHaveLength(6);
    expect(out.match(/@media/g)).toHaveLength(6);
    expect(out).not.toContain('data-pos');
  });
  it.each(cases)('%s: exactly one band matches its frame ratio and anchors the card 48px from its corner or edge', (_pos, ratio, expected) => {
    const m = matching(ratio);
    expect(m).toHaveLength(1);
    expect(decls(m[0]!.body).sort()).toEqual([...expected].sort());
  });
  it('the bands are disjoint, and the editor preview ratio 950/410 matches none', () => {
    const sorted = [...bands].sort((a, b) => a.min - b.min);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.min).toBeGreaterThan(sorted[i - 1]!.max);
    expect(matching(950 / 410)).toHaveLength(0);
  });
  it('a band covers the exact ratio with +-0.02 tolerance, so a rounded frame size still matches (snippets already pasted depend on this tolerance: a change is breaking)', () => {
    for (const [, ratio] of cases) {
      expect(matching(ratio - 0.019)).toHaveLength(1);
      expect(matching(ratio + 0.019)).toHaveLength(1);
    }
  });
  it('comes after the centring rule, and the centred base stays as the fallback', () => {
    expect(out.indexOf('@media')).toBeGreaterThan(out.indexOf('#alert-text-wrap {'));
    expect(out).toMatch(/#alert-text-wrap \{[^}]*left: 50% !important[^}]*top: 50% !important[^}]*translate\(-50%, -50%\) !important/);
  });
});
