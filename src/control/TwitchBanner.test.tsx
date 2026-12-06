// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { deriveProblem } from './useTwitchProblem.ts';
import TwitchBanner from './TwitchBanner.tsx';
import { ControlPanel as ControlApp } from './ControlApp.tsx';
import Shell from './shell/Shell.tsx';
import App from '../App.tsx';
import { emit } from '../state/commandBus.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.EventSource = class { close() {} };
window.scrollTo = () => {}; // jsdom: not implemented

const NOW = 10_000_000;
const st = (state, extra = {}) => ({ state, network: 'ok', networkFailingSince: null, ...extra });
const es = (state, since = 0) => ({ state, since });

describe('deriveProblem', () => {
  it('keystore state is an error with the keystore message and a details link', () => {
    const p = deriveProblem({ status: st('keystore'), eventsub: es('off'), now: NOW });
    expect(p.level).toBe('error');
    expect(p.text).toContain('Schlüsselbund');
    expect(p.action).toEqual({ label: 'Details', href: '/control/setup/#twitch' });
  });
  it('setup and healthy states have no problem', () => {
    expect(deriveProblem({ status: st('setup'), eventsub: es('off'), now: NOW })).toBeNull();
    expect(deriveProblem({ status: st('connected'), eventsub: es('connected'), now: NOW })).toBeNull();
    expect(deriveProblem({ status: st('disconnected'), eventsub: es('off'), now: NOW })).toBeNull();
  });
  it('expired is an error with a reconnect action', () => {
    expect(deriveProblem({ status: st('expired'), eventsub: es('off'), now: NOW })).toEqual({
      level: 'error',
      text: 'Twitch-Verbindung abgelaufen — Alerts und Befehle sind aus.',
      action: { label: 'Neu verbinden', href: '/auth/twitch/start' }
    });
  });
  it('reconnecting warns only after more than 60 s', () => {
    const at = (age) => deriveProblem({ status: st('connected'), eventsub: es('reconnecting', NOW - age), now: NOW });
    expect(at(60_000)).toBeNull();
    expect(at(60_001)).toEqual({
      level: 'warning', text: 'Twitch-Events getrennt — verbinde neu …',
      action: { label: 'Details', href: '/control/setup/#twitch' }
    });
  });
  it('network failing warns only after more than 2 h', () => {
    const H2 = 2 * 3600_000;
    const at = (age) => deriveProblem({ status: st('connected', { network: 'failing', networkFailingSince: NOW - age }), eventsub: es('connected'), now: NOW });
    expect(at(H2)).toBeNull();
    expect(at(H2 + 1)).toEqual({
      level: 'warning', text: 'Twitch nicht erreichbar — prüfe die Internetverbindung.',
      action: { label: 'Details', href: '/control/setup/#twitch' }
    });
  });
  it('error outranks warnings', () => {
    const p = deriveProblem({ status: st('expired', { network: 'failing', networkFailingSince: 0 }), eventsub: es('reconnecting', 0), now: NOW });
    expect(p.level).toBe('error');
  });
});

let root; let el;
const body = (status, eventsub = es('off')) => ({
  status, eventsub, config: { clientId: '', redirectUri: '', scopes: [] }, hasSecret: true, defaults: { alerts: {}, commands: {} }
});
async function mount(ui, data, path = '/') {
  window.history.replaceState(null, '', path);
  globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(data) }));
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(ui); });
}
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; window.history.replaceState(null, '', '/'); document.title = ''; });

describe('TwitchBanner component', () => {
  const problem = { level: 'error', text: 'x', action: { label: 'Go', href: '/go' } };
  it('alert on first render, status afterwards', async () => {
    await mount(<TwitchBanner problem={problem} />, {});
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    await act(async () => { root.render(<TwitchBanner problem={{ ...problem, text: 'y' }} />); });
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(el.querySelector('[role=status]').textContent).toContain('y');
    expect(el.querySelector('a[href="/go"]').textContent).toBe('Go');
  });
});

const live = { name: 'control', params: { view: 'live' } };
const alertsView = { name: 'control', params: { view: 'alerts' } };

describe.each([['live', live], ['alerts', alertsView]])('shell problem UI on %s', (_n, route) => {
  it('shows banner and title prefix for expired; clears when connected', async () => {
    await mount(<ControlApp route={route} />, body(st('expired')));
    expect(el.textContent).toContain('Twitch-Verbindung abgelaufen');
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    expect(document.title.startsWith('(!) ')).toBe(true);
    await act(async () => { emit('__global__', 'twitch.status', { status: { state: 'connected' } }); });
    expect(el.textContent).not.toContain('Twitch-Verbindung abgelaufen');
    expect(document.title.startsWith('(!)')).toBe(false);
    expect(document.title).toMatch(/Streaming Suite/);
  });
  it('warning shows banner but no title prefix', async () => {
    await mount(<ControlApp route={route} />, body(st('connected'), es('reconnecting', 1)));
    expect(el.textContent).toContain('Twitch-Events getrennt');
    expect(document.title.startsWith('(!)')).toBe(false);
  });
  it('setup shows no banner, and the Twitch pill says not connected', async () => {
    await mount(<ControlApp route={route} />, body(st('setup')));
    expect(el.querySelector('.twitch-banner')).toBeNull();
    expect(el.querySelector('a.pill[href="/control/setup/#twitch"]').textContent).toContain('Nicht verbunden');
  });
});

describe('scenes never load the banner', () => {
  it.each([['/scenes/chat/'], ['/render/stinger']])('%s has no banner and never fetches /api/twitch', async (path) => {
    await mount(<App />, body(st('expired')), path);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(el.querySelector('.twitch-banner')).toBeNull();
    expect(el.textContent).not.toContain('Twitch');
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('/api/twitch'))).toBe(false);
  });
});

describe('single data source and ticker', () => {
  it('the shell fetches /api/twitch once and a status event updates the banner', async () => {
    const data = body(st('connected'), es('connected'));
    window.history.replaceState(null, '', '/');
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(data) }));
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(<ControlApp route={live} />); });
    expect(globalThis.fetch.mock.calls.filter(([u]) => u === '/api/twitch')).toHaveLength(1);
    expect(el.querySelector('.twitch-banner')).toBeNull();
    await act(async () => { emit('__global__', 'twitch.status', { status: { state: 'expired' } }); });
    expect(el.querySelector('.twitch-banner')).not.toBeNull();
  });
  it('10 s ticker re-evaluates a threshold crossing', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      vi.setSystemTime(1_000_000);
      const data = body(st('connected'), es('reconnecting', 1_000_000 - 55_000));
      globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(data) }));
      el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
      await act(async () => { root.render(<Shell view="live" />); });
      expect(el.querySelector('.twitch-banner')).toBeNull();
      await act(async () => { vi.advanceTimersByTime(10_000); });
      expect(el.querySelector('.twitch-banner')).not.toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
