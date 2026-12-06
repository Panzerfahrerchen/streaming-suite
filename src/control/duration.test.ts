import { describe, it, expect } from 'vitest';
import { parseCustomTime, parseDuration, formatDuration, splitDuration, fieldsToSeconds, durationFields, MAX_SECONDS } from './duration.ts';

describe('parseCustomTime', () => {
  it.each([['7:30', 450], ['12', 720], [' 7:30 ', 450], ['0:30', 30], ['999', 59940], ['1:05:00', 3900], ['24:00:00', 86400], ['0:00:01', 1]])('%s -> %s seconds', (text, secs) => {
    expect(parseCustomTime(text)).toBe(secs);
  });
  it.each(['0', '0:00', '', '5:60', '1000', 'a', '-3', '1:5', '1.5', '24:00:01', '25:00:00', '1:60:00', '1:00:60', '100:00:00', '1:2:3'])('rejects %j', (text) => {
    expect(parseCustomTime(text)).toBeNull();
  });
  it('never accepts more than the server does', () => {
    expect(MAX_SECONDS).toBe(86400);
  });
});

describe('parseDuration', () => {
  it('accepts the same grammar for the stored default duration', () => {
    expect(parseDuration('05:00')).toBe(300);
    expect(parseDuration('90')).toBe(5400);
    expect(parseDuration('x')).toBeNull();
  });
});

describe('formatDuration', () => {
  it('pads minutes and seconds', () => {
    expect(formatDuration(300)).toBe('05:00');
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(3599)).toBe('59:59');
  });
  it('shows hours from one hour on, so a long time stays readable', () => {
    expect(formatDuration(3600)).toBe('1:00:00');
    expect(formatDuration(3900)).toBe('1:05:00');
    expect(formatDuration(6000)).toBe('1:40:00');
    expect(formatDuration(86400)).toBe('24:00:00');
  });
  it('reads back through parseCustomTime, which the scene editor field relies on', () => {
    for (const s of [1, 59, 60, 300, 3599, 3600, 3900, 59940, 86400]) expect(parseCustomTime(formatDuration(s))).toBe(s);
  });
  it('treats negative and fractional seconds as whole non-negative ones', () => {
    expect(formatDuration(-5)).toBe('00:00');
    expect(formatDuration(59.9)).toBe('00:59');
  });
});

describe('splitDuration', () => {
  it('splits seconds into whole hours, minutes and seconds', () => {
    expect(splitDuration(3930)).toEqual({ h: 1, m: 5, s: 30 });
    expect(splitDuration(450)).toEqual({ h: 0, m: 7, s: 30 });
    expect(splitDuration(0)).toEqual({ h: 0, m: 0, s: 0 });
  });
});

describe('fieldsToSeconds', () => {
  it.each([
    [{ h: '1', m: '30', s: '' }, 5400], [{ h: '', m: '7', s: '30' }, 450], [{ h: '', m: '', s: '45' }, 45],
    [{ h: '0', m: '0', s: '1' }, 1], [{ h: '24', m: '', s: '' }, 86400], [{ m: '90' }, 5400], [{ s: '90' }, 90]
  ])('%j -> %s', (fields, secs) => {
    expect(fieldsToSeconds(fields)).toBe(secs);
  });
  it.each([
    [{}], [{ h: '', m: '', s: '' }], [{ h: '0', m: '0', s: '0' }], [{ h: '25' }], [{ h: '24', s: '1' }],
    [{ m: 'x' }], [{ m: '1.5' }], [{ m: '-3' }], [{ m: '123' }]
  ])('rejects %j', (fields) => {
    expect(fieldsToSeconds(fields)).toBeNull();
  });
});

describe('durationFields', () => {
  it('writes a stored duration as the three fields the panel shows', () => {
    expect(durationFields(450)).toEqual({ h: '', m: '07', s: '30' });
    expect(durationFields(5)).toEqual({ h: '', m: '', s: '05' });
    expect(durationFields(3900)).toEqual({ h: '1', m: '05', s: '00' });
    expect(durationFields(0)).toEqual({ h: '', m: '', s: '00' });
  });

  it('is read back by fieldsToSeconds', () => {
    for (const s of [1, 59, 60, 450, 3600, 5400, 86400]) expect(fieldsToSeconds(durationFields(s))).toBe(s);
  });
});
