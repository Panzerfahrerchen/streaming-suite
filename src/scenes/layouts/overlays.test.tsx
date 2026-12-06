import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setTree, setState } from '../../state/store.ts';
import { SceneView } from '../Scene.tsx';

const entry = (layout) => ({ name: 'x', theme: {}, layout, usables: [{ usable: 'cam' }, { usable: 'text' }] });
const view = (layout, globals = {}) =>
  renderToStaticMarkup(<SceneView id="s" entry={entry(layout)} globals={globals} />);

beforeEach(() => setTree({}));

const CHANNEL = { chat: { channel: 'examplechannel' } };

describe('talk layout', () => {
  const out = view('talk');
  it('renders category chip, name plate (the channel) and marker note', () => {
    const named = view('talk', CHANNEL);
    expect(named).toContain('Just Chatting');
    expect(named).toContain('class="h talk-plate">examplechannel<');
    expect(named).toContain('hi chat!');
  });
  it('shows no name plate without a channel', () => {
    expect(out).not.toContain('talk-plate"');
    expect(out).toContain('hi chat!');
  });
  it('draws two cam brackets in the main colour, 16 px outside the frame', () => {
    expect(out.match(/class="cam-bracket"/g)).toHaveLength(2);
    expect(out).toContain('left:-16px;top:-16px');
    expect(out).toContain('right:-16px;bottom:-16px');
  });
  it('is a transparent stage whose night ground has a hole for the cam frame (OBS webcam shows through)', () => {
    expect(out).toContain('ground-transparent');
    expect(out).toContain('talk-ground');
    const css = readFileSync(new URL('./layouts.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.talk-ground\s*\{[^}]*evenodd[^}]*80px 160px[^}]*1280px 836px/);
  });
  it('has a slot for the compact alert card under the chat column (the banner mounts client-side)', () => {
    expect(out).toContain('talk-alert');
  });
  it('places a 1200x676 cam frame in frame mode', () => {
    expect(out).toContain('cam-frame');
    expect(out).toContain('width:1200px;height:676px');
    expect(out).not.toContain('<video');
  });
  it('hosts the live chat feed in the chat column (no placeholder lines any more)', () => {
    expect(out).toContain('class="m chat-label"');
    expect(out).toContain('chat-feed');
    expect(out).not.toContain('Nightbot');
    expect(out).not.toContain('Zuschauer42');
  });
});

describe('chat layout (standalone overlay)', () => {
  const out = view('chat');
  it('is a transparent scene with the chat in a night box', () => {
    expect(out).toContain('ground-transparent');
    expect(out).toContain('chat-feed boxed');
  });
  it('does not draw the camera, wedge or footer', () => {
    expect(out).not.toContain('cam-frame');
    expect(out).not.toContain('twitch.tv/examplechannel');
  });
});

describe('game layout', () => {
  const out = view('game', CHANNEL);
  it('renders the category tag and a 480x270 cam frame with plate (the channel)', () => {
    expect(out).toContain('cam-frame');
    expect(out).toContain('width:480px;height:270px');
    expect(out).toContain('class="h game-plate"');
    expect(out).toContain('>examplechannel<');
    expect(out.match(/class="cam-bracket"/g)).toHaveLength(1); // one 28 px bracket
    expect(out).toContain('ground-transparent');
  });
});

describe('resolution', () => {
  it('scales the stage down for 720p instead of overflowing', () => {
    const out = renderToStaticMarkup(
      <SceneView id="s" entry={entry('talk')} globals={{}} res={{ width: 1280, height: 720 }} />
    );
    expect(out).toContain('scale(0.6666666666666666)');
    expect(out).toContain('width:1280px;height:720px');
  });
});

describe('game layout cam position', () => {
  const at = (position) => {
    setTree({});
    if (position) setState('s', 'cam.update', { position }, false);
    return view('game', CHANNEL);
  };
  it('defaults to the bottom-left frame', () => {
    expect(at()).toContain('left:48px;top:714px;width:480px;height:270px');
  });
  it('moves the frame and the plate when the position changes', () => {
    const out = at('top-right');
    expect(out).toContain('left:1392px;top:48px;width:480px;height:270px');
    expect(out).toContain('left:1392px;top:318px');
  });
  it('offers a fullscreen cam frame', () => {
    expect(at('fullscreen')).toContain('left:0;top:0;width:1920px;height:1080px');
  });
});
