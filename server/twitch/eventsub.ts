import type { EventSubStatus } from '../../shared/types.js';
import type { SocketLike, WebSocketCtor } from '../chat/client.js';
import type { TokenManager } from './tokens.js';

// EventSub wire messages, as far as this client reads them. Twitch is not trusted: all of it is optional.
interface Session { id?: string; keepalive_timeout_seconds?: number | string; reconnect_url?: string }
interface EventSubMessage {
  metadata?: { message_id?: string; message_type?: string };
  payload?: {
    session?: Session;
    subscription?: { type?: string; status?: string };
    event?: unknown;
  };
}

export interface EventSubClientOptions {
  tokens: Pick<TokenManager, 'getUserId' | 'api'>;
  WebSocket?: WebSocketCtor;
  onNotification?: (type: string, event: unknown) => void;
  onStatus?: (status: EventSubStatus) => void;
  onRevoked?: () => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  now?: () => number;
  url?: string;
  log?: (message: string) => void;
}

const URL = 'wss://eventsub.wss.twitch.tv/ws';
// session_reconnect carries a URL from the server. Twitch always sends its own EventSub host, so only the
// path and query are taken from it and appended to a fixed origin; any other host is rejected.
const EVENTSUB_ORIGIN = 'wss://eventsub.wss.twitch.tv';
function twitchReconnectUrl(raw: string): string | null {
  try {
    const u = new globalThis.URL(raw); // the module-level URL below is the default endpoint string
    if (u.protocol !== 'wss:' || u.host !== 'eventsub.wss.twitch.tv') return null;
    return EVENTSUB_ORIGIN + u.pathname + u.search;
  } catch (_) { return null; }
}
const SUBSCRIPTIONS_URL = 'https://api.twitch.tv/helix/eventsub/subscriptions';
const REVOKED = new Set(['authorization_revoked', 'user_removed', 'version_removed']);
const GRACE_MS = 10000;
const WELCOME_MS = 10000;
const MAX_IDS = 500;

// the four subscriptions, all for the owner's own channel
// `optional`: the connection stays up if Twitch refuses this one (only the feature behind it is off).
const subscriptionsFor = (id: string): { type: string; version: string; condition: Record<string, string>; optional?: boolean }[] => [
  { type: 'channel.follow', version: '2', condition: { broadcaster_user_id: id, moderator_user_id: id } },
  { type: 'channel.chat.notification', version: '1', condition: { broadcaster_user_id: id, user_id: id } },
  { type: 'channel.cheer', version: '1', condition: { broadcaster_user_id: id } },
  { type: 'channel.raid', version: '1', condition: { to_broadcaster_user_id: id } },
  { type: 'channel.update', version: '2', condition: { broadcaster_user_id: id }, optional: true },
];

// One EventSub WebSocket connection. Read-only: it never sends on the socket (Twitch closes
// with 4001 if it does). Tokens stay inside `tokens`; nothing sensitive is logged or kept here.
class EventSubClient {
  tokens: Pick<TokenManager, 'getUserId' | 'api'>;
  WebSocket: WebSocketCtor | undefined;
  onNotification: (type: string, event: unknown) => void;
  onStatus: (status: EventSubStatus) => void;
  onRevoked: () => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  now: () => number;
  url: string;
  log: (message: string) => void;
  state: EventSubStatus['state'];
  since: number;
  lastEventAt: number | null;
  ws: SocketLike | null;
  next: SocketLike | null;
  timer: unknown; // timer handles are opaque: tests pass fakes
  retry: unknown;
  attempt: number;
  wanted: boolean;
  ids: Set<string>;
  order: string[];
  window: number | undefined; // keepalive window, known after the first welcome

  constructor({ tokens, WebSocket = globalThis.WebSocket as unknown as WebSocketCtor | undefined, onNotification = () => {}, onStatus = () => {}, onRevoked = () => {},
    setTimer = setTimeout, clearTimer = clearTimeout as (handle: unknown) => void, now = Date.now, url = URL, log = () => {} }: EventSubClientOptions) { // the global WebSocket is structurally a SocketLike; clearTimeout takes a handle, ours takes anything
    this.tokens = tokens;
    this.WebSocket = WebSocket;
    this.onNotification = onNotification;
    this.onStatus = onStatus;
    this.onRevoked = onRevoked;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.now = now;
    this.url = url;
    this.log = log;

    this.state = 'off';
    this.since = now();
    this.lastEventAt = null;
    this.ws = null;      // the live socket
    this.next = null;    // the socket opened by session_reconnect, until its welcome
    this.timer = null;   // keepalive / welcome watchdog
    this.retry = null;   // backoff timer
    this.attempt = 0;
    this.wanted = false;
    this.ids = new Set();
    this.order = [];
  }

