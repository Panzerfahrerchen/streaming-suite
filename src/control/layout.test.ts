import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('./ui/panel.css', import.meta.url)), 'utf8');
// the block that only applies when the sidebar sits beside the content
const wide = css.match(/@media \(min-width: 900px\) \{([\s\S]*?)\n\}/);
const grid900 = wide; // the top bar's three columns sit in the same block
const rule = (selector, block = wide) => {
  const m = block && block[1].match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
  return m ? m[1] : '';
};

describe('panel layout when the sidebar sits beside the content (from 900 px)', () => {
  it('pins the header (top bar and Twitch banner) at every width', () => {
    expect(wide, 'the 720px block').not.toBeNull();
    const head = css.match(/\n\.head \{([^}]*)\}/);
    expect(head, 'a top-level .head rule').not.toBeNull();
    expect(head[1]).toMatch(/position:\s*sticky/);
    expect(head[1]).toMatch(/top:\s*0/);
    expect(head[1]).toMatch(/z-index:\s*\d+/);
  });
  it('keeps brand, pills and status in three columns beside the sidebar, where they fit', () => {
    expect(grid900[1]).toMatch(/\.bar \{[^}]*grid-template-columns/);
  });
  it('keeps the sidebar in view below the header and scrolls it internally when it is too tall', () => {
    const aside = rule('.frame > aside');
    expect(aside).toMatch(/position:\s*sticky/);
    expect(aside).toMatch(/top:\s*calc\(var\(--head-h, 0px\) \+ 24px\)/);
    expect(aside).toMatch(/max-height:\s*calc\(100vh - var\(--head-h, 0px\) - 48px\)/);
    expect(aside).toMatch(/overflow-y:\s*auto/);
  });
  it('lets anchor jumps land below the pinned header', () => {
    expect(rule('.frame main [id]')).toMatch(/scroll-margin-top:\s*calc\(var\(--head-h, 0px\) \+ 24px\)/);
  });
});

describe('top bar from 900 px', () => {
  it('keeps the pills centred in their own column so a status or toast text cannot push them', () => {
    expect(rule('.bar', grid900)).toMatch(/display:\s*grid/);
    expect(rule('.bar', grid900)).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
    expect(rule('.pills', grid900)).toMatch(/justify-self:\s*center/);
    expect(rule('.saveind', grid900)).toMatch(/justify-self:\s*end/);
  });
  it('shortens a long toast instead of growing the bar', () => {
    expect(rule('.toast', grid900)).toMatch(/overflow:\s*hidden/);
    expect(rule('.toast', grid900)).toMatch(/text-overflow:\s*ellipsis/);
  });
});

describe('status pill pulse', () => {
  it('sends a fading ring out of every pill dot', () => {
    expect(css).toMatch(/\.pill \.dot::after\s*\{[^}]*animation:\s*dot-ring 2\.2s ease-out infinite/);
    expect(css).toMatch(/@keyframes dot-ring[\s\S]*?scale\(2\.4\)[\s\S]*?opacity:\s*0/);
  });
  it('makes the whole pill glow only while something is missing', () => {
    expect(css).toMatch(/\.pill\[data-tone="warn"\]\s*\{\s*animation:\s*pill-glow 3\.6s ease-in-out infinite/);
    expect(css).not.toMatch(/\.pill\[data-tone="ok"\]\s*\{[^}]*animation/);
    expect(css).toMatch(/@keyframes pill-glow/);
  });
  it('falls back to a static highlighted border for reduced motion', () => {
    const rm = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/);
    expect(rm, 'reduced-motion block').not.toBeNull();
    expect(rm[1]).toMatch(/\.pill \.dot::after\s*\{[^}]*animation:\s*none/);
    expect(rm[1]).toMatch(/\.pill\[data-tone="warn"\]\s*\{[^}]*animation:\s*none;[^}]*border-color:\s*var\(--warn\)/);
  });
});

const narrow = css.match(/@media \(max-width: 899px\) \{([\s\S]*?)\n\}/);
const tiny = css.match(/@media \(max-width: 479px\) \{([\s\S]*?)\n\}/);

