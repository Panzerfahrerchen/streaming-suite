// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setTree } from '../state/store.ts';
import { setScenes } from '../state/useLive.ts';
import { ControlPanel as ControlApp } from './ControlApp.tsx';

const SCENES = {
  starting: { name: 'Starting', url: 'http://localhost:4000/scenes/starting/', layout: 'starting', usables: [{ usable: 'text' }, { usable: 'timer' }] },
  game: { name: 'Game', url: 'http://localhost:4000/scenes/game/', layout: 'game', usables: [{ usable: 'cam' }, { usable: 'text' }] },
  alert: { name: 'Alert', group: 'tools', url: 'http://localhost:4000/scenes/alert/', layout: 'alert', usables: [{ usable: 'alert' }] }
};
const VIEWS = [
  ['live', { view: 'live' }], ['scene', { view: 'scene', id: 'starting' }], ['scene (game)', { view: 'scene', id: 'game' }],
  ['alerts', { view: 'alerts' }], ['commands', { view: 'commands' }], ['setup', { view: 'setup' }],
  ['look', { view: 'look' }], ['stinger', { view: 'stinger' }]
];

const text = (el) => (el.textContent || '').trim();
function render(params) {
  setTree({});
  setScenes(SCENES);
  return new DOMParser().parseFromString('<body>' + renderToStaticMarkup(<ControlApp route={{ name: 'control', params }} />) + '</body>', 'text/html');
}
function accessibleName(doc, el) {
  if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
  const by = el.getAttribute('aria-labelledby');
  if (by) return by.split(/\s+/).map((id) => text(doc.getElementById(id) || doc.body)).join(' ').trim();
  const wrap = el.closest('label');
  if (wrap) return text(wrap);
  if (el.id) { const l = doc.querySelector('label[for="' + el.id + '"]'); if (l) return text(l); }
  return '';
}

describe.each(VIEWS)('control panel accessibility: %s', (_name, params) => {
  let doc;
  beforeEach(() => { doc = render(params); });

  it('has a skip link, one h1, a main landmark and a labelled nav', () => {
    expect(doc.querySelector('a[href="#main"]')).not.toBeNull();
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelectorAll('main#main')).toHaveLength(1);
    expect(doc.querySelector('nav[aria-label]')).not.toBeNull();
  });
  it('gives every form control an accessible name', () => {
    const unnamed = [...doc.querySelectorAll('input:not([type=hidden]), select, textarea')]
      .filter((c) => !accessibleName(doc, c)).map((c) => c.outerHTML.slice(0, 80));
    expect(unnamed).toEqual([]);
  });
  it('gives every button a name', () => {
    expect([...doc.querySelectorAll('button')].filter((b) => !text(b) && !b.getAttribute('aria-label'))).toHaveLength(0);
  });
  it('never skips a heading level', () => {
    const levels = [...doc.querySelectorAll('h1,h2,h3,h4')].map((h) => Number(h.tagName[1]));
    levels.forEach((l, i) => { if (i > 0) expect(l - levels[i - 1]).toBeLessThanOrEqual(1); });
  });
  it('announces status politely', () => {
    expect(doc.querySelector('[role=status][aria-live=polite]')).not.toBeNull();
  });
  it('marks exactly one sidebar entry as the current page', () => {
    expect(doc.querySelectorAll('nav a[aria-current="page"]')).toHaveLength(1);
  });
});