  getStatus(): EventSubStatus { return { state: this.state, since: this.since, lastEventAt: this.lastEventAt }; }

  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.attempt = 0;
    this._connect();
  }

  stop(): void {
    this.wanted = false;
    this._clearTimers();
    this._closeAll();
    this._setState('off');
  }

  _setState(state: EventSubStatus['state']): void {
    if (state === this.state) return;
    this.state = state;
    this.since = this.now();
    try { this.onStatus(this.getStatus()); } catch (_) { /* a listener must not break the client */ }
  }

  _unref<T>(t: T): T { const h = t as { unref?: () => void } | null; if (h && h.unref) h.unref(); return t; } // fake timers in tests are plain values

  _clearTimers(): void {
    this.clearTimer(this.timer); this.timer = null;
    this.clearTimer(this.retry); this.retry = null;
  }

  _closeAll(): void {
    const sockets = [this.ws, this.next];
    this.ws = null; this.next = null;
    for (const s of sockets) if (s) { try { s.close(); } catch (_) { /* already closed */ } }
  }

  _watch(ms: number): void {
    this.clearTimer(this.timer);
    this.timer = this._unref(this.setTimer(() => this._fail(), ms));
  }

  _open(url: string): SocketLike | null {
    let ws: SocketLike;
    try { ws = new (this.WebSocket as WebSocketCtor)(url); } catch (_) { return null; } // _connect() has checked that a WebSocket exists
    ws.onmessage = (ev) => this._onData(ws, ev && ev.data);
    ws.onerror = () => { /* a close event follows */ };
    ws.onclose = () => { if (this.ws === ws || this.next === ws) this._fail(); };
    return ws;
  }

  _connect(): void {
    if (!this.WebSocket) { this._setState('off'); return; }
    this._setState(this.attempt ? 'reconnecting' : 'connecting');
    const ws = this._open(this.url + '?keepalive_timeout_seconds=30');
    if (!ws) { this._scheduleReconnect(); return; }
    this.ws = ws;
    this._watch(WELCOME_MS);
  }

  // any connection failure: drop everything and reconnect with backoff (then resubscribe)
  _fail(): void {
    this.clearTimer(this.timer); this.timer = null;
    this._closeAll();
    this._scheduleReconnect();
  }

  _scheduleReconnect(): void {
    if (!this.wanted) return;
    this._setState('reconnecting');
    const delay = Math.min(30000, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    this.clearTimer(this.retry);
    this.retry = this._unref(this.setTimer(() => { this.retry = null; this._connect(); }, delay));
  }

  _seen(id: string | undefined): boolean {
    if (!id) return false;
    if (this.ids.has(id)) return true;
    this.ids.add(id); this.order.push(id);
    if (this.order.length > MAX_IDS) this.ids.delete(this.order.shift() as string); // the list is non-empty here
    return false;
  }

  _onData(ws: SocketLike, data: unknown): void {
    if (ws !== this.ws && ws !== this.next) return;
    let msg: EventSubMessage | null;
    try { msg = JSON.parse(String(data)) as EventSubMessage | null; } catch (_) { return; } // wire format, read defensively below
    const meta = (msg && msg.metadata) || {};
    const payload = (msg && msg.payload) || {};
    if (this._seen(meta.message_id)) return;
    switch (meta.message_type) {
      case 'session_welcome': this._onWelcome(ws, payload.session || {}); break;
      case 'session_keepalive': this._alive(ws); break;
      case 'notification': this._alive(ws); this._onNotification(payload); break;
      case 'session_reconnect': this._alive(ws); this._onReconnect(payload.session || {}); break;
      case 'revocation': this._onRevocation(payload.subscription || {}); break;
      default: break;
    }
  }

  _alive(ws: SocketLike): void { if (ws === this.ws && this.window) this._watch(this.window); }

  _onNotification(payload: NonNullable<EventSubMessage['payload']>): void {
    const type = payload.subscription && payload.subscription.type;
    if (!type) return;
    this.lastEventAt = this.now();
    try { this.onNotification(type, payload.event); } catch (_) { /* a listener must not break the reader */ }
  }

  _onReconnect(session: Session): void {
    if (!session.reconnect_url || this.next) return;
    const url = twitchReconnectUrl(session.reconnect_url);
    if (!url) { this._fail(); return; } // not Twitch: drop it and reconnect from scratch
    const ws = this._open(url); // path and query unchanged: they carry the subscriptions over
    if (!ws) { this._fail(); return; }
    this.next = ws;
  }

  _onWelcome(ws: SocketLike, session: Session): void {
    this.window = ((Number(session.keepalive_timeout_seconds) || 30) * 1000) + GRACE_MS;
    if (ws === this.next) {
      const old = this.ws;
      this.ws = ws; this.next = null;
      this._watch(this.window);
      if (old) { try { old.close(); } catch (_) { /* already closed */ } }
      return;
    }
    this._watch(this.window);
    this._subscribe(ws, session.id);
  }

  async _subscribe(ws: SocketLike, sessionId: string | undefined): Promise<void> {
    try {
      const id = this.tokens.getUserId();
      if (!id) throw new Error('no user id');
      const results = await Promise.all(subscriptionsFor(id).map(async ({ optional, ...s }) => ({
        optional,
        r: await this.tokens.api(SUBSCRIPTIONS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...s, transport: { method: 'websocket', session_id: sessionId } }),
        }),
      })));
      const skipped = results.find((x) => x.optional && !x.r.ok);
      if (skipped) this.log('eventsub optional subscribe failed, status ' + skipped.r.status);
      const bad = results.find((x) => !x.optional && !x.r.ok);
      if (bad) { this.log('eventsub subscribe failed, status ' + bad.r.status); throw new Error('subscribe'); }
    } catch (_) {
      if (this.ws === ws) this._fail();
      return;
    }
    if (this.ws !== ws) return;
    this.attempt = 0;
    this._setState('connected');
  }

  _onRevocation(sub: { type?: string; status?: string }): void {
    if (sub.status === undefined || !REVOKED.has(sub.status)) return;
    this.wanted = false;
    this._clearTimers();
    this._closeAll();
    this._setState('off');
    try { this.onRevoked(); } catch (_) { /* caller's problem */ }
  }
}

export { EventSubClient };
