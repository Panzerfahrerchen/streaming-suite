import { describe, it, expect } from 'vitest';
import { summarize } from './summary.ts';

const rows = (t, o, c) => ({ twitch: { status: t }, obs: { status: o }, camera: { status: c } });

describe('summarize', () => {
  it('is all ok without problems', () => {
    expect(summarize(rows('ok', 'ok', 'ok'))).toEqual({ problems: [], count: 0, blocking: false, allOk: true });
  });
  it('does not block on a Twitch-only problem', () => {
    expect(summarize(rows('problem', 'ok', 'ok'))).toEqual({ problems: ['twitch'], count: 1, blocking: false, allOk: false });
  });
  it('blocks on a camera problem', () => {
    expect(summarize(rows('ok', 'ok', 'problem'))).toEqual({ problems: ['camera'], count: 1, blocking: true, allOk: false });
  });
  it('blocks on an OBS problem and lists all problems', () => {
    const s = summarize(rows('problem', 'problem', 'problem'));
    expect(s.problems).toEqual(['twitch', 'obs', 'camera']);
    expect(s.count).toBe(3);
    expect(s.blocking).toBe(true);
  });
  it('treats a failed fetch as could not check, never as all fine', () => {
    expect(summarize(null)).toEqual({ problems: [], count: 0, blocking: false, allOk: false });
  });
});
