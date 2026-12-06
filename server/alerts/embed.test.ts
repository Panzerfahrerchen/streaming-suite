import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

import type { Global } from '../../shared/types.js';
import { createSecrets, type Secrets } from '../secrets/index.js';
import { createFakeBackend } from '../secrets/backends/fake.js';
import { createAlertEmbed, parseEmbedUrl } from './embed.js';

const SAVED = 'https://streamlabs.com/alert-box/v3/ABC?donations=1&x=y#frag';

// Same body parser as api.ts.
function collectBody(req: IncomingMessage, cb: (err: Error | null, body?: unknown) => void): void {
  let body = '';
  req.on('data', (c: Buffer | string) => { body += c; });
  req.on('end', () => {
    try { cb(null, body ? JSON.parse(body) : {}); } catch (e) { cb(e as Error); }
  });
}

interface Reply { status: number; headers: Record<string, string>; body: unknown; raw: string }
interface SetStateCall { scene: string; keyPath: string; value: unknown }

let root: string;
let secrets: Secrets;
let globals: Global;
let setCalls: SetStateCall[];
let logs: string[];

function makeSecrets(deny = false): Secrets {
  const s = createSecrets({ root, backend: createFakeBackend({ key: crypto.randomBytes(32), deny }), log: () => {} });
  s.init();
  return s;
}
function make(s: Secrets = secrets) {
  return createAlertEmbed({
    secrets: s,
    getGlobals: () => globals,
    setState: (scene, keyPath, value) => {
      setCalls.push({ scene, keyPath, value });
      if (scene === '__global__' && keyPath === 'alertEmbed') globals = { ...globals, alertEmbed: value as Global['alertEmbed'] };
    },
    collectBody,
    log: (m) => logs.push(m),
  });
}

const LOCAL_POST: IncomingHttpHeaders = { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'application/json' };
const LOCAL_GET: IncomingHttpHeaders = { host: 'localhost:4000' };

