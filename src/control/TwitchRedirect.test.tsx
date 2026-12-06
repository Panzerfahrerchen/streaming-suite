import { describe, it, expect } from 'vitest';
import { twitchRedirectTarget } from './TwitchRedirect.tsx';
import { hrefFor } from './routes.ts';

describe('twitchRedirectTarget', () => {
  it('sends a connected account to the alerts screen', () => {
    expect(twitchRedirectTarget({ state: 'connected' })).toBe('/control/alerts/');
  });
  it.each(['setup', 'disconnected', 'expired'])('sends %s to the Twitch setup card', (state) => {
    expect(twitchRedirectTarget({ state })).toBe('/control/setup/#twitch');
  });
});

describe('hrefFor', () => {
  it('builds trailing-slash urls', () => {
    expect(hrefFor('live')).toBe('/control/');
    expect(hrefFor('scene', 'starting')).toBe('/control/scenes/starting/');
    expect(hrefFor('alerts')).toBe('/control/alerts/');
    expect(hrefFor('commands')).toBe('/control/commands/');
    expect(hrefFor('setup')).toBe('/control/setup/');
  });
});
