import type { IncomingMessage, ServerResponse } from 'http';
import type { AlertEmbedFlags, AlertEmbedInfo, EmbedSlot, EmbedSlotInfo, Global } from '../../shared/types.js';
import { errorCode } from '../errors.js';
import type { CollectBody } from '../http.js';
import { guard, originGuard } from '../guard.js';
import { SecretsUnavailableError, type SecretName, type Secrets } from '../secrets/index.js';

// A pasted Streamlabs / StreamElements alert box URL carries the account's widget token, so it is a secret:
// it lives only in the encrypted store. The state holds flags (AlertEmbedFlags), the API reports the hostname,
// and the frame route is the one place the URL leaves the store, as the Location of a redirect for the local
// browser source that renders it. Nothing here logs or returns the URL.

const SLOTS: Record<EmbedSlot, SecretName> = { donation: 'alerts.donationUrl', full: 'alerts.fullUrl' };
const DOMAINS = ['streamlabs.com', 'streamelements.com'];
const MAX_LENGTH = 2048;
const BASE = '/api/alerts/embed';
const FRAME = /^\/api\/alerts\/embed\/([^/]+)\/frame$/;

const isSlot = (s: unknown): s is EmbedSlot => s === 'donation' || s === 'full';

// The trimmed URL (one surrounding pair of quotes dropped) when it is an https link on an accepted domain or a
// subdomain of one, without credentials and at most 2048 characters; otherwise null. Only printable ASCII
// is accepted, because the string goes verbatim into a Location header.
function parseEmbedUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) s = s.slice(1, -1).trim();
  if (!s || s.length > MAX_LENGTH || !/^[\x21-\x7e]+$/.test(s)) return null;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '') return null;
  const host = u.hostname;
  if (!DOMAINS.some((d) => host === d || host.endsWith('.' + d))) return null;
  return s;
}

export interface CreateAlertEmbedOptions {
  secrets: Secrets;
  getGlobals: () => Global;
  setState: (scene: string, keyPath: string, value: unknown) => unknown;
  collectBody: CollectBody;
  log?: (message: string) => void;
}

export interface AlertEmbed {
  route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean;
  info(): AlertEmbedInfo;
  reconcile(): void;
}

function json(res: ServerResponse, status: number, obj: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

// The frame route is loaded by the scene's iframe, so whatever it answers renders on stream. Every answer
// except the redirect is this empty transparent page; the status code still tells what went wrong.
const BLANK = '<!doctype html><title></title><style>html,body{background:transparent;margin:0}</style>';
function blank(res: ServerResponse, status: number): void {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(BLANK);
}

function createAlertEmbed({ secrets, getGlobals, setState, collectBody, log = console.log }: CreateAlertEmbedOptions): AlertEmbed {
  const stored = (slot: EmbedSlot): string | undefined => secrets.get(SLOTS[slot]);

  function slotInfo(slot: EmbedSlot): EmbedSlotInfo {
    const url = stored(slot);
    if (!url) return { set: false, host: null };
    let host: string | null = null;
    try { host = new URL(url).hostname; } catch { /* stored by us, so always parseable */ }
    return { set: true, host };
  }

  function info(): AlertEmbedInfo {
    const st = secrets.status();
    return { donation: slotInfo('donation'), full: slotInfo('full'), secrets: { state: st.state, backend: st.backend } };
  }

  // The flags follow what the store holds; rev bumps so an open scene reloads its iframe.
  function publish(): void {
    const prev = (getGlobals() || {}).alertEmbed;
    const rev = prev && typeof prev.rev === 'number' && Number.isFinite(prev.rev) ? prev.rev : 0;
    const flags: AlertEmbedFlags = { donation: !!stored('donation'), full: !!stored('full'), rev: rev + 1 };
    setState('__global__', 'alertEmbed', flags);
  }

  // At server start: state.json may have been reset (or restored) while the store kept its URLs, so the flags
  // are re-derived from the store and written only when they differ. An unavailable store says nothing about
  // what is saved, so the flags are left alone then. Never throws; a failure logs only a code.
  function reconcile(): void {
    try {
      if (secrets.status().state === 'unavailable') return;
      const prev = (getGlobals() || {}).alertEmbed;
      const donation = !!stored('donation');
      const full = !!stored('full');
      if (!!prev?.donation === donation && !!prev?.full === full) return;
      publish();
    } catch (e) {
      log(`[alerts] could not reconcile the embed flags: ${errorCode(e) || 'error'}`);
    }
  }

  // Runs a store write and then publishes the flags. The store refusing the write answers 503; any other failure
  // (of the write or of the publish) answers 500 with a fixed string and logs only a code, never the message.
  function commit(res: ServerResponse, what: string, fn: () => void): boolean {
    try { fn(); } catch (e) {
      if (e instanceof SecretsUnavailableError) { json(res, 503, { error: 'secrets unavailable' }); return false; }
      log(`[alerts] could not ${what} the embed URL: ${errorCode(e) || 'error'}`);
      json(res, 500, { error: 'internal' });
      return false;
    }
    try { publish(); } catch (e) {
      log(`[alerts] could not publish the embed flags: ${errorCode(e) || 'error'}`);
      json(res, 500, { error: 'internal' });
      return false;
    }
    return true;
  }

  // The shared chain of both POST routes: JSON object body, known slot, then `prepare` turns the body into the store
  // write (or answers the request itself and returns null); the write is committed and answered with 200.
  function slotPost(req: IncomingMessage, res: ServerResponse, what: string,
                    prepare: (slot: EmbedSlot, body: Record<string, unknown>) => (() => void) | null): void {
    collectBody(req, (err, body) => {
      if (err || !body || typeof body !== 'object') return json(res, 400, { error: 'invalid JSON body' });
      const b = body as Record<string, unknown>; // a plain object, checked just above
      if (!isSlot(b.slot)) return json(res, 400, { error: 'unknown slot' });
      const write = prepare(b.slot, b);
      if (!write || !commit(res, what, write)) return;
      json(res, 200, { ok: true });
    });
  }

  function route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean {
    const p = parsedUrl.pathname;
    const frame = FRAME.exec(p);
    if (p !== BASE && p !== BASE + '/remove' && !frame) return false;

    if (frame && req.method === 'GET') {
      const denied = originGuard(req);
      if (denied) { blank(res, denied[0]); return true; }
      const slot = frame[1];
      if (!isSlot(slot)) { blank(res, 400); return true; }
      const url = stored(slot);
      if (!url) { blank(res, 404); return true; }
      res.writeHead(302, { Location: url, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }

    if (req.method === 'GET') {
      const denied = originGuard(req);
      if (denied) { json(res, denied[0], { error: denied[1] }); return true; }
    }

    const denied = guard(req);
    if (denied) { json(res, denied[0], { error: denied[1] }); return true; }

    if (p === BASE && req.method === 'GET') { json(res, 200, info()); return true; }

    if (p === BASE && req.method === 'POST') {
      slotPost(req, res, 'save', (slot, b) => {
        const url = parseEmbedUrl(b.url);
        if (!url) { json(res, 400, { error: 'invalid URL' }); return null; }
        return () => secrets.set(SLOTS[slot], url);
      });
      return true;
    }

    if (p === BASE + '/remove' && req.method === 'POST') {
      slotPost(req, res, 'remove', (slot) => () => secrets.delete(SLOTS[slot]));
      return true;
    }

    return false;
  }

  return { route, info, reconcile };
}

export { createAlertEmbed, parseEmbedUrl };
