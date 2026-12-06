import { describe, it, expect } from 'vitest';
import { nextVersion, isVersion } from './next-version.ts';

describe('nextVersion', () => {
  it.each([
    ['v0.1.0', 'patch', 'v0.1.1'],
    ['v0.1.9', 'patch', 'v0.1.10'],
    ['v0.1.5', 'minor', 'v0.2.0'],
    ['v0.9.5', 'major', 'v1.0.0'],
    ['v1.2.3', 'major', 'v2.0.0']
  ])('%s + %s = %s', (latest, bump, expected) => {
    expect(nextVersion(latest, bump)).toBe(expected);
  });

  it('starts from v0.0.0 when there is no tag yet', () => {
    expect(nextVersion('', 'patch')).toBe('v0.0.1');
    expect(nextVersion(null, 'minor')).toBe('v0.1.0');
  });

  it('rejects an unknown bump or a malformed latest tag', () => {
    expect(() => nextVersion('v0.1.0', 'huge')).toThrow(/bump/);
    expect(() => nextVersion('release-3', 'patch')).toThrow(/latest/);
    expect(() => nextVersion('v1.2', 'patch')).toThrow(/latest/);
  });
});

describe('isVersion', () => {
  it('accepts vX.Y.Z only', () => {
    expect(isVersion('v1.2.3')).toBe(true);
    for (const bad of ['1.2.3', 'v1.2', 'v1.2.3-rc1', 'v1.2.3 ', 'v1.2.3\n--target', '', 'main']) expect(isVersion(bad), bad).toBe(false);
  });
});
