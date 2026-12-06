import { describe, it, expect } from 'vitest';
import { match } from './index.tsx';

describe('router match', () => {
  it('matches the old Twitch page with and without trailing slash (it redirects)', () => {
    expect(match('/control/twitch')).toEqual({ name: 'controlTwitch', params: {} });
    expect(match('/control/twitch/')).toEqual({ name: 'controlTwitch', params: {} });
  });
  it('matches the live screen', () => {
    expect(match('/control/')).toEqual({ name: 'control', params: { view: 'live' } });
    expect(match('/control')).toEqual({ name: 'control', params: { view: 'live' } });
  });
  it('matches a scene editor with its id', () => {
    expect(match('/control/scenes/just-chatting/')).toEqual({ name: 'control', params: { view: 'scene', id: 'just-chatting' } });
  });
  it('matches alerts, commands and setup', () => {
    expect(match('/control/alerts')).toEqual({ name: 'control', params: { view: 'alerts' } });
    expect(match('/control/commands/')).toEqual({ name: 'control', params: { view: 'commands' } });
    expect(match('/control/setup/')).toEqual({ name: 'control', params: { view: 'setup' } });
  });
  it('matches the Einrichtung sub pages with and without trailing slash', () => {
    for (const v of ['look', 'stinger']) {
      expect(match('/control/setup/' + v + '/')).toEqual({ name: 'control', params: { view: v } });
      expect(match('/control/setup/' + v)).toEqual({ name: 'control', params: { view: v } });
    }
  });
  it('does not match unknown control paths', () => {
    expect(match('/control/nope')).toEqual({ name: 'notfound', params: {} });
  });
  it('matches the wizard start and its steps', () => {
    expect(match('/control/wizard')).toEqual({ name: 'wizard', params: { step: 'start' } });
    expect(match('/control/wizard/')).toEqual({ name: 'wizard', params: { step: 'start' } });
    for (const step of ['twitch', 'obs', 'look', 'alerts', 'done']) expect(match(`/control/wizard/${step}/`)).toEqual({ name: 'wizard', params: { step } });
    expect(match('/control/wizard/nope')).toEqual({ name: 'notfound', params: {} });
  });
  it('matches the update check with and without trailing slash', () => {
    expect(match('/control/update')).toEqual({ name: 'update', params: {} });
    expect(match('/control/update/')).toEqual({ name: 'update', params: {} });
  });
});
