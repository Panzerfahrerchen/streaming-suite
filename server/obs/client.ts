import crypto from 'crypto';
import type { ObsState } from '../../shared/types.js';
import type { SocketLike, WebSocketCtor } from '../chat/client.js';

// obs-websocket v5 messages, as far as this client reads them. Nothing from OBS is trusted: all optional.
interface ObsMessage {
  op?: number;
  d?: {
    authentication?: { salt: string; challenge: string };
    requestId?: string;
    requestStatus?: { result?: boolean; comment?: string };
    responseData?: Record<string, unknown>;
  };
}

export interface ObsConnection { host: string; port?: number | string; password?: string }

export interface ObsClientOptions {
  WebSocket?: WebSocketCtor;
  log?: (message: string) => void;
  onStatus?: (status: { state: ObsState; error: string | null }) => void;
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (handle: unknown) => void;
}

interface PendingRequest { resolve: (data: Record<string, unknown>) => void; reject: (err: Error) => void; timer: unknown }

const REQUEST_TIMEOUT_MS = 5000;
const RETRY_MIN_MS = 2000;
const RETRY_MAX_MS = 15000;
const sha256b64 = (s: string) => crypto.createHash('sha256').update(s).digest('base64');

// Minimal obs-websocket v5 client (OBS 28+ ships the server). Requests only, no events.
// Reconnects with backoff while started. `WebSocket` is the global one (Node 22+).
class ObsClient {
  // assigned by the Object.assign in the constructor
  WebSocket!: WebSocketCtor | undefined;
  log!: (message: string) => void;
  onStatus!: NonNullable<ObsClientOptions['onStatus']>;
  setTimeoutFn!: NonNullable<ObsClientOptions['setTimeoutFn']>;
  clearTimeoutFn!: NonNullable<ObsClientOptions['clearTimeoutFn']>;
  config: ObsConnection | null;
  ws: SocketLike | null;
  state: ObsState;
  error: string | null;
  started: boolean;
  pending: Map<string, PendingRequest>;
  nextId: number;
  retryMs: number;
  retryTimer: unknown;
  authRequired: boolean | undefined; // known once OBS has said hello

  constructor({ WebSocket = globalThis.WebSocket as unknown as WebSocketCtor | undefined, log = console.log, onStatus = () => {}, setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout as (handle: unknown) => void }: ObsClientOptions = {}) { // the global WebSocket is structurally a SocketLike; clearTimeout takes a handle, ours takes anything
    Object.assign(this, { WebSocket, log, onStatus, setTimeoutFn, clearTimeoutFn });
    this.config = null;
    this.ws = null;
    this.state = 'offline'; // offline | connecting | connected | error
    this.error = null;
    this.started = false;
    this.pending = new Map();
    this.nextId = 1;
    this.retryMs = RETRY_MIN_MS;
    this.retryTimer = null;
  }

  getStatus(): { state: ObsState; error: string | null } { return { state: this.state, error: this.error }; }

  setState(state: ObsState, error: string | null = null): void {
    if (this.state === state && this.error === error) return;
    this.state = state;
    this.error = error;
    this.onStatus(this.getStatus());
  }

  configure(config: ObsConnection | null | undefined): void {
    this.config = config && config.host ? config : null;
    if (this.started) { this.close(); this.connect(); }
  }

  start(): void { this.started = true; this.connect(); }
  stop(): void { this.started = false; this.close(); this.setState('offline'); }

  close(): void {
    this.clearTimeoutFn(this.retryTimer);
    this.retryTimer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(); } catch (e) { /* already closed */ } }
    this.failPending(new Error('connection closed'));
  }

  failPending(err: Error): void {
    for (const { reject, timer } of this.pending.values()) { this.clearTimeoutFn(timer); reject(err); }
    this.pending.clear();
  }

  connect(): void {
    if (!this.started || !this.config || this.ws) return;
    if (!this.WebSocket) { this.setState('error', 'WebSocket is not available (needs Node 22+)'); return; }
    const { host, port, password } = this.config;
    this.setState('connecting');
    let ws: SocketLike;
    try { ws = new this.WebSocket(`ws://${host}:${port || 4455}`, 'obswebsocket.json'); }
    catch (e) { this.setState('error', 'invalid host or port'); return; }
    this.ws = ws;
    let identified = false;
    let authFailed = false;

    ws.onmessage = (ev) => {
      let msg: ObsMessage;
      try { msg = JSON.parse(ev.data as string) as ObsMessage; } catch (e) { return; } // wire format, read defensively below
      if (msg.op === 0) {
        const identify: { rpcVersion: number; eventSubscriptions: number; authentication?: string } = { rpcVersion: 1, eventSubscriptions: 0 };
        const a = msg.d && msg.d.authentication;
        this.authRequired = !!a;
        if (a) {
          if (!password) { authFailed = true; this.setState('error', 'OBS needs a password'); ws.close(); return; }
          identify.authentication = sha256b64(sha256b64(password + a.salt) + a.challenge);
        }
        ws.send(JSON.stringify({ op: 1, d: identify }));
      } else if (msg.op === 2) {
        identified = true;
        this.retryMs = RETRY_MIN_MS;
        this.setState('connected');
      } else if (msg.op === 7) {
        const d = msg.d as NonNullable<ObsMessage['d']>; // an op 7 message always carries d; a malformed one throws here, as before
        const p = this.pending.get(d.requestId as string); // a missing id finds nothing and the message is ignored
        if (!p) return;
        this.pending.delete(d.requestId as string); // same id as above, now known to exist
        this.clearTimeoutFn(p.timer);
        if (d.requestStatus && d.requestStatus.result) p.resolve(d.responseData || {});
        else p.reject(new Error((d.requestStatus && d.requestStatus.comment) || 'request failed'));
      }
    };
    ws.onerror = () => {};
    ws.onclose = (ev) => {
      if (this.ws !== ws) return; // replaced by configure()/stop()
      this.ws = null;
      this.failPending(new Error('connection closed'));
      if (ev && ev.code === 4009) authFailed = true;
      if (authFailed) this.setState('error', 'wrong OBS WebSocket password');
      else this.setState(identified ? 'offline' : 'error', identified ? null : 'OBS not reachable (is it running with the WebSocket server on?)');
      if (!this.started) return;
      // a wrong password will not fix itself: wait for a new config instead of hammering OBS
      if (authFailed) return;
      this.retryTimer = this.setTimeoutFn(() => { this.retryTimer = null; this.connect(); }, this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
    };
  }

  // T is the shape of the responseData for this request type (see the obs-websocket protocol)
  request<T = Record<string, unknown>>(requestType: string, requestData?: unknown): Promise<T> {
    if (this.state !== 'connected' || !this.ws) return Promise.reject(new Error('OBS is not connected'));
    const requestId = String(this.nextId++);
    return new Promise<T>((resolve, reject) => {
      const timer = this.setTimeoutFn(() => { this.pending.delete(requestId); reject(new Error('OBS did not answer')); }, REQUEST_TIMEOUT_MS);
      this.pending.set(requestId, { resolve: resolve as (data: Record<string, unknown>) => void, reject, timer }); // the caller names the shape of the data
      // request() checked this.ws above, and nothing can clear it before this synchronous line
      (this.ws as SocketLike).send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }
}

export { ObsClient };