describe('compact nav below 900 px', () => {
  it('turns the aside into an overlay anchored under the header, shown only while the menu is open', () => {
    expect(narrow, 'the max-width 719px block').not.toBeNull();
    const aside = rule('.frame > aside', narrow);
    expect(aside).toMatch(/position:\s*fixed/);
    expect(aside).toMatch(/top:\s*var\(--head-h, 0px\)/);
    expect(aside).toMatch(/max-height:\s*calc\(100vh - var\(--head-h, 0px\)\)/);
    expect(aside).toMatch(/overflow-y:\s*auto/);
    // phones: 100vh includes the area under the browser bar, so the lower entries would be out of reach; dvh follows it
    expect(aside).toMatch(/max-height:\s*calc\(100vh - var\(--head-h, 0px\)\);[^}]*max-height:\s*calc\(100dvh - var\(--head-h, 0px\)\)/);
    expect(aside).toMatch(/display:\s*none/);
    expect(narrow[1]).toMatch(/\.cp\[data-menu="open"\] \.frame > aside\s*\{[^}]*display:\s*block/);
  });
  it('scopes the overlay to narrow screens only, so a wide window always has the normal sidebar', () => {
    expect(wide[1]).not.toMatch(/data-menu/);
    expect(css.replace(narrow[0], '')).not.toMatch(/data-menu/);
  });
  it('hides the menu button from 900 px, with the base rule defined first so the media rule wins', () => {
    expect(wide[1]).toMatch(/\.menu-btn\s*\{[^}]*display:\s*none/);
    expect(css.search(/\n\.menu-btn \{[^}]*display:\s*inline-flex/)).toBeLessThan(css.indexOf('@media (min-width: 900px)'));
  });
  it('shortens the pills to their names below 480 px, keeping the status word for screen readers', () => {
    expect(tiny, 'the max-width 479px block').not.toBeNull();
    const t = rule('.pill-state', tiny);
    expect(t).toMatch(/position:\s*absolute/);
    expect(t).toMatch(/clip:\s*rect\(0 0 0 0\)/);
    expect(t).not.toMatch(/display:\s*none/);
  });
  it('keeps the STREAMING SUITE title on a phone', () => {
    expect(rule('.brand b', tiny)).not.toMatch(/display:\s*none/);
    expect(tiny[1]).not.toMatch(/\.pill-text\s*\{[^}]*clip/);
  });
});

const phone = css.match(/@media \(max-width: 599px\) \{([\s\S]*?)\n\}/);

describe('browser-source row', () => {
  it('stays on one line and lets the URL field shrink', () => {
    expect(rule('.srcrow', { 1: css })).toMatch(/flex-wrap:\s*nowrap|display:\s*flex/);
    expect(rule('.srcrow', { 1: css })).not.toMatch(/flex-wrap:\s*wrap/);
    expect(rule('.srcrow .in', { 1: css })).toMatch(/min-width:\s*0/);
    expect(rule('.srcrow .in', { 1: css })).toMatch(/flex:\s*1/);
    expect(rule('.srcrow .btn', { 1: css })).toMatch(/white-space:\s*nowrap/); // "URL kopieren" must never break into two lines
  });
  it('drops the label and the button words below 600 px, leaving icon buttons', () => {
    expect(phone, 'the max-width 599px block').not.toBeNull();
    const r = phone[1].match(/\.srcrow \.note,\s*\.srcrow \.btn-text\s*\{([^}]*)\}/);
    expect(r, 'one rule for the label and the button words').not.toBeNull();
    expect(r[1]).toMatch(/position:\s*absolute/);
    expect(r[1]).toMatch(/clip:\s*rect\(0 0 0 0\)/);
  });
});

const stacked = css.match(/@media \(max-width: 719px\) \{([\s\S]*?)\n\}/);

describe('commands table', () => {
  it('shares the width out instead of scrolling: a fixed layout whose inputs may shrink', () => {
    expect(rule('.ctable', { 1: css })).toMatch(/table-layout:\s*fixed/);
    expect(rule('.ctable .in', { 1: css })).toMatch(/min-width:\s*0/);
  });
  it('stacks each row below 720 px: header hidden, trigger, reply, then cooldown / active / delete', () => {
    expect(stacked, 'the max-width 719px block').not.toBeNull();
    expect(rule('.ctable thead', stacked)).toMatch(/clip:\s*rect\(0 0 0 0\)/);
    expect(rule('.ctable tr', stacked)).toMatch(/grid-template-areas:\s*"t t t" "r r r" "c a d"/);
    for (const [n, area] of [[1, 't'], [2, 'r'], [3, 'c'], [4, 'a'], [5, 'd']]) {
      expect(stacked[1]).toMatch(new RegExp('\\.ctable td:nth-child\\(' + n + '\\)\\s*\\{[^}]*grid-area:\\s*' + area + ';'));
    }
  });
});

