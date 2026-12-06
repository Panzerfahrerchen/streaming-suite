import type { ChatMessage, ChatStatus } from '../../shared/types.js';
import { parseLine, parseMessage, type IrcLine } from './irc.js';
import { resolveSettings, shouldShow } from './filters.js';

// The small slice of the WebSocket API this client uses, so tests can pass a fake one.
export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: ((ev?: { code?: number }) => void) | null;
}
export type WebSocketCtor = new (url: string, protocols?: string | string[]) => SocketLike;

export type ChatEventSink = (event: string, payload: unknown) => void;

export interface ChatClientOptions {
  WebSocket?: WebSocketCtor;
  getSettings?: () => unknown; // __global__.chat as stored, resolved against the defaults on use
  onEvent?: ChatEventSink;
  onRaw?: (message: ChatMessage, channel: string) => void;
  env?: NodeJS.ProcessEnv;
  random?: () => number;
  historySize?: number;
  url?: string;
}

const URL = 'wss://irc-ws.chat.twitch.tv:443';
const CHANNEL = /^[a-z0-9_]{1,25}$/;

// '#Name' / 'Name' -> 'name', or null when it is not a valid channel name
function normalizeChannel(name: unknown): string | null {
  const c = String(name || '').replace(/^#/, '').toLowerCase();
  return CHANNEL.test(c) ? c : null;
}

// One read-only connection to a Twitch channel's chat (IRC over WebSocket).
// Anonymous by default ("justinfan" login, a long-standing community convention that is not
// in Twitch's official docs); with TWITCH_CHAT_TOKEN + TWITCH_CHAT_LOGIN in the environment
// it logs in with that token instead. The token lives only in this object's closure and is
// never put into status, events or history.
class ChatClient {
  WebSocket: WebSocketCtor | undefined;
  getSettings: () => unknown;
  onEvent: ChatEventSink;
  onRaw: (message: ChatMessage, channel: string) => void;
  random: () => number;
  historySize: number;
  url: string;
  mode: ChatStatus['mode'];
  state: ChatStatus['state'];
  channel: string;
  history: ChatMessage[];
  ws: SocketLike | null;
  timer: ReturnType<typeof setTimeout> | null;
  attempt: number;
  wanted: boolean;
  private _credentials: { pass: string; nick: string } | null;

  constructor({ WebSocket = globalThis.WebSocket as unknown as WebSocketCtor | undefined, getSettings = () => ({}), onEvent = () => {}, onRaw = () => {}, env = process.env, random = Math.random, historySize = 50, url = URL }: ChatClientOptions = {}) { // the global WebSocket is structurally a SocketLike; Node < 22.4 has none
    this.WebSocket = WebSocket;
    this.getSettings = getSettings;
    this.onEvent = onEvent;
    this.onRaw = onRaw;
    this.random = random;
    this.historySize = historySize;
    this.url = url;

    const token = env && env.TWITCH_CHAT_TOKEN;
    const login = env && env.TWITCH_CHAT_LOGIN;
    this.mode = token && login ? 'token' : 'anonymous';
    this._credentials = this.mode === 'token'
      ? { pass: 'oauth:' + String(token).replace(/^oauth:/, ''), nick: String(login).toLowerCase() }
      : null;

    this.state = 'offline';
    this.channel = this._savedChannel(); // '' until a channel is set (Twitch login or the chat settings)
    this.history = [];
    this.ws = null;
    this.timer = null;
    this.attempt = 0;
    this.wanted = false;
  }

  // the channel from the saved settings; '' when none (or an invalid one) is set
  _savedChannel(): string {
    return normalizeChannel(resolveSettings(this.getSettings()).channel) || '';
  }

  getStatus(): ChatStatus { return { state: this.state, mode: this.mode, channel: this.channel }; }
  getHistory(): ChatMessage[] { return this.history.slice(); }

  start(): void {
    this.wanted = true;
    this._connect();
  }

  stop(): void {
    this.wanted = false;
    clearTimeout(this.timer ?? undefined);
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(); } catch (_) { /* already closed */ } }
    this._setState('offline');
  }

  setChannel(name: unknown): boolean {
    const next = normalizeChannel(name);
    if (!next || next === this.channel) return false;
    const old = this.channel;
    this.channel = next;
    if (!old) {
      // the first channel: nothing was joined, so connect now (when the chat is running)
      this.clear();
      if (this.wanted && !this.ws) this._connect();
      return true;
    }
    if (this.state === 'connected' && this.ws) {
      this._send('PART #' + old);
      this._send('JOIN #' + next);
    }
    this.clear();
    return true;
  }

  // A message made by us (the panel's test button) goes the same way as a real one.
  inject(message: ChatMessage): void { this._push(message); }

  clear(): void {
    this.history = [];
    this._emit('chat.clearAll', {});
  }

  _emit(event: string, payload: unknown): void {
    try { this.onEvent(event, payload); } catch (_) { /* a listener must not break the reader */ }
  }

  _setState(state: ChatStatus['state']): void {
    if (state === this.state) return;
    this.state = state;
    this._emit('chat.status', { state, mode: this.mode });
  }

  _send(line: string): void {
    try { if (this.ws) this.ws.send(line); } catch (_) { /* socket going away; close handler reconnects */ }
  }

  _connect(): void {
    if (!this.WebSocket || !this.channel) { this._setState('offline'); return; }
    this._setState('reconnecting');
    let ws: SocketLike;
    try { ws = new this.WebSocket(this.url); } catch (_) { this._scheduleReconnect(); return; }
    this.ws = ws;
    ws.onopen = () => this._login();
    ws.onmessage = (ev) => this._onData(String(ev.data));
    ws.onerror = () => { /* a close event follows */ };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this._scheduleReconnect(); } };
  }

  _scheduleReconnect(): void {
    if (!this.wanted) return;
    this._setState('reconnecting');
    const delay = Math.min(30000, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    clearTimeout(this.timer ?? undefined);
    this.timer = setTimeout(() => this._connect(), delay);
  }

  _login(): void {
    this._send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    if (this._credentials) {
      this._send('PASS ' + this._credentials.pass);
      this._send('NICK ' + this._credentials.nick);
    } else {
      this._send('PASS SCHMOOPIIE');
      this._send('NICK justinfan' + (Math.floor(this.random() * 80000) + 10000));
    }
    this._send('JOIN #' + this.channel);
  }

  _onData(data: string): void {
    for (const raw of data.split(/\r?\n/)) {
      if (!raw) continue;
      const p = parseLine(raw);
      switch (p.command) {
        case 'PING': this._send('PONG :' + (p.trailing || 'tmi.twitch.tv')); break;
        case '001': this.attempt = 0; this._setState('connected'); break;
        case 'RECONNECT': if (this.ws) this.ws.close(); break;
        case 'PRIVMSG': this._onPrivmsg(p); break;
        case 'CLEARMSG': this._onClearMsg(p); break;
        case 'CLEARCHAT': this._onClearChat(p); break;
        default: break;
      }
    }
  }

  _onPrivmsg(p: IrcLine): void {
    const settings = resolveSettings(this.getSettings());
    const m = parseMessage(p, { maxLength: settings.maxLength });
    // the channel the line came from: commands only answer in the owner's own channel
    const channel = normalizeChannel(p.params && p.params[0]) || this.channel;
    if (m) { try { this.onRaw(m, channel); } catch (_) { /* a listener must not break the reader */ } }
    if (m && shouldShow(m, settings)) this._push(m);
  }

  _onClearMsg(p: IrcLine): void {
    const id = p.tags['target-msg-id'];
    if (!id) return;
    this.history = this.history.filter((m) => m.id !== id);
    this._emit('chat.delete', { id });
  }

  _onClearChat(p: IrcLine): void {
    const user = (p.trailing || '').toLowerCase();
    if (user) {
      this.history = this.history.filter((m) => m.user !== user);
      this._emit('chat.clearUser', { user });
    } else {
      this.history = [];
      this._emit('chat.clearAll', {});
    }
  }

  _push(m: ChatMessage): void {
    this.history.push(m);
    if (this.history.length > this.historySize) this.history.shift();
    this._emit('chat.message', m);
  }
}

export { ChatClient };
