import type { IncomingMessage, ServerResponse } from 'http';
import type { AlertKind, AlertUpdate, ChatMessage, EventSubStatus, Global, TwitchInfo, TwitchStatus } from '../../shared/types.js';
import { errorCode } from '../errors.js';
import type { GuardRequest, GuardResult } from '../guard.js';
import type { CollectBody, FetchFn } from '../http.js';
import type { Secrets } from '../secrets/index.js';
import type { WebSocketCtor } from '../chat/client.js';
import { createStore } from './store.js';
import { TokenManager } from './tokens.js';
import { EventSubClient } from './eventsub.js';
import { createCategory } from './category.js';
import { createTitle } from './title.js';
import { AlertQueue, DEFAULT_ALERTS, type QueuedAlert } from './alerts.js';
import { listSounds } from './sounds.js';
import { CommandRunner, DEFAULT_COMMANDS, resolveCommands } from './commands.js';

const CHAT_MESSAGES_URL = 'https://api.twitch.tv/helix/chat/messages';
const PANEL = '/control/setup/';
const CATEGORY_SCOPE = 'channel:manage:broadcast';
const TITLE_MAX = 140; // Twitch's own limit, in characters
const CATEGORY_NAME_MAX = 140; // Twitch names are far shorter; this only bounds a hand-made request
const ALERT_KINDS = Object.keys(DEFAULT_ALERTS) as AlertKind[]; // Object.keys loses the key type

export interface CreateTwitchOptions {
  root: string;
  emitEvent: (scene: string, event: string, value: unknown) => void;
  setState: (scene: string, keyPath: string, value: unknown, merge?: boolean) => unknown;
  getGlobals?: () => Global | undefined;
  fetch?: FetchFn;
  WebSocket?: WebSocketCtor;
  log?: (message: string) => void;
  collectBody: CollectBody;
  secrets: Secrets;
  onLogin?: (login: string) => void; // every status change that has a valid login
}

// What the update check needs from Twitch.
export interface TwitchCheck {
  ok: boolean;
  state: TwitchStatus['state'];
  login: string | null;
  network: TwitchStatus['network'];
}

export interface Twitch {
  route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean;
  start(): void;
  stop(): void;
  check(): Promise<TwitchCheck>;
  getStatus(): { status: TwitchStatus; eventsub: EventSubStatus };
  refreshStatus(): void;
  onChatMessage(msg: ChatMessage, channel: string | null | undefined): void;
  _tokens: TokenManager;
}