describe('card grid and status head on a very narrow screen', () => {
  it('lets a grid column be narrower than 300 px, so a card never pushes the page sideways at 320 px', () => {
    expect(rule('.grid', { 1: css })).toMatch(/minmax\(min\(300px, 100%\), 1fr\)/);
  });
});

describe('scene form fields', () => {
  it('sit two to a row, and one to a row below 560 px so a time field never runs into its neighbour', () => {
    expect(css.match(/\n\.fgrid \{([^}]*)\}/)[1]).toMatch(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    const phone559 = css.match(/@media \(max-width: 559px\) \{([\s\S]*?)\n\}/);
    expect(phone559, 'the max-width 559px block').not.toBeNull();
    expect(rule('.fgrid', phone559)).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    // the single-column rule has to come after the two-column one, or it never wins
    expect(css.indexOf('@media (max-width: 559px)')).toBeGreaterThan(css.search(/\n\.fgrid \{/));
  });
});

describe('top bar below 900 px', () => {
  it('keeps brand and status on the first row, pills and the menu button on the second, so the menu pops out directly below its button', () => {
    const bar = rule('.bar', narrow);
    expect(bar).toMatch(/display:\s*grid/);
    expect(bar).toMatch(/grid-template-areas:\s*"brand save" "pills menu"/);
    for (const [sel, area] of [['.brand', 'brand'], ['.menu-btn', 'menu'], ['.pills', 'pills'], ['.saveind', 'save']]) {
      expect(rule(sel, narrow), sel).toMatch(new RegExp('grid-area:\\s*' + area));
    }
    expect(rule('.menu-btn', narrow)).toMatch(/justify-self:\s*end/);
  });
  it('leaves the three-column bar to 900 px and up, and drops the areas there', () => {
    expect(rule('.bar', wide)).toMatch(/grid-template-areas:\s*none/);
  });
});

describe('compact header and menu details', () => {
  it('keeps the pills put when a status notice appears: they take their own width, the notice shrinks with an ellipsis', () => {
    expect(rule('.bar', narrow)).toMatch(/grid-template-columns:\s*auto minmax\(8\.5rem, 1fr\)/); // the right column keeps room for the menu button, whatever the title's length
    expect(rule('.pills', narrow)).toMatch(/justify-self:\s*start/);
    expect(rule('.pills', narrow)).toMatch(/margin:\s*0/);
    expect(rule('.saveind', narrow)).toMatch(/justify-self:\s*end/);
    expect(rule('.saveind', narrow)).toMatch(/min-width:\s*0/);
    expect(rule('.toast', narrow)).toMatch(/overflow:\s*hidden/);
    expect(rule('.toast', narrow)).toMatch(/text-overflow:\s*ellipsis/);
  });
  it('opens the menu on the right, under the button, like the button itself', () => {
    const aside = rule('.frame > aside', narrow);
    expect(aside).toMatch(/left:\s*auto/);
    expect(aside).toMatch(/right:\s*16px/); // the button's own right edge
    expect(aside).toMatch(/width:\s*min\(calc\(100% - 32px\), 340px\)/);
  });
  it('does not scroll the page behind the overlay', () => {
    expect(rule('.frame > aside', narrow)).toMatch(/overscroll-behavior:\s*contain/);
  });
  it('gives the narrow pills their padding (a rule that comes after the base .pill must not beat it)', () => {
    expect(tiny[1]).toMatch(/\.pills \.pill\s*\{[^}]*padding:\s*4px 10px/);
  });
  it('gives the Twitch banner the same side padding as the bar below 900 px (and beats the later base rule)', () => {
    expect(rule('.head .twitch-banner', narrow)).toMatch(/padding:\s*10px 16px/);
  });
});

describe('status notice on a phone', () => {
  it('is left out below 480 px, where it cannot fit beside the title and the saved state', () => {
    expect(rule('.toast', tiny)).toMatch(/display:\s*none/);
  });
});
