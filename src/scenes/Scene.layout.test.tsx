import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setTree } from '../state/store.ts';
import { SceneView } from './Scene.tsx';

const entry = (extra) => ({ name: 'x', theme: {}, usables: [{ usable: 'text' }, { usable: 'timer' }], ...extra });
const view = (id, e) => renderToStaticMarkup(<SceneView id={id} entry={e} globals={{}} />);

beforeEach(() => setTree({}));

describe('SceneView', () => {
  it('renders the legacy centred markup when there is no layout', () => {
    const out = view('s', entry());
    expect(out).toContain('id="scene-root"');
    expect(out).toContain('class="usable"');
    expect(out).not.toContain('class="stage');
  });

  it('warns and falls back to legacy for an unknown layout', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const out = view('s', entry({ layout: 'nope' }));
    expect(warn).toHaveBeenCalled();
    expect(out).toContain('class="usable"');
    warn.mockRestore();
  });

  const withChannel = (id, e) => renderToStaticMarkup(<SceneView id={id} entry={e} globals={{ chat: { channel: 'examplechannel' } }} />);

  it('renders the starting layout with its German copy, chip, top bars and footer for a channel', () => {
    const out = withChannel('starting', entry({ layout: 'starting' }));
    expect(out).toContain('class="stage');
    expect(out).toContain('examplechannel · Live');
    expect(out).toContain('class="h headline"');
    expect(out).toContain('chip');
    expect(out).toContain('class="topbars"');
    expect(out).toContain('twitch.tv/examplechannel');
    expect(out).toContain('!discord · !socials');
    expect(out).toContain('schön, dass du da bist!');
  });

  it('renders without a channel: kicker "Live", no twitch.tv link, no placeholder text', () => {
    const out = view('starting', entry({ layout: 'starting' }));
    expect(out).toContain('>Live<');
    expect(out).not.toContain('twitch.tv/');
    expect(out).not.toContain('undefined');
    expect(out).toContain('class="logo-disc"'); // no logo: a solid disc in the main colour
  });

  it('shows the uploaded logo in a ring instead of the disc', () => {
    const out = renderToStaticMarkup(<SceneView id="starting" entry={entry({ layout: 'starting' })} globals={{ logo: { file: 'logo-1.png' } }} />);
    expect(out).toContain('class="logo-ring"');
    expect(out).toContain('src="/brand/logo/logo-1.png"');
    expect(out).not.toContain('logo-disc');
  });

  it('lets an edited footer stay as typed, and an emptied side leave out its text', () => {
    setTree({ starting: { text: { footerLeft: 'mein-kanal.de', footerRight: '' } } });
    const out = withChannel('starting', entry({ layout: 'starting' }));
    expect(out).toContain('mein-kanal.de');
    expect(out).not.toContain('twitch.tv/examplechannel');
    expect(out).not.toContain('!discord · !socials');
  });

  it('draws the Intermission text slot, default !discord, editable', () => {
    expect(view('intermission', entry({ layout: 'intermission' }))).toContain('>!discord<');
    setTree({ intermission: { text: { slot: '!socials' } } });
    const out = view('intermission', entry({ layout: 'intermission' }));
    expect(out).toContain('>!socials<');
    expect(out).not.toContain('>!discord<');
  });

  it('draws the scene background from the setting, Intermission on the main colour', () => {
    const globals = { background: { kind: 'image', file: 'background-1.webp', veil: 30 } };
    const out = renderToStaticMarkup(<SceneView id="starting" entry={entry({ layout: 'starting' })} globals={globals} />);
    expect(out).toContain('src="/brand/background/background-1.webp"');
    expect(out).toContain('--veil:0.3');
    const mid = renderToStaticMarkup(<SceneView id="intermission" entry={entry({ layout: 'intermission' })} globals={globals} />);
    expect(mid).toContain('scene-bg on-main');
    expect(mid).toContain('bg-edge');
    const video = renderToStaticMarkup(<SceneView id="ending" entry={entry({ layout: 'ending' })} globals={{ background: { kind: 'video', file: 'b.webm' } }} />);
    expect(video).toMatch(/<video[^>]*autoPlay[^>]*muted[^>]*loop/i);
  });

  it.each([
    ['starting', '--hx:1400px;--hy:540px;--hr:600px'],
    ['ending', '--hx:1400px;--hy:540px;--hr:600px'],
    ['intermission', '--hx:1427px;--hy:534px;--hr:734px'],
    ['talk', '--hx:200px;--hy:960px;--hr:523px']
  ])('keeps the %s pattern clear of the rings: a circle around them is cut out', (layout, vars) => {
    const out = renderToStaticMarkup(<SceneView id={layout} entry={entry({ layout })} globals={{ background: { kind: 'diagonal' } }} />);
    expect(out).toContain(vars);
    const css = readFileSync(new URL('../theme/theme.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.scene-bg \.bg-diagonal \{ -webkit-mask-image: var\(--clear\)/);
    expect(css).toMatch(/\.bg-grid \{[^}]*mask-composite: intersect/);
  });

  it('falls back to the plain colour when media is chosen without a file or a kind is unknown', () => {
    for (const background of [{ kind: 'image' }, { kind: 'wat' }, { kind: 'video', file: '../x.webm' }]) {
      const out = renderToStaticMarkup(<SceneView id="starting" entry={entry({ layout: 'starting' })} globals={{ background }} />);
      expect(out).toContain('data-kind="color"');
    }
  });

  it('lets stored panel values beat layout copy', () => {
    setTree({ starting: { text: { headline: 'Eigener Titel' } } });
    expect(view('starting', entry({ layout: 'starting' }))).toContain('Eigener Titel');
  });

  it.each([
    ['intermission', 'nicht weglaufen!'],
    ['ending', 'bis zum nächsten Mal!']
  ])('renders the %s layout copy', (layout, note) => {
    expect(view(layout, entry({ layout }))).toContain(note);
  });

  it('keeps the timer out of the intermission layout', () => {
    const out = view('intermission', entry({ layout: 'intermission' }));
    expect(out).not.toContain('chip');
  });

  it('reads "Kurze Pause" as the default intermission kicker', () => {
    expect(view('intermission', entry({ layout: 'intermission' }))).toContain('Kurze Pause');
  });

  it('animates the intermission note strip like tape (same phase as the writing)', () => {
    expect(view('intermission', entry({ layout: 'intermission' }))).toMatch(/class="tape" data-phase="hidden"/);
  });

  it('animates the starting arrow with the note (same phase)', () => {
    expect(view('starting', entry({ layout: 'starting' }))).toMatch(/<svg class="marker-arrow write-on rtl" data-phase="hidden"/);
  });

  it('has no offline layout any more', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    view('offline', entry({ layout: 'offline' }));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('shows the global info card deck on layout scenes without a scene usable', () => {
    const out = renderToStaticMarkup(
      <SceneView id="starting" entry={entry({ layout: 'starting' })} globals={{ infocard: { cards: [] } }} />
    );
    expect(out).toContain('class="stage');
  });

  it('defaults the starting headline to "Stream startet"', () => {
    const out = view('starting', entry({ layout: 'starting' }));
    expect(out).toContain('Stream<br/>startet');
  });

  it('puts the slanted slash before the ending kicker, not a dot or a square', () => {
    const out = view('ending', entry({ layout: 'ending' }));
    expect(out).toMatch(/<span class="slash"><\/span><span>Stream vorbei<\/span>/);
    expect(out).not.toContain('●');
    expect(out).not.toContain('■');
  });

  it('keeps "Danke fürs Zuschauen" as the ending headline default', () => {
    expect(view('ending', entry({ layout: 'ending' }))).toContain('Danke fürs<br/>Zuschauen');
  });

  it.each(['starting', 'intermission', 'ending', 'talk'])('has a slot for the global info cards on %s', (layout) => {
    expect(view(layout, entry({ layout }))).toContain('infocard-slot');
  });

});
