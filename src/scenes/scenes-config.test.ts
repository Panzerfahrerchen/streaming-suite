import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LAYOUTS } from './layouts/index.ts';

const scenes = JSON.parse(readFileSync(fileURLToPath(new URL('../../config/scenes.json', import.meta.url)), 'utf8'));
const usablesOf = (s) => s.usables.map((u) => (u instanceof Object ? u.usable : u));

describe('scenes.json', () => {
  it('lists a timer only on the starting scene (the only layout that renders one)', () => {
    const withTimer = Object.keys(scenes).filter((id) => usablesOf(scenes[id]).includes('timer'));
    expect(withTimer).toEqual(['starting']);
  });
  it('has no standalone timer scene', () => {
    expect(scenes.timer).toBeUndefined();
  });
  it('only references layouts that exist', () => {
    for (const s of Object.values(scenes)) if (s.layout) expect(LAYOUTS[s.layout]).toBeDefined();
  });
  it('has a standalone chat scene with no per-scene usables (chat settings are global)', () => {
    expect(scenes.chat).toMatchObject({ layout: 'chat', usables: [] });
  });
});
