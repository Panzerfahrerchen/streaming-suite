import { describe, it, expect } from 'vitest';
import { gateTarget } from './gate.ts';

describe('gateTarget', () => {
  it('sends a fresh install to the wizard', () => {
    expect(gateTarget({ completed: false, started: false, configured: false })).toBe('/control/wizard/');
  });
  it('lets a configured install without a record through', () => {
    expect(gateTarget({ completed: false, started: false, configured: true })).toBeNull();
  });
  it('sends a started but unfinished wizard back, even when configured', () => {
    expect(gateTarget({ completed: false, started: true, configured: true })).toBe('/control/wizard/');
  });
  it('lets a completed setup through', () => {
    expect(gateTarget({ completed: true, started: true, configured: false })).toBeNull();
  });
  it('sends a configured install with an older version to the update check', () => {
    expect(gateTarget({ completed: false, started: false, configured: true, version: '2', lastVersion: '1' })).toBe('/control/update/');
    expect(gateTarget({ completed: true, started: true, configured: true, version: '2', lastVersion: '1' })).toBe('/control/update/');
    expect(gateTarget({ completed: true, started: true, configured: true, version: '2', lastVersion: null })).toBe('/control/update/');
  });
  it('lets a configured install on the current version through', () => {
    expect(gateTarget({ completed: true, started: true, configured: true, version: '2', lastVersion: '2' })).toBeNull();
  });
  it('sends an unconfigured, unfinished install to the wizard first', () => {
    expect(gateTarget({ completed: false, started: false, configured: false, version: '2', lastVersion: '1' })).toBe('/control/wizard/');
  });
});