function call(embed: ReturnType<typeof make>, method: string, url: string, body?: unknown, headers?: IncomingHttpHeaders): Promise<Reply> {
  return new Promise((resolve) => {
    const req = new EventEmitter() as unknown as IncomingMessage; // the fields the route reads, set below
    req.url = url;
    req.method = method;
    req.headers = headers || (method === 'POST' ? LOCAL_POST : LOCAL_GET);
    Object.defineProperty(req, 'socket', { value: { remoteAddress: '127.0.0.1' } });
    const out: Reply = { status: 0, headers: {}, body: null, raw: '' };
    const res = {
      writeHead(s: number, h?: Record<string, string>) { out.status = s; out.headers = h || {}; return res; },
      end(b?: string) {
        out.raw = b || '';
        out.body = b && /json/.test(out.headers['Content-Type'] || '') ? JSON.parse(b) : null;
        resolve(out);
        return res;
      },
    } as unknown as ServerResponse; // only writeHead and end are used
    expect(embed.route(req, res, new URL(url, 'http://localhost'))).toBe(true);
    if (body !== undefined) req.emit('data', JSON.stringify(body));
    req.emit('end');
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'embed-'));
  secrets = makeSecrets();
  globals = {};
  setCalls = [];
  logs = [];
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

describe('parseEmbedUrl', () => {
  it('returns the trimmed URL, also when wrapped in double quotes', () => {
    expect(parseEmbedUrl('  https://streamlabs.com/alert-box/v3/ABC?donations=1  ')).toBe('https://streamlabs.com/alert-box/v3/ABC?donations=1');
    expect(parseEmbedUrl('"https://streamlabs.com/alert-box/v3/ABC?donations=1"')).toBe('https://streamlabs.com/alert-box/v3/ABC?donations=1');
    expect(parseEmbedUrl('  "https://streamlabs.com/alert-box/v3/ABC?donations=1"  ')).toBe('https://streamlabs.com/alert-box/v3/ABC?donations=1');
  });
  it('accepts StreamElements and subdomains', () => {
    expect(parseEmbedUrl('https://overlay.streamelements.com/x')).toBe('https://overlay.streamelements.com/x');
    expect(parseEmbedUrl('https://streamelements.com/x')).toBe('https://streamelements.com/x');
  });
  it('refuses anything else', () => {
    for (const bad of [
      'http://streamlabs.com/x',
      'https://evil.example/x',
      'https://streamlabs.com.evil.example/x',
      'https://evilstreamlabs.com/x',
      'https://user:pw@streamlabs.com/x',
      'https://user@streamlabs.com/x',
      '',
      '   ',
      'not a url',
      'https://streamlabs.com/x\r\nSet-Cookie: a=b',
      'https://streamlabs.com/a b',
    ]) expect(parseEmbedUrl(bad), bad).toBeNull();
    expect(parseEmbedUrl(42)).toBeNull();
    expect(parseEmbedUrl(null)).toBeNull();
    expect(parseEmbedUrl({ url: 'https://streamlabs.com/x' })).toBeNull();
  });
  it('refuses a URL longer than 2048 characters', () => {
    const base = 'https://streamlabs.com/';
    expect(parseEmbedUrl(base + 'a'.repeat(2048 - base.length))).not.toBeNull();
    expect(parseEmbedUrl(base + 'a'.repeat(2049 - base.length))).toBeNull();
  });
});

describe('alert embed routes', () => {
  it('info() before any save: nothing set, no host', () => {
    expect(make().info()).toEqual({
      donation: { set: false, host: null },
      full: { set: false, host: null },
      secrets: { state: 'ready', backend: 'fake' },
    });
  });

  it('save stores the URL, reports only flags and hostname, and writes alertEmbed', async () => {
    const embed = make();
    const r = await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(secrets.get('alerts.donationUrl')).toBe(SAVED);
    expect(embed.info()).toEqual({
      donation: { set: true, host: 'streamlabs.com' },
      full: { set: false, host: null },
      secrets: { state: 'ready', backend: 'fake' },
    });
    expect(setCalls).toEqual([{ scene: '__global__', keyPath: 'alertEmbed', value: { donation: true, full: false, rev: 1 } }]);

    const g = await call(embed, 'GET', '/api/alerts/embed');
    expect(g.status).toBe(200);
    expect(g.body).toEqual(embed.info());
    expect(JSON.stringify(g.body)).not.toContain('ABC');
    expect(logs.join('\n')).not.toContain('ABC');
  });

  it('the full slot uses its own secret', async () => {
    const embed = make();
    await call(embed, 'POST', '/api/alerts/embed', { slot: 'full', url: 'https://overlay.streamelements.com/widget/XYZ' });
    expect(secrets.get('alerts.fullUrl')).toBe('https://overlay.streamelements.com/widget/XYZ');
    expect(secrets.get('alerts.donationUrl')).toBeUndefined();
    expect(embed.info().full).toEqual({ set: true, host: 'overlay.streamelements.com' });
  });

  it('frame: 404 before saving, 302 to the exact URL after, 404 after remove', async () => {
    const embed = make();
    const before = await call(embed, 'GET', '/api/alerts/embed/donation/frame?rev=0');
    expect(before.status).toBe(404);

    await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED });
    const r = await call(embed, 'GET', '/api/alerts/embed/donation/frame?rev=1');
    expect(r.status).toBe(302);
    expect(r.headers.Location).toBe(SAVED);
    expect(r.headers['Referrer-Policy']).toBe('no-referrer');
    expect(r.headers['Cache-Control']).toBe('no-store');
    expect(r.body).toBeNull();

    expect((await call(embed, 'GET', '/api/alerts/embed/full/frame')).status).toBe(404);

    await call(embed, 'POST', '/api/alerts/embed/remove', { slot: 'donation' });
    expect((await call(embed, 'GET', '/api/alerts/embed/donation/frame?rev=2')).status).toBe(404);
  });

  it('remove clears the secret, sets the flag false and bumps rev', async () => {
    const embed = make();
    await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED });
    await call(embed, 'POST', '/api/alerts/embed', { slot: 'full', url: 'https://streamlabs.com/alert-box/v3/FULL' });
    const r = await call(embed, 'POST', '/api/alerts/embed/remove', { slot: 'donation' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(secrets.get('alerts.donationUrl')).toBeUndefined();
    expect(setCalls.map((c) => c.value)).toEqual([
      { donation: true, full: false, rev: 1 },
      { donation: true, full: true, rev: 2 },
      { donation: false, full: true, rev: 3 },
    ]);
    expect(embed.info().donation).toEqual({ set: false, host: null });
  });

  it('rev continues from the stored value', async () => {
    globals = { alertEmbed: { donation: false, full: false, rev: 7 } };
    await call(make(), 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED });
    expect(setCalls[0]?.value).toEqual({ donation: true, full: false, rev: 8 });
  });

  it('400 for a bad slot or URL, nothing stored', async () => {
    const embed = make();
    const badSlot = await call(embed, 'POST', '/api/alerts/embed', { slot: 'x', url: SAVED });
    expect(badSlot.status).toBe(400);
    expect(badSlot.body).toEqual({ error: expect.any(String) });
    const badUrl = await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: 'https://evil.example/x' });
    expect(badUrl.status).toBe(400);
    expect(JSON.stringify(badUrl.body)).not.toContain('evil');
    expect((await call(embed, 'POST', '/api/alerts/embed/remove', { slot: 'x' })).status).toBe(400);
    expect((await call(embed, 'GET', '/api/alerts/embed/x/frame')).status).toBe(400);
    expect(setCalls).toEqual([]);
    expect(secrets.get('alerts.donationUrl')).toBeUndefined();
  });

  it('503 when the secrets store refuses the write', async () => {
    const embed = make(makeSecrets(true));
    const r = await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED });
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: 'secrets unavailable' });
    const rm = await call(embed, 'POST', '/api/alerts/embed/remove', { slot: 'donation' });
    expect(rm.status).toBe(503);
    expect(setCalls).toEqual([]);
    expect((await call(embed, 'GET', '/api/alerts/embed/donation/frame')).status).toBe(404);
  });

  it('accepts a URL pasted with a surrounding newline and tab, and with single quotes', () => {
    const url = 'https://streamlabs.com/alert-box/v3/ABC?donations=1';
    expect(parseEmbedUrl('\n\t' + url + '\n')).toBe(url);
    expect(parseEmbedUrl("'" + url + "'")).toBe(url);
    expect(parseEmbedUrl("' " + url + " '")).toBe(url);
    expect(parseEmbedUrl("'" + url)).toBeNull();
  });

  it('403 on GET /api/alerts/embed for a foreign Origin or Host; same-origin still works', async () => {
    const embed = make();
    expect((await call(embed, 'GET', '/api/alerts/embed', undefined, { host: 'localhost:4000', origin: 'http://evil.example' })).status).toBe(403);
    expect((await call(embed, 'GET', '/api/alerts/embed', undefined, { host: 'evil.example:4000' })).status).toBe(403);
    expect((await call(embed, 'GET', '/api/alerts/embed', undefined, LOCAL_GET)).status).toBe(200);
    expect((await call(embed, 'GET', '/api/alerts/embed', undefined, { host: 'localhost:4000', origin: 'http://localhost:4000' })).status).toBe(200);
  });

  it('500 with a fixed error and no URL when publishing throws after the write', async () => {
    const boom = createAlertEmbed({
      secrets,
      getGlobals: () => globals,
      setState: () => { throw new Error('boom ' + SAVED); },
      collectBody,
      log: (m) => logs.push(m),
    });
    for (const [path, body] of [['/api/alerts/embed', { slot: 'donation', url: SAVED }], ['/api/alerts/embed/remove', { slot: 'donation' }]] as const) {
      const r = await call(boom, 'POST', path, body);
      expect(r.status).toBe(500);
      expect(r.body).toEqual({ error: 'internal' });
      expect(JSON.stringify(r.body) + logs.join('\n')).not.toContain('streamlabs');
    }
  });

  it('403 for a foreign Origin or a non-loopback Host, on POST and on the frame GET', async () => {
    const embed = make();
    await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED });
    setCalls = [];
    const foreign = { ...LOCAL_POST, origin: 'http://evil.example' };
    const remoteHost = { ...LOCAL_POST, host: 'evil.example:4000', origin: 'http://evil.example:4000' };
    for (const h of [foreign, remoteHost]) {
      expect((await call(embed, 'POST', '/api/alerts/embed', { slot: 'donation', url: SAVED }, h)).status).toBe(403);
      expect((await call(embed, 'POST', '/api/alerts/embed/remove', { slot: 'donation' }, h)).status).toBe(403);
    }
    const frameForeign = await call(embed, 'GET', '/api/alerts/embed/donation/frame', undefined, { host: 'localhost:4000', origin: 'http://evil.example' });
    expect(frameForeign.status).toBe(403);
    expect(frameForeign.headers.Location).toBeUndefined();
    const frameRemote = await call(embed, 'GET', '/api/alerts/embed/donation/frame', undefined, { host: 'evil.example:4000' });
    expect(frameRemote.status).toBe(403);
    expect(frameRemote.headers.Location).toBeUndefined();
    expect(setCalls).toEqual([]);
    expect(secrets.get('alerts.donationUrl')).toBe(SAVED);
  });

  it('frame: every non-redirect answer is an empty transparent page, never JSON text on stream', async () => {
    const embed = make();
    const isBlank = (r: Reply, status: number) => {
      expect(r.status).toBe(status);
      expect(r.headers['Content-Type']).toMatch(/^text\/html/);
      expect(r.headers['Cache-Control']).toBe('no-store');
      expect(r.headers.Location).toBeUndefined();
      expect(r.raw).toMatch(/^<!doctype html>/i);
      expect(r.raw).toContain('transparent');
      expect(r.raw).not.toMatch(/error|saved|slot|forbidden/i);
    };
    isBlank(await call(embed, 'GET', '/api/alerts/embed/donation/frame?rev=0'), 404);
    isBlank(await call(embed, 'GET', '/api/alerts/embed/nope/frame'), 400);
    isBlank(await call(embed, 'GET', '/api/alerts/embed/donation/frame', undefined, { host: 'evil.example:4000' }), 403);
    isBlank(await call(embed, 'GET', '/api/alerts/embed/donation/frame', undefined, { host: 'localhost:4000', origin: 'http://evil.example' }), 403);
    // the JSON API keeps its JSON errors
    const api = await call(embed, 'GET', '/api/alerts/embed', undefined, { host: 'evil.example:4000' });
    expect(api.status).toBe(403);
    expect(api.headers['Content-Type']).toBe('application/json');
    expect(api.body).toHaveProperty('error');
  });

  it('frame: a saved URL in an unavailable store answers the empty page, not an error text', async () => {
    const locked = makeSecrets(true);
    const r = await call(make(locked), 'GET', '/api/alerts/embed/full/frame');
    expect(r.status).toBe(404);
    expect(r.headers['Content-Type']).toMatch(/^text\/html/);
    expect(r.raw).not.toContain('error');
  });

  it('does not handle other paths', () => {
    const req = new EventEmitter() as unknown as IncomingMessage;
    req.method = 'GET';
    req.headers = LOCAL_GET;
    expect(make().route(req, {} as ServerResponse, new URL('/api/alerts/embedx', 'http://localhost'))).toBe(false);
  });
});