function json(res: ServerResponse, status: number, obj: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
// OAuth states that began in the wizard, so the callback can return there. Bounded and expiring.
const WIZARD_RETURN = '/control/wizard/twitch/';
const FIX_RETURN = '/control/wizard/twitch/?fix=1';
const ORIGIN_TTL = 10 * 60 * 1000;
const ORIGIN_MAX = 50;
function redirect(res: ServerResponse, location: string): void {
  res.writeHead(302, { Location: location });
  res.end();
}

// Cross-site / LAN guard. The server listens on the loopback interface only (server/index.ts); these
// checks are the second line. Any web page can send a
// "simple" text/plain POST to localhost, so: every POST under /api/twitch/ must be JSON and,
// when the browser names an Origin, same-origin. Secret, Client ID, disconnect and the login
// flow (/auth/twitch/*) also only answer the local machine under a loopback host name
// (127.0.0.1 / ::1 / localhost; the latter also stops DNS rebinding).
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const SENSITIVE_POSTS = new Set(['/api/twitch/secret', '/api/twitch/client-id', '/api/twitch/disconnect']);

function hostName(host: string | undefined): string {
  try { return new URL('http://' + host).hostname; } catch (e) { return ''; }
}
function guard(req: GuardRequest, p: string): GuardResult {
  const h = req.headers || {};
  if (req.method === 'POST' && p.indexOf('/api/twitch/') === 0) {
    if (!/^application\/json\s*(;|$)/i.test(String(h['content-type'] || ''))) return [415, 'Content-Type must be application/json'];
    if (h.origin !== undefined) {
      let o = null;
      try { o = new URL(h.origin).host; } catch (e) { o = null; }
      if (!o || o !== h.host) return [403, 'cross-origin request'];
    }
  }
  const sensitive = p.indexOf('/auth/twitch/') === 0 || (req.method === 'POST' && SENSITIVE_POSTS.has(p));
  if (sensitive) {
    const addr = req.socket && req.socket.remoteAddress;
    if (addr === undefined || !LOOPBACK.has(addr) || !LOCAL_HOSTS.has(hostName(h.host))) return [403, 'only available on this computer'];
  }
  return null;
}

// `collectBody(req, cb(err, parsedJson))` is api.js's body parser.
// Wires the Twitch modules together: login (TokenManager), EventSub -> AlertQueue -> the
// `alert` scene, chat -> CommandRunner -> Helix chat messages. Secrets and tokens stay in
// the encrypted secrets store (`secrets`), the Client ID in local/twitch.json; nothing here puts them into a response, state.json or SSE.
function createTwitch({ root, emitEvent, setState, getGlobals = () => ({}), fetch = globalThis.fetch,
  WebSocket = globalThis.WebSocket as unknown as WebSocketCtor | undefined, log = console.log, collectBody, secrets, onLogin }: CreateTwitchOptions): Twitch { // the global WebSocket is structurally a SocketLike; Node < 22.4 has none
  const store = createStore({ root, secrets });
  const globals = () => getGlobals() || {};
  let eventsub: EventSubClient; // assigned below, before anything can call it

  const getStatus = () => ({ status: tokens.getStatus(), eventsub: eventsub.getStatus() });
  const emitStatus = (): void => emitEvent('__global__', 'twitch.status', getStatus());

  let lastState: TwitchStatus['state'] | null = null;
  const tokens = new TokenManager({
    store, fetch, log,
    onStatus: (s) => {
      const prev = lastState;
      lastState = s.state;
      if (eventsub) {
        if (s.state !== 'connected') eventsub.stop();
        // recovered (e.g. a later refresh worked): EventSub was stopped on expiry, resume it
        else if (prev === 'expired') eventsub.start();
      }
      emitStatus();
      if (s.state === 'connected' && s.login && onLogin) onLogin(String(s.login).toLowerCase());
    }
  });

  let alertId = 0;
  // the queued alert, remembered with the slice that showed it so the same slice can be hidden again
  type ShownAlert = QueuedAlert & { slice?: AlertUpdate };
  const alerts = new AlertQueue({
    getSettings: () => globals().twitchAlerts,
    // the server does not import from src/, so the source value is compared directly
    suppressed: () => globals().alertSource === 'thirdparty',
    emit: (a: ShownAlert) => {
      a.slice = {
        visible: true, headline: a.name, subtext: a.label, extra: a.extra, note: a.note,
        sound: a.sound, volume: a.volume, ttlMs: 6000, id: ++alertId, at: Date.now()
      };
      setState('alert', 'alert.update', a.slice);
    },
    // same slice, hidden: a reloading browser source must not replay the last alert
    hide: (a: ShownAlert) => { if (a.slice) setState('alert', 'alert.update', { ...a.slice, visible: false }); }
  });

  // The stream category is the game scene's caption (`text.kicker`).
  const category = createCategory({
    api: (url, init) => tokens.api(url, init), getUserId: () => tokens.getUserId(),
    hasScope: () => tokens.getStatus().scopes.includes(CATEGORY_SCOPE),
    setCaption: (name) => { setState('game', 'text', { kicker: name }, true); }, log
  });

  // The stream title is not stored: it goes to the panel as a twitch.title event.
  const title = createTitle({
    api: (url, init) => tokens.api(url, init), getUserId: () => tokens.getUserId(),
    hasScope: () => tokens.getStatus().scopes.includes(CATEGORY_SCOPE),
    emit: (t) => emitEvent('__global__', 'twitch.title', { title: t }), log
  });

  eventsub = new EventSubClient({
    tokens, WebSocket, log,
    onNotification: (type, event) => {
      if (type === 'channel.update') { category.onChannelUpdate(event); title.onChannelUpdate(event); } else alerts.push(type, event);
    },
    onStatus: (s) => {
      emitStatus();
      // every (re)connect (the client reports a state only when it changes): a change made while the connection was down never came as an event
      if (s.state === 'connected') { category.sync().catch(() => {}); title.sync().catch(() => {}); }
    },
    onRevoked: () => { tokens.markExpired(); eventsub.stop(); }
  });

  const commands = new CommandRunner({
    getCommands: () => resolveCommands(globals().twitchCommands),
    getOwnLogin: () => String(store.load().login || '').toLowerCase() || null,
    send: (message: string) => {
      const id = tokens.getUserId();
      if (!id) return null;
      return tokens.api(CHAT_MESSAGES_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ broadcaster_id: id, sender_id: id, message })
      });
    }
  });

  // `channel`: the channel the chat reader got the line from. Replies go to the owner's own
  // channel, so commands only run when the reader is reading that channel.
  function onChatMessage(msg: ChatMessage, channel: string | null | undefined): void {
    if (tokens.getStatus().state !== 'connected') return;
    const own = String(store.load().login || '').toLowerCase();
    if (!own || String(channel || '').replace(/^#/, '').toLowerCase() !== own) return;
    commands.handle(msg);
  }

  function start(): void {
    tokens.startValidationTimer();
    if (!store.load().refreshToken) return;
    tokens.validate().then(() => {
      // a network failure keeps 'connected' (EventSub backs off and retries); expired does not
      if (tokens.getStatus().state === 'connected') eventsub.start();
    }).catch(() => {});
  }
  function stop(): void { tokens.stop(); eventsub.stop(); }

  // Update check: asks Twitch whether the stored login still works. No credentials/login: no network call.
  async function check(): Promise<TwitchCheck> {
    const before = tokens.getStatus();
    if (['keystore', 'setup', 'disconnected'].includes(before.state)) return { ok: false, state: before.state, login: before.login, network: before.network };
    const ok = await tokens.validate();
    const { state, login, network } = tokens.getStatus();
    return { ok, state, login, network };
  }

  function withBody(req: IncomingMessage, res: ServerResponse, fn: (body: Record<string, unknown>) => unknown): void {
    collectBody(req, (err, body) => {
      if (err || !body || typeof body !== 'object') return json(res, 400, { error: 'invalid JSON body' });
      Promise.resolve().then(() => fn(body as Record<string, unknown>)).catch((e: unknown) => { // a plain object, checked just above
        log(`[twitch] request failed: ${errorCode(e) || 'error'}`);
        if (res.headersSent || res.writableEnded) return;
        if (errorCode(e) === 'SECRETS_UNAVAILABLE') json(res, 503, { error: 'keystore unavailable' });
        else json(res, 500, { error: 'internal' });
      });
    });
  }

  type WizardOrigin = 'wizard' | 'fix';
  const wizardStates = new Map<string, { at: number; origin: WizardOrigin }>(); // state -> { at, origin }
  function rememberWizard(state: string, origin: WizardOrigin): void {
    const t = Date.now();
    for (const [k, e] of wizardStates) if (t - e.at > ORIGIN_TTL) wizardStates.delete(k);
    while (wizardStates.size >= ORIGIN_MAX) wizardStates.delete(wizardStates.keys().next().value as string); // the map is non-empty here
    wizardStates.set(state, { at: t, origin });
  }
  function takeWizard(state: string | null): WizardOrigin | null {
    const e = state === null ? undefined : wizardStates.get(state); // the query value is null when absent
    if (state !== null) wizardStates.delete(state);
    return e && Date.now() - e.at <= ORIGIN_TTL ? e.origin : null;
  }

  const returnUrl = (origin: WizardOrigin, result: string): string => (origin === 'fix' ? FIX_RETURN + '&result=' : WIZARD_RETURN + '?result=') + result;

  function route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean {
    const p = parsedUrl.pathname;
    const m = req.method;
    const denied = guard(req, p);
    if (denied) { json(res, denied[0], { error: denied[1] }); return true; }

    if (p === '/auth/twitch/start' && m === 'GET') {
      const fromWizard = parsedUrl.searchParams.get('from') === 'wizard';
      const origin: WizardOrigin | null = fromWizard ? (parsedUrl.searchParams.get('fix') === '1' ? 'fix' : 'wizard') : null;
      if (!store.getConfig().clientId || !store.load().clientSecret) {
        redirect(res, origin ? returnUrl(origin, 'error') : PANEL + '?result=error#twitch');
        return true;
      }
      const { url, state } = tokens.authorizeUrl();
      if (origin) rememberWizard(state, origin);
      redirect(res, url);
      return true;
    }
    if (p === '/auth/twitch/callback' && m === 'GET') {
      const q = parsedUrl.searchParams;
      const origin = takeWizard(q.get('state'));
      const back = (result: string): string => (origin ? returnUrl(origin, result) : PANEL + '?result=' + result + '#twitch');
      tokens.handleCallback({ code: q.get('code'), state: q.get('state'), error: q.get('error') }).then((r) => {
        // possibly another account: drop the old session and its subscriptions
        if (r.ok) { eventsub.stop(); eventsub.start(); }
        redirect(res, back(r.ok ? 'ok' : r.reason === 'denied' ? 'denied' : 'error'));
      }).catch(() => redirect(res, back('error')));
      return true;
    }
    if (p === '/api/twitch' && m === 'GET') {
      const { clientId, redirectUri, scopes } = store.getConfig();
      const info: TwitchInfo = {
        ...getStatus(),
        config: { clientId, redirectUri, scopes },
        hasSecret: !!store.load().clientSecret,
        secrets: (({ state, backend }) => ({ state, backend }))(store.secretsStatus()),
        defaults: { alerts: DEFAULT_ALERTS, commands: DEFAULT_COMMANDS }
      };
      json(res, 200, info);
      return true;
    }
    if (p === '/api/twitch/secret' && m === 'POST') {
      withBody(req, res, (b) => {
        if (typeof b.secret !== 'string' || !b.secret.trim()) return json(res, 400, { error: 'secret is required' });
        tokens.setSecret(b.secret.trim());
        json(res, 200, { ok: true });
      });
      return true;
    }
    if (p === '/api/twitch/client-id' && m === 'POST') {
      withBody(req, res, (b) => {
        if (typeof b.clientId !== 'string') return json(res, 400, { error: 'clientId must be a string' });
        tokens.setClientId(b.clientId.trim());
        json(res, 200, { ok: true });
      });
      return true;
    }
    if (p === '/api/twitch/disconnect' && m === 'POST') {
      withBody(req, res, async () => {
        eventsub.stop();
        await tokens.disconnect();
        json(res, 200, { ok: true });
      });
      return true;
    }
    if (p === '/api/twitch/categories' && m === 'GET') {
      if (tokens.getStatus().state !== 'connected') { json(res, 409, { error: 'not connected' }); return true; }
      const q = parsedUrl.searchParams.get('q') || '';
      (q.trim() ? category.search(q) : category.top())
        .then((list) => json(res, 200, list))
        .catch(() => json(res, 502, { error: 'twitch' }));
      return true;
    }
    if (p === '/api/twitch/category' && m === 'POST') {
      withBody(req, res, async (b) => {
        if (tokens.getStatus().state !== 'connected') return json(res, 409, { error: 'not connected' });
        if (typeof b.id !== 'string' || !b.id || typeof b.name !== 'string' || !b.name || b.name.length > CATEGORY_NAME_MAX) return json(res, 400, { error: 'id and name are required' });
        try {
          await category.set(b.id, b.name);
          json(res, 200, { ok: true });
        } catch (e) {
          if (e instanceof Error && e.message === 'scope') json(res, 409, { error: 'scope' });
          else json(res, 502, { error: 'twitch' });
        }
      });
      return true;
    }
    if (p === '/api/twitch/title' && m === 'GET') {
      if (tokens.getStatus().state !== 'connected') { json(res, 409, { error: 'not connected' }); return true; }
      title.get()
        .then((t) => json(res, 200, { title: t }))
        .catch(() => json(res, 502, { error: 'twitch' }));
      return true;
    }
    if (p === '/api/twitch/title' && m === 'POST') {
      withBody(req, res, async (b) => {
        if (tokens.getStatus().state !== 'connected') return json(res, 409, { error: 'not connected' });
        if (typeof b.title !== 'string' || !b.title.trim() || [...b.title].length > TITLE_MAX) return json(res, 400, { error: 'title must be 1 to 140 characters' });
        try {
          await title.set(b.title);
          json(res, 200, { ok: true });
        } catch (e) {
          if (e instanceof Error && e.message === 'scope') json(res, 409, { error: 'scope' });
          else json(res, 502, { error: 'twitch' });
        }
      });
      return true;
    }
    if (p === '/api/twitch/sounds' && m === 'GET') {
      json(res, 200, listSounds(root));
      return true;
    }
    if (p === '/api/twitch/test/alert' && m === 'POST') {
      withBody(req, res, (b) => {
        const kind = b.kind;
        if (typeof kind !== 'string' || !(ALERT_KINDS as string[]).includes(kind)) return json(res, 400, { error: 'unknown alert kind' });
        alerts.pushTest(kind);
        json(res, 200, { ok: true });
      });
      return true;
    }
    return false;
  }

  return { route, start, stop, check, getStatus, refreshStatus: emitStatus, onChatMessage, _tokens: tokens };
}

export { createTwitch };
