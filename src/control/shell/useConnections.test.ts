import { describe, it, expect } from 'vitest';
import { deriveConnections, alertCount } from './useConnections.ts';

const obs = (state) => ({ state });
const chat = (state, channel = '') => ({ state, channel });
const tw = (state) => ({ state });

describe('deriveConnections', () => {
  it('maps a healthy setup to ok pills that link to their setup card', () => {
    const c = deriveConnections({ obs: obs('connected'), chat: chat('connected', 'foo'), twitch: tw('connected') });
    expect(c.obs).toEqual({ ok: true, label: 'Verbunden', to: '/control/setup/#obs' });
    expect(c.chat).toEqual({ ok: true, label: '#foo', to: '/control/setup/#chat' });
    expect(c.twitch).toEqual({ ok: true, label: 'Verbunden', to: '/control/setup/#twitch' });
  });
  it.each(['setup', 'disconnected', 'expired'])('twitch %s is not ok', (state) => {
    const c = deriveConnections({ obs: obs('offline'), chat: chat('offline'), twitch: tw(state) });
    expect(c.twitch.ok).toBe(false);
    expect(c.twitch.label).toBe('Nicht verbunden');
  });
  it('obs connecting/offline/error and chat offline/reconnecting are not ok', () => {
    for (const s of ['connecting', 'offline', 'error']) {
      expect(deriveConnections({ obs: obs(s), chat: chat('connected', 'x'), twitch: tw('connected') }).obs.ok).toBe(false);
    }
    const c = deriveConnections({ obs: obs('connected'), chat: chat('reconnecting', 'x'), twitch: tw('connected') });
    expect(c.chat.ok).toBe(false);
    expect(c.chat.label).toBe('Verbindet …');
    expect(deriveConnections({ obs: obs('connected'), chat: chat('offline'), twitch: tw('connected') }).chat.label).toBe('Offline');
  });
});

describe('alertCount', () => {
  it('counts enabled kinds, falling back to the defaults for kinds never saved', () => {
    expect(alertCount({ follow: { enabled: false } }, { follow: { enabled: true }, sub: { enabled: true } })).toBe(1);
  });
  it('is 0 without data', () => {
    expect(alertCount(undefined, undefined)).toBe(0);
  });
});
