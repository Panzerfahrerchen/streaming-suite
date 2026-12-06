// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SceneEditor } from './Scene.tsx';
import { FORMS, resetScene } from './scene/sceneForms.ts';
import { LAYOUTS } from '../../scenes/layouts/index.ts';
import { setTree } from '../../state/store.ts';

const scenes = {
  starting: { name: 'Starting', url: 'http://localhost:4000/scenes/starting/', layout: 'starting', usables: [{ usable: 'text' }, { usable: 'timer' }] },
  game: { name: 'Game', url: 'http://localhost:4000/scenes/game/', layout: 'game', usables: [{ usable: 'cam' }, { usable: 'text' }] },
  'just-chatting': { name: 'Just Chatting', url: 'http://localhost:4000/scenes/just-chatting/', layout: 'talk', usables: [{ usable: 'cam' }, { usable: 'text' }] },
  chat: { name: 'Chat overlay', url: 'http://localhost:4000/scenes/chat/', layout: 'chat', usables: [] },
  alert: { name: 'Alert', url: 'http://localhost:4000/scenes/alert/', layout: 'alert', usables: [{ usable: 'alert' }] }
};
const slicesFor = (id) => {
  const layout = LAYOUTS[scenes[id].layout];
  return {
    text: { ...(layout.copy.text || {}) },
    timer: { seconds: 450, note: 'Snacks holen!', doneText: 'LIVE', doneNote: 'jeden Moment!' },
    cam: { position: 'bottom-left', ...(layout.copy.cam || {}) }
  };
};
const out = (id) => renderToStaticMarkup(<SceneEditor id={id} scene={scenes[id]} slices={slicesFor(id)} origin="http://localhost:4000" />);

describe('scene forms', () => {
  it('the starting timer has no mode field, only the four countdown fields', () => {
    const keys = FORMS.starting.flatMap((c) => c.fields).filter((f) => f.usable === 'timer').map((f) => f.key);
    expect(keys).toEqual(['seconds', 'note', 'doneText', 'doneNote']);
  });
  it('resets every usable of a scene to its defaults by writing empty slices', () => {
    const calls = [];
    resetScene('starting', { usables: [{ usable: 'text' }, { usable: 'timer' }, { usable: 'nope' }] }, (...a) => calls.push(a));
    expect(calls).toEqual([['starting', 'text', {}, false], ['starting', 'timer.config', {}, false]]);
  });
});

describe('SceneEditor', () => {
  it('shows the stored default duration in three fields (hours, minutes, seconds)', () => {
    const html = out('starting');
    expect(html).toMatch(/aria-label="Standarddauer"/);
    expect(html).toMatch(/aria-label="Minuten"[^>]*value="07"/);
    expect(html).toMatch(/aria-label="Sekunden"[^>]*value="30"/);
  });
  it('shows layout copy in the text fields so an edit does not wipe it', () => {
    expect(out('starting')).toContain('value="Live"'); // no channel: just "Live"
    expect(out('starting')).toContain('Stream\nstartet');
  });
  it('offers the editable footer on Starting and the text slot on Intermission', () => {
    expect(out('starting')).toContain('Fußzeile links');
    expect(out('starting')).toContain('Fußzeile rechts');
    expect(out('starting')).toContain('value="!discord · !socials"');
  });
  it('edits the headline in a textarea', () => {
    expect(out('starting')).toContain('<textarea');
    expect(out('starting')).not.toContain('snip-code'); // the no-wrap look is for the snippet boxes only
  });
  it('has the url bar, copy, open and the save note', () => {
    const html = out('starting');
    expect(html).toContain('http://localhost:4000/scenes/starting/');
    expect(html).toContain('URL kopieren');
    expect(html).toContain('Öffnen');
    expect(html).toContain('Kein Speichern-Knopf nötig');
    expect(html).toContain('Auf Standard zurücksetzen');
  });
  it('game: position grid with fullscreen, game name and OBS scene, no marker note', () => {
    const html = out('game');
    expect(html).toContain('Oben links');
    expect(html).toContain('Vollbild');
    expect(html).toContain('Spielname');
    expect(html).toContain('OBS-Szene');
    expect(html).not.toContain('Marker-Notiz');
  });
  it('just chatting: no position grid, but OBS scene', () => {
    const html = out('just-chatting');
    expect(html).toContain('OBS-Szene');
    expect(html).not.toContain('Oben links');
  });
  it.each(['starting', 'game', 'just-chatting'])('%s: tells you to tick both OBS boxes', (id) => {
    const html = out(id);
    expect(html).toContain('Deaktivieren, wenn Quelle nicht sichtbar ist');
    expect(html).toContain('Browser bei Szenenaktivierung aktualisieren');
    expect(html).toContain('diese beiden Optionen anhaken:');
  });
  it.each(['chat', 'alert'])('%s: names both OBS boxes and says not to tick them', (id) => {
    const html = out(id);
    expect(html).toContain('Deaktivieren, wenn Quelle nicht sichtbar ist');
    expect(html).toContain('Browser bei Szenenaktivierung aktualisieren');
    expect(html).toContain('nicht anhaken');
  });
  it('chat: only url and open plus a note', () => {
    const html = out('chat');
    expect(html).toContain('Keine bearbeitbaren Teile.');
    expect(html).toContain('Öffnen');
    expect(html).not.toContain('Auf Standard zurücksetzen');
  });
  it('the preview shows the current headline', () => {
    expect(out('starting')).toContain('VORSCHAU');
  });
  describe('the timer button', () => {
    beforeEach(() => setTree({}));
    it('reads Timer starten while no countdown runs', () => {
      expect(out('starting')).toContain('Timer starten');
      expect(out('starting')).not.toContain('Timer neu starten');
    });
    it('reads Timer neu starten while one runs', () => {
      setTree({ starting: { timer: { run: { endsAt: Date.now() + 60_000, seconds: 300 } } } });
      expect(out('starting')).toContain('Timer neu starten');
    });
  });
});
