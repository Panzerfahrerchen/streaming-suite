import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { listSounds, resolveSound } from './sounds.js';
let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sounds-'));
  const dir = join(root, 'public', 'brand', 'sounds');
  mkdirSync(dir, { recursive: true });
  for (const f of ['ding.mp3', 'Horn.WAV', 'a.ogg', 'b.m4a', 'notes.txt', '.gitkeep']) writeFileSync(join(dir, f), 'x');
  mkdirSync(join(dir, 'sub.mp3')); // a directory that looks like a sound
  writeFileSync(join(root, 'secret.mp3'), 'SECRET');
});

describe('listSounds', () => {
  it('lists audio files only, sorted, files only', () => {
    expect(listSounds(root)).toEqual(['Horn.WAV', 'a.ogg', 'b.m4a', 'ding.mp3']);
  });
  it('returns [] when the folder is missing', () => {
    expect(listSounds(mkdtempSync(join(tmpdir(), 'nosounds-')))).toEqual([]);
  });
});

describe('resolveSound', () => {
  it('resolves a plain file name to its path', () => {
    expect(resolveSound(root, 'ding.mp3')).toBe(join(root, 'public', 'brand', 'sounds', 'ding.mp3'));
    expect(resolveSound(root, 'Horn.WAV')).toBe(join(root, 'public', 'brand', 'sounds', 'Horn.WAV'));
  });
  it.each(['../../../secret.mp3', '..%2Fsecret.mp3', 'sub/../ding.mp3', '/etc/passwd', 'a\\b.mp3', '', 'ding.mp3\0.txt', 'notes.txt', 'missing.mp3', 'sub.mp3', '.', '..'])(
    'refuses %j', (name) => { expect(resolveSound(root, name)).toBeNull(); });
  it('refuses a symlink that points outside the sounds folder', () => {
    symlinkSync(join(root, 'secret.mp3'), join(root, 'public', 'brand', 'sounds', 'link.mp3'));
    expect(resolveSound(root, 'link.mp3')).toBeNull();
  });
});
