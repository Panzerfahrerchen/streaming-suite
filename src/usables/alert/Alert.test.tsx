// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { Scene } from './Alert.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const base = { headline: 'Bob', subtext: 'NEW FOLLOWER', visible: true, ttlMs: 5000, id: 1 };
let root; let el; let audios;

function render(slice) { act(() => root.render(<Scene slice={slice} />)); }

beforeEach(() => {
  vi.useFakeTimers();
  audios = [];
  globalThis.Audio = vi.fn(function Audio(src) {
    this.src = src; this.volume = 1; this.play = vi.fn(() => Promise.resolve());
    audios.push(this);
  });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.useRealTimers(); });

describe('Alert banner', () => {
  it('renders label and headline, no optional parts by default', () => {
    render(base);
    expect(el.querySelector('.alert-label').textContent).toBe('NEW FOLLOWER');
    expect(el.querySelector('.alert-name').textContent).toBe('Bob');
    expect(el.querySelector('.alert-extra')).toBeNull();
    expect(el.querySelector('.mk')).toBeNull();
    expect(el.querySelector('.alert-badge')).toBeNull();
    expect(el.querySelector('.alert-block svg.rings')).not.toBeNull();
  });
  it('renders extra and note when set', () => {
    render({ ...base, extra: '10 viewers', note: 'danke!' });
    expect(el.querySelector('.alert-extra').textContent).toBe('10 viewers');
    expect(el.querySelector('.mk').textContent).toBe('danke!');
    expect(el.querySelector('.alert-badge')).toBeNull();
  });
  it('shows a ring block in the main colour instead of a logo or badge', () => {
    render(base);
    expect(el.querySelector('.alert-block svg.rings')).not.toBeNull();
    expect(el.querySelector('.alert-logo')).toBeNull();
    expect(el.querySelectorAll('.alert-block .ccw').length).toBe(0); // outer group only
  });
  it('renders hostile headline as text', () => {
    render({ ...base, headline: '<img src=x onerror=alert(1)>' });
    expect(el.querySelectorAll('img').length).toBe(0); // the rings are an svg, no logo image
    expect(el.querySelector('.alert-name').textContent).toBe('<img src=x onerror=alert(1)>');
  });
  it('plays sound once per id at volume, and again for a new id', () => {
    render({ ...base, sound: 'ding.mp3', volume: 0.4 });
    render({ ...base, sound: 'ding.mp3', volume: 0.4 });
    expect(audios.length).toBe(1);
    expect(audios[0].src).toBe('/brand/sounds/ding.mp3');
    expect(audios[0].volume).toBe(0.4);
    expect(audios[0].play).toHaveBeenCalledTimes(1);
    render({ ...base, sound: 'ding.mp3', volume: 0.4, id: 2 });
    expect(audios.length).toBe(2);
  });
  it('survives Audio throwing and rejected play', async () => {
    globalThis.Audio = vi.fn(() => { throw new Error('nope'); });
    expect(() => render({ ...base, sound: 'x.mp3', volume: 1 })).not.toThrow();
    expect(el.querySelector('.alert-name')).not.toBeNull();
    globalThis.Audio = vi.fn(function A() { this.play = () => Promise.reject(new Error('autoplay')); });
    render({ ...base, sound: 'x.mp3', volume: 1, id: 3 });
    await act(async () => {});
    expect(el.querySelector('.alert-name')).not.toBeNull();
  });
  it('auto-hides after ttlMs and a new id restarts the timer', () => {
    render({ ...base, ttlMs: 1000 });
    act(() => { vi.advanceTimersByTime(800); });
    render({ ...base, ttlMs: 1000, id: 2 });
    act(() => { vi.advanceTimersByTime(800); });
    expect(el.querySelector('.alert-banner')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(300); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(el.querySelector('.alert-banner')).toBeNull();
  });
  it('a hidden slice plays no sound', () => {
    render({ ...base, visible: false, sound: 'ding.mp3' });
    expect(audios.length).toBe(0);
    expect(el.querySelector('.alert-banner')).toBeNull();
  });
  it('server hide then the next alert: the next one shows and plays', () => {
    render({ ...base, sound: 'ding.mp3' });
    act(() => { vi.advanceTimersByTime(6000); });
    render({ ...base, sound: 'ding.mp3', visible: false });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(el.querySelector('.alert-banner')).toBeNull();
    render({ ...base, sound: 'ding.mp3', id: 2, headline: 'Next' });
    expect(el.querySelector('.alert-name').textContent).toBe('Next');
    expect(audios.length).toBe(2);
  });
  it('ignores a stale visible slice found on first render (no banner, no sound)', () => {
    vi.setSystemTime(100000);
    render({ ...base, sound: 'ding.mp3', at: 100000 - 5000 - 2001 });
    expect(el.querySelector('.alert-banner')).toBeNull();
    expect(audios.length).toBe(0);
    render({ ...base, sound: 'ding.mp3', id: 2, at: 100000 });
    expect(el.querySelector('.alert-banner')).not.toBeNull();
    expect(audios.length).toBe(1);
  });
  it('a fresh slice on first render still shows', () => {
    vi.setSystemTime(100000);
    render({ ...base, sound: 'ding.mp3', at: 100000 - 1000 });
    expect(el.querySelector('.alert-banner')).not.toBeNull();
    expect(audios.length).toBe(1);
  });
});
