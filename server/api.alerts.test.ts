import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { EventEmitter } from 'node:events';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

import { createFakeBackend } from './secrets/backends/fake.js';

type Api = typeof import('./api.js');

const SENTINEL = 'SENTINELTOKEN123';
const URL_WITH_TOKEN = `https://streamlabs.com/alert-box/v3/${SENTINEL}?donations=1`;

interface Reply { status: number; headers: Record<string, string>; raw: string }

let dir: string;
let api: Api;
let sse: string[];
let logged: string[];

// api.ts keeps module-level state (state.json cache, secrets singleton), so every test gets a fresh copy.
async function load(backend = createFakeBackend()): Promise<Api> {
  process.env.STREAM_TOOL_ROOT = dir;
  vi.resetModules();
  const a = (await import('./api.js')) as Api;
  a.getSecrets(backend); // an in-memory fake keystore: these tests never touch a real one
  return a;
}

// default: the panel's own same-origin JSON fetch from the local machine
function call(method: string, url: string, body?: unknown, headers?: IncomingHttpHeaders): Promise<Reply> {
  return new Promise((resolve) => {
    const req = new EventEmitter() as unknown as IncomingMessage; // the fields the routes read, set below
    req.url = url;
    req.method = method;
    req.headers = headers || (method === 'POST'
      ? { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'application/json' }
      : { host: 'localhost:4000' });
    Object.defineProperty(req, 'socket', { value: { remoteAddress: '127.0.0.1' } });
    const out: Reply = { status: 0, headers: {}, raw: '' };
    const res = {
      writeHead(s: number, h?: Record<string, string>) { out.status = s; out.headers = h || {}; return res; },
      end(b?: string) { out.raw = b || ''; resolve(out); return res; },
    } as unknown as ServerResponse; // only writeHead and end are used
    expect(api.route(req, res)).toBe(true);
    if (body !== undefined) req.emit('data', JSON.stringify(body));
    req.emit('end');
  });
}

function filesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((e) => {
    const p = join(root, e.name);
    return e.isDirectory() ? filesUnder(p) : [p];
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'api-alerts-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), '{}');
  mkdirSync(join(dir, 'local'), { recursive: true });
  writeFileSync(join(dir, 'local', 'state.json'), '{}');
  logged = [];
  const capture = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, m).mockImplementation(capture);
  api = await load();
  sse = [];
  api.sseClients.add({ write: (s: string) => { sse.push(s); return true; } } as unknown as ServerResponse); // only write is used
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('alert embed API', () => {
  it('save, then GET reports the slot and /api/state holds only the flags', async () => {
    const r = await call('POST', '/api/alerts/embed', { slot: 'donation', url: 'https://streamlabs.com/alert-box/v3/ABC?donations=1' });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.raw)).toEqual({ ok: true });

    const info = JSON.parse((await call('GET', '/api/alerts/embed')).raw);
    expect(info.donation).toEqual({ set: true, host: 'streamlabs.com' });
    expect(info.full).toEqual({ set: false, host: null });

    const st = JSON.parse((await call('GET', '/api/state')).raw);
    expect(st.__global__.alertEmbed).toEqual({ donation: true, full: false, rev: 1 });
  });

  it('the token never leaves the secrets store except as the frame Location', async () => {
    const saved = await call('POST', '/api/alerts/embed', { slot: 'donation', url: URL_WITH_TOKEN });
    expect(saved.status).toBe(200);
    expect(saved.raw).not.toContain(SENTINEL);

    expect(sse.length).toBeGreaterThan(0);
    for (const m of sse) expect(m).not.toContain(SENTINEL);

    const st = await call('GET', '/api/state');
    expect(st.raw).toContain('alertEmbed');
    expect(st.raw).not.toContain(SENTINEL);
    const info = await call('GET', '/api/alerts/embed');
    expect(info.raw).not.toContain(SENTINEL);

    const secretsFile = join(dir, 'local', 'secrets.json');
    const files = filesUnder(dir);
    expect(files).toContain(secretsFile);
    for (const f of files) {
      if (f === secretsFile) continue;
      expect(readFileSync(f, 'utf8'), relative(dir, f)).not.toContain(SENTINEL);
    }

    const frame = await call('GET', '/api/alerts/embed/donation/frame?rev=1');
    expect(frame.status).toBe(302);
    expect(frame.headers.Location).toBe(URL_WITH_TOKEN);
    expect(frame.raw).not.toContain(SENTINEL);
    const { Location: _location, ...otherHeaders } = frame.headers;
    expect(JSON.stringify(otherHeaders)).not.toContain(SENTINEL);

    expect(logged.join('\n')).not.toContain(SENTINEL);
  });
});

describe('alert embed flags at server start', () => {
  it('re-derives the flags from the store after state.json was reset, silently', async () => {
    const backend = createFakeBackend(); // the same keystore across both "server starts"
    api = await load(backend);
    expect((await call('POST', '/api/alerts/embed', { slot: 'full', url: URL_WITH_TOKEN })).status).toBe(200);

    writeFileSync(join(dir, 'local', 'state.json'), '{}'); // state reset, secrets.json kept
    api = await load(backend);
    expect(JSON.parse((await call('GET', '/api/state')).raw).__global__?.alertEmbed).toBeUndefined();
    logged = [];
    api.startAlertEmbed();
    const flags = JSON.parse((await call('GET', '/api/state')).raw).__global__.alertEmbed;
    expect(flags).toEqual({ donation: false, full: true, rev: 1 });
    expect(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).not.toContain(SENTINEL);
    expect(logged).toEqual([]);

    api.startAlertEmbed(); // already in sync: no second write, rev stays
    expect(JSON.parse((await call('GET', '/api/state')).raw).__global__.alertEmbed.rev).toBe(1);
  });
});
