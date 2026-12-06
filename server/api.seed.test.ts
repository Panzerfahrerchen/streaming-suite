import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const example = JSON.parse(readFileSync(new URL('../config/state.example.json', import.meta.url), 'utf8'));
let dir;

// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

async function load() {
  process.env.STREAM_TOOL_ROOT = dir;
  return (await freshApi('./api.js'));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'api-seed-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), '{}');
});

describe('state.json seeding', () => {
  it('derives a missing state.json from state.example.json', async () => {
    await load();
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'))).toEqual(example);
  });

  it('seeds the global defaults the panel relies on', () => {
    expect(example.__global__.resolution).toEqual({ label: '1080p', width: 1920, height: 1080 });
  });

  it('never overwrites an existing state.json', async () => {
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ __global__: { mainColor: '#A994E0' } }));
    await load();
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'))).toEqual({ __global__: { mainColor: '#A994E0' } });
  });

  it('moves a state.json from the old root location into local/ once, keeping its content', async () => {
    writeFileSync(join(dir, 'state.json'), JSON.stringify({ __global__: { mainColor: '#A994E0' } }));
    await load();
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'))).toEqual({ __global__: { mainColor: '#A994E0' } });
    expect(existsSync(join(dir, 'state.json'))).toBe(false);
  });

  it('leaves the old root state.json alone when local/state.json already exists', async () => {
    mkdirSync(join(dir, 'local'), { recursive: true });
    writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ __global__: { accent: 'new' } }));
    writeFileSync(join(dir, 'state.json'), JSON.stringify({ __global__: { accent: 'old' } }));
    await load();
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).__global__.accent).toBe('new');
    expect(existsSync(join(dir, 'state.json'))).toBe(true);
  });

  it('falls back to the minimal global block when the example file is missing', async () => {
    process.env.STREAM_TOOL_STATE_EXAMPLE = join(dir, 'nope.json');
    try {
      await load();
      expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).__global__.resolution.label).toBe('1080p');
    } finally { delete process.env.STREAM_TOOL_STATE_EXAMPLE; }
  });

  it('keeps the seeded state independent of the example file (a write does not touch it)', async () => {
    const api = await load();
    api.setState('__global__', 'mainColor', '#A994E0');
    expect(existsSync(join(dir, 'local', 'state.json'))).toBe(true);
    expect(JSON.parse(readFileSync(new URL('../config/state.example.json', import.meta.url), 'utf8'))).toEqual(example);
  });
});
