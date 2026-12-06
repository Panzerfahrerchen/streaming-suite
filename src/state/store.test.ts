import { describe, it, expect, beforeEach } from 'vitest';
import { setTree, setState, getSlice, getInstanceSlice } from './store.ts';

beforeEach(() => setTree({}));

describe('getSlice with dotted state events', () => {
  it('reads back what setState wrote at a dotted keyPath', () => {
    setState('starting', 'timer.config', { seconds: 5 }, false);
    expect(getSlice('starting', 'timer.config')).toEqual({ seconds: 5 });
  });
  it('still reads a legacy flat "timer.config" key', () => {
    setTree({ starting: { 'timer.config': { seconds: 9 } } });
    expect(getSlice('starting', 'timer.config')).toEqual({ seconds: 9 });
  });
  it('prefers the nested value over a stale flat one', () => {
    setTree({ starting: { 'timer.config': { seconds: 9 } } });
    setState('starting', 'timer.config', { seconds: 5 }, false);
    expect(getSlice('starting', 'timer.config')).toEqual({ seconds: 5 });
  });
  it('feeds panel edits into the instance slice', () => {
    setState('alert', 'alert.update', { headline: 'Hi', visible: true }, true);
    expect(getInstanceSlice('alert', { usable: 'alert' })).toMatchObject({ headline: 'Hi', visible: true });
  });
});

describe('setState key paths', () => {
  it('never writes through __proto__, constructor or prototype', () => {
    setTree({});
    setState('s', '__proto__.polluted', true, false);
    setState('__proto__', 'polluted', true, false);
    setState('s', 'constructor.prototype.polluted', true, false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
