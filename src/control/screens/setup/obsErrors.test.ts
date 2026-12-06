import { describe, it, expect } from 'vitest';
import { obsErrorText } from './obsErrors.ts';

describe('obsErrorText', () => {
  it('maps not-configured and check-failed to German', () => {
    expect(obsErrorText('OBS not configured')).toBe('OBS ist noch nicht eingerichtet');
    expect(obsErrorText('OBS check failed')).toBe('Die OBS-Prüfung ist fehlgeschlagen');
  });
  it('maps the auth-off error to German', () => {
    expect(obsErrorText('OBS authentication is off')).toBe('In OBS ist die Authentifizierung aus. Schalte sie in den WebSocket-Servereinstellungen ein, damit nicht jeder OBS steuern kann.');
  });
});