describe('reconcile at start', () => {
  it('writes the flags from the store when state.json lost them, bumping rev', () => {
    secrets.set('alerts.fullUrl', SAVED);
    globals = {};
    make().reconcile();
    expect(setCalls).toEqual([{ scene: '__global__', keyPath: 'alertEmbed', value: { donation: false, full: true, rev: 1 } }]);
    expect(logs).toEqual([]);
    expect(JSON.stringify(setCalls)).not.toContain('ABC');
  });

  it('clears a flag whose secret is gone and continues rev', () => {
    globals = { alertEmbed: { donation: true, full: false, rev: 4 } };
    make().reconcile();
    expect(setCalls).toEqual([{ scene: '__global__', keyPath: 'alertEmbed', value: { donation: false, full: false, rev: 5 } }]);
  });

  it('writes nothing when the flags already match', () => {
    secrets.set('alerts.donationUrl', SAVED);
    globals = { alertEmbed: { donation: true, full: false, rev: 2 } };
    make().reconcile();
    expect(setCalls).toEqual([]);
  });

  it('writes nothing when nothing is stored and no flags exist', () => {
    make().reconcile();
    expect(setCalls).toEqual([]);
  });

  it('leaves the flags alone while the store is unavailable', () => {
    globals = { alertEmbed: { donation: true, full: true, rev: 3 } };
    make(makeSecrets(true)).reconcile();
    expect(setCalls).toEqual([]);
  });

  it('never throws and logs only a code when writing the flags fails', () => {
    secrets.set('alerts.fullUrl', SAVED);
    const embed = createAlertEmbed({
      secrets, getGlobals: () => ({}), collectBody, log: (m) => logs.push(m),
      setState: () => { throw new Error(SAVED); },
    });
    expect(() => embed.reconcile()).not.toThrow();
    expect(logs.join('\n')).not.toContain('ABC');
    expect(logs.length).toBe(1);
  });
});
