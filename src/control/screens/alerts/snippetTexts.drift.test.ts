import { describe, it, expect } from 'vitest';
import { DEFAULT_COPY } from '../../../../server/twitch/alertMap.js';
import { ALERT_KINDS } from '../../alertKinds.ts';
import { DEFAULT_ALERT_TEXTS } from './snippetTexts.ts';

describe('DEFAULT_ALERT_TEXTS', () => {
  it('match the server DEFAULT_COPY (label and note) for every kind', () => {
    for (const [kind] of ALERT_KINDS) {
      expect(DEFAULT_ALERT_TEXTS[kind], kind).toEqual({ label: DEFAULT_COPY[kind].label, note: DEFAULT_COPY[kind].note });
    }
  });
});
