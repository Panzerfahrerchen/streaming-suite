import type { IncomingHttpHeaders } from 'node:http';

// What the guards read from a request; satisfied by http.IncomingMessage and by the plain objects tests pass.
export interface GuardRequest {
  method?: string;
  headers?: IncomingHttpHeaders;
  socket?: { remoteAddress?: string };
}

// [status, message] when the request is refused, null when it may proceed.
export type GuardResult = [number, string] | null;

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostName(host: string | undefined): string {
  try { return new URL('http://' + host).hostname; } catch (e) { return ''; }
}
// Same rules as twitch/index.js: POSTs are JSON + same-origin, and only the local machine may
// change the settings (they hold the OBS password).
function guard(req: GuardRequest): GuardResult {
  if (req.method !== 'POST') return null;
  const h = req.headers || {};
  if (!/^application\/json\s*(;|$)/i.test(String(h['content-type'] || ''))) return [415, 'Content-Type must be application/json'];
  return originGuard(req);
}

// Origin, loopback peer and Host checks, without any Content-Type rule (for GETs that do work).
function originGuard(req: GuardRequest): GuardResult {
  const h = req.headers || {};
  if (h.origin !== undefined) {
    let o = null;
    try { o = new URL(h.origin).host; } catch (e) { o = null; }
    if (!o || o !== h.host) return [403, 'cross-origin request'];
  }
  const addr = req.socket && req.socket.remoteAddress;
  if (addr === undefined || !LOOPBACK.has(addr) || !LOCAL_HOSTS.has(hostName(h.host))) return [403, 'only available on this computer'];
  return null;
}

export { guard, originGuard };
