import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';

import type { BroadcastRequest, ScenesConfig, StatePatchRequest, StateTree, TimerRun, TimerStartRequest } from '../shared/types.js';
import { ChatClient } from './chat/client.js';
import { testMessage } from './chat/testMessages.js';
import { errorCode } from './errors.js';
import type { FetchFn } from './http.js';
import { createTwitch, type CreateTwitchOptions, type Twitch } from './twitch/index.js';
import { createSecrets, type Secrets, type SecretsBackend } from './secrets/index.js';
import { selectBackend } from './secrets/backends/index.js';
import { createFakeBackend } from './secrets/backends/fake.js';
import { migrate, type MigrateResult } from './secrets/migrate.js';
import { createObs, type CreateObsOptions, type Obs } from './obs/index.js';
import { createSetupRoutes } from './setup/index.js';
import { createAlertEmbed, type AlertEmbed } from './alerts/embed.js';
import { createBrandFiles } from './brandFiles.js';
import { runChecks } from './setup/check.js';
import { APP_ROOT } from './appRoot.js';

// Code-relative root (repo checkout or release folder); the data root defaults to it.
const ROOT = process.env.STREAM_TOOL_ROOT || APP_ROOT;
const STATE_PATH = path.join(ROOT, 'local', 'state.json');
const LEGACY_STATE_PATH = path.join(ROOT, 'state.json'); // where it lived before local/
const SCENES_PATH = path.join(ROOT, 'config', 'scenes.json');
const brandFiles = createBrandFiles({ root: ROOT });

// state.json and scenes.json are hand-editable, so the shape is only what the callers expect:
// every reader treats the data defensively (see shared/types.d.ts).
function readJSON<T>(p: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) as T; }
  catch (e) { return fallback; }
}
function writeJSON(p: string, data: unknown): void {
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
}

// local/state.json is local, untracked data. A missing one is derived from the committed
// state.example.json (STREAM_TOOL_STATE_EXAMPLE overrides the path); an unreadable example
// falls back to the minimal global block.
const EXAMPLE_PATH = process.env.STREAM_TOOL_STATE_EXAMPLE || path.join(APP_ROOT, 'config', 'state.example.json');
fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
// An existing install keeps its panel settings: the old root state.json moves over once, before anything is seeded.
if (!fs.existsSync(STATE_PATH) && fs.existsSync(LEGACY_STATE_PATH)) fs.renameSync(LEGACY_STATE_PATH, STATE_PATH);
if (!fs.existsSync(STATE_PATH)) {
  writeJSON(STATE_PATH, readJSON(EXAMPLE_PATH, {
    '__global__': {
      resolution: { label: '1080p', width: 1920, height: 1080 }
    }
  }));
}

let state: StateTree = readJSON<StateTree>(STATE_PATH, {});
let scenesConfig: ScenesConfig = readJSON<ScenesConfig>(SCENES_PATH, {});

// Both files are re-read on use, so hand edits (and a new scenes.json) show up without
// restarting, and a write never overwrites a key that was edited on disk meanwhile.
// An unreadable (half-written) file keeps the current in-memory copy.
function loadState(): StateTree { state = readJSON(STATE_PATH, state); return state; }
function loadScenes(): ScenesConfig { scenesConfig = readJSON(SCENES_PATH, scenesConfig); return scenesConfig; }

// --- Server-Sent Events: one open /events channel per connected scene ---
const sseClients = new Set<ServerResponse>();

// Matches CollectBody (server/http.ts), which the route modules receive; a function declaration so it stays hoisted.
function collectBody(req: IncomingMessage, cb: (err: Error | null, body?: unknown) => void): void {
  let body = '';
  req.on('data', (c: Buffer | string) => { body += c; });
  req.on('end', () => {
   try { cb(null, body ? JSON.parse(body) : {}); }
   catch (e) { cb(e as Error); } // JSON.parse throws a SyntaxError
      });
}

// Set a value at a nested keyPath in `obj`, creating intermediate objects.
// keyPath '.' separates segments; '__global__' is a top-level scene key.
function setNested(obj: Record<string, unknown>, keyPath: string, value: unknown): void {
  const parts = keyPath.split('.');
  if (parts.some((s) => s === '__proto__' || s === 'constructor' || s === 'prototype')) return; // would reach Object.prototype
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i] as string; // i is within the array
    if (cur[key] == null || typeof cur[key] !== 'object') cur[key] = {};
    cur = cur[key] as Record<string, unknown>; // an object, ensured on the line above
     }
  cur[parts[parts.length - 1] as string] = value; // a split always yields at least one part
}

// SSE only, nothing persisted (broadcast() below writes into state.json, which chat must not).
function emitEvent(scene: string, event: string, value: unknown): void {
  const msg = 'data: ' + JSON.stringify({ scene: scene, event: event, value: value }) + '\n\n';
  for (const c of sseClients) c.write(msg);
}

// One Twitch chat reader for the whole server, fanned out over SSE as __global__ events.
// It only connects when startChat() is called (server/index.ts / the Vite dev plugin).
let chat: ChatClient | null = null;
let testCount = 0;
function getChat(): ChatClient {
  if (!chat) {
    chat = new ChatClient({
      getSettings: () => (loadState().__global__ || {}).chat,
      onEvent: (event, payload) => emitEvent('__global__', event, payload),
      onRaw: (m, channel) => getTwitch().onChatMessage(m, channel || (chat && chat.getStatus().channel))
    });
  }
  return chat;
}
function startChat(): ChatClient {
  if (process.env.STREAM_TOOL_NO_CHAT) return getChat();
  const c = getChat();
  if (c.getStatus().state === 'offline') c.start();
  return c;
}

// Twitch login, EventSub alerts and chat commands. Built lazily (no network at import);
// it only connects when startTwitch() is called. `deps` (tests: fake fetch / WebSocket)
// only apply to the first construction.
let twitch: Twitch | null = null;
let secrets: Secrets | null = null;

// One encrypted secrets store for the whole server, backed by the OS keystore
// (./secrets/backends selectBackend).
// `backend` is the test-injection hook: tests pass createFakeBackend() so no real keystore is
// touched. STREAM_TOOL_SECRETS_BACKEND=fake does the same, but only under vitest, so a stray
// env var in a real shell can never swap the keystore for an in-memory fake.
function fakeBackendAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.VITEST && env.STREAM_TOOL_SECRETS_BACKEND === 'fake';
}
let secretsBackend: SecretsBackend | null = null;
let twitchFetch: FetchFn = globalThis.fetch;
function getSecrets(backend?: SecretsBackend): Secrets {
  if (!secrets) {
    if (!backend && fakeBackendAllowed()) {
      backend = createFakeBackend();
    }
    secretsBackend = backend || selectBackend({ root: ROOT });
    secrets = createSecrets({ root: ROOT, backend: secretsBackend });
    secrets.init();
  }
  return secrets;
}

// Legacy plaintext (local/twitch.json, local/obs.json) is moved into the secrets store once,
// before Twitch and OBS start. Under STREAM_TOOL_NO_CHAT (tests) no network call is made.
// Only the names of moved keys are logged.
let migration: Promise<MigrateResult> | null = null;
function runMigration({ log = console.log, migrateFn = migrate }: { log?: (message: string) => void; migrateFn?: typeof migrate } = {}): Promise<MigrateResult> {
  if (!migration) {
    const s = getSecrets();
    migration = Promise.resolve().then(() => migrateFn({
      root: ROOT, secrets: s, backend: secretsBackend,
      fetch: process.env.STREAM_TOOL_NO_CHAT ? null : twitchFetch, log
    })).catch((e: unknown): MigrateResult => { log(`[migrate] failed: ${errorCode(e) || 'error'}`); return { migrated: [], clientId: 'missing' }; })
      .then((r) => {
        // an already-open panel must see the migrated / recovered state
        try { if (twitch) twitch.refreshStatus(); } catch (e) { log(`[migrate] status refresh failed: ${errorCode(e) || 'error'}`); }
        return r;
      });
  }
  return migration;
}

// Run `start` only after migration settled; nothing it throws can become an unhandled rejection.
function startAfterMigration(start: () => unknown, log: (message: string) => void = console.log): Promise<unknown> {
  return runMigration({ log }).then(() => start())
    .catch((e: unknown) => log(`[start] failed: ${errorCode(e) || 'error'}`));
}

// Test-injection hooks, applied to the first construction only: a fake keystore backend, fetch, WebSocket, logger.
type TwitchDeps = Pick<CreateTwitchOptions, 'fetch' | 'WebSocket' | 'log'> & { secretsBackend?: SecretsBackend };
type ObsDeps = Pick<CreateObsOptions, 'WebSocket' | 'log'> & { secretsBackend?: SecretsBackend };

function getTwitch(deps?: Partial<TwitchDeps>): Twitch {
  if (!twitch) {
    const { secretsBackend: injected, ...rest } = deps || {};
    if (rest.fetch) twitchFetch = rest.fetch;
    twitch = createTwitch({
      root: ROOT, emitEvent, setState, collectBody,
      getGlobals: () => loadState().__global__ || {},
      secrets: getSecrets(injected),
      onLogin: syncChatChannel,
      ...rest
    });
  }
  return twitch;
}
function startTwitch(): Twitch {
  const t = getTwitch();
  if (!process.env.STREAM_TOOL_NO_CHAT) startAfterMigration(() => t.start());
  return t;
}

// OBS camera placement: moves the OBS cam source when a scene's cam settings change.
// Built lazily (no network at import); it only connects when startObs() is called.
let obs: Obs | null = null;
function getObs(deps?: Partial<ObsDeps>): Obs {
  if (!obs) {
    const { secretsBackend: injected, ...rest } = deps || {};
    obs = createObs({
      root: ROOT, emitEvent, collectBody, secrets: getSecrets(injected),
      getState: () => loadState(), getScenes: () => loadScenes(),
      ...rest
    });
  }
  return obs;
}
function startObs(): Obs {
  const o = getObs();
  if (!process.env.STREAM_TOOL_NO_CHAT) startAfterMigration(() => o.start());
  return o;
}

// Third-party alert box URLs (Streamlabs / StreamElements): stored encrypted, served to the scene as a redirect.
let alertEmbed: AlertEmbed | null = null;
function getAlertEmbed(): AlertEmbed {
  if (!alertEmbed) {
    alertEmbed = createAlertEmbed({ secrets: getSecrets(), getGlobals: () => loadState().__global__ || {}, setState, collectBody });
  }
  return alertEmbed;
}
// At start: state.json may have lost the flags while the store kept the URLs (or the other way round).
function startAlertEmbed(): AlertEmbed {
  const e = getAlertEmbed();
  e.reconcile();
  return e;
}

let setupRoutes: ReturnType<typeof createSetupRoutes> | null = null;
function getSetup(): ReturnType<typeof createSetupRoutes> {
  if (!setupRoutes) {
    setupRoutes = createSetupRoutes({
      getState: () => loadState(), setState, collectBody,
      version: (JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf8')) as { version: string }).version, // our own package.json
      getObsStatus: () => getObs().status(),
      getTwitchStatus: () => getTwitch().getStatus().status,
      check: () => runChecks({
        checkTwitch: () => getTwitch().check(),
        checkObs: () => getObs().check(),
        getChannel: () => { const g = (loadState() || {}).__global__; return g && g.chat && g.chat.channel; }
      })
    });
  }
  return setupRoutes;
}

// The chat reads the channel of the logged-in Twitch account: commands only run there. While logged in, that channel
// is the only one; a login overwrites any other saved name, and no write can change it.
function ownChannel(): string | null {
  const s = twitch ? twitch.getStatus().status : null;
  return s && s.state === 'connected' && s.login ? String(s.login).toLowerCase() : null;
}
function syncChatChannel(login: string): void {
  const chatSettings = (loadState().__global__ || {}).chat;
  if (String((chatSettings && chatSettings.channel) || '').toLowerCase() !== login) setState('__global__', 'chat', { ...chatSettings, channel: login });
}

function setState(scene: string | number, keyPath: string, value: unknown, merge?: boolean): StateTree {
  loadState();
  const own = scene === '__global__' ? ownChannel() : null;
  if (own && keyPath === 'chat' && value && typeof value === 'object') value = { ...value, channel: own };
  else if (own && keyPath === 'chat.channel') value = own;
  setNested(state, String(scene) + '.' + keyPath, value);
  writeJSON(STATE_PATH, state);
  const msg = 'data: ' + JSON.stringify({ scene: scene, event: keyPath, keyPath: keyPath, value: value, merge: !!merge }) + '\n\n';
  for (const c of sseClients) c.write(msg);
  if (chat && scene === '__global__' && keyPath === 'chat' && value && (value as { channel?: unknown }).channel) chat.setChannel((value as { channel?: unknown }).channel); // the saved chat settings; setChannel validates the name
  if (obs && scene !== '__global__' && keyPath === 'cam.update') obs.applyScene(String(scene)).catch(() => {});
  return state;
}

function broadcast(scene: string, event: string, payload: unknown, keyPath?: string): StateTree { // keyPath is accepted and ignored (legacy callers)
  loadState();
  setNested(state, String(scene) + '.' + event, payload);
  writeJSON(STATE_PATH, state);
  const msg = 'data: ' + JSON.stringify({ scene: scene, event: event, value: payload }) + '\n\n';
  for (const c of sseClients) c.write(msg);
  return state;
}

function patchState(req: IncomingMessage, res: ServerResponse): void {
  collectBody(req, (err, parsed) => {
     const body = parsed as Partial<StatePatchRequest> | null | undefined; // the request body: every field is checked below
     if (err || !body || !body.keyPath || typeof body.scene === 'undefined' || /(^|\.)(__proto__|constructor|prototype)(\.|$)/.test(body.keyPath)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'scene and keyPath are required' }));
      return;
          }
    setState(body.scene, body.keyPath, body.value, !!body.merge);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
      });
}

function broadcastRequest(req: IncomingMessage, res: ServerResponse): void {
  collectBody(req, (err, parsed) => {
     const body = parsed as Partial<BroadcastRequest & { keyPath: string }>; // the request body; a JSON `null` still throws below, as before
     if (err || !body.scene || !body.event) {
       res.writeHead(400, { 'Content-Type': 'application/json' });
       res.end(JSON.stringify({ error: 'scene and event are required' }));
       return;
          }
    broadcast(body.scene, body.event, body.payload, body.keyPath);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
      });
}

// A countdown is server state: an absolute end time in the server's clock, written when it is (re)started.
// Every view derives the remaining time from it, so a reloaded browser source or another panel tab
// shows the same value instead of starting over.
const MAX_TIMER_SECONDS = 24 * 60 * 60;

function startTimer(req: IncomingMessage, res: ServerResponse): void {
  collectBody(req, (err, parsed) => {
    const body = parsed as Partial<TimerStartRequest> | null | undefined; // the request body: every field is checked below
    const seconds = body && body.seconds;
    if (err || !body || typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 1 || seconds > MAX_TIMER_SECONDS) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'scene and a duration of 1 to ' + MAX_TIMER_SECONDS + ' seconds are required' }));
      return;
    }
    // Only a scene from scenes.json: the name becomes part of a state key path, so anything else (dots,
    // '__proto__', '__global__') must never get that far.
    if (typeof body.scene !== 'string' || !Object.hasOwn(loadScenes(), body.scene)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unknown scene' }));
      return;
    }
    const run: TimerRun = { endsAt: Date.now() + seconds * 1000, seconds };
    setState(body.scene, 'timer.run', run);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, run }));
  });
}

function getState(): StateTree { return loadState(); }

// Handles the shared state API + SSE. Returns true when it handled the request.
function route(req: IncomingMessage, res: ServerResponse): boolean {
  const parsed = new URL(req.url as string, 'http://localhost'); // an incoming HTTP request always has a url
  const p = decodeURIComponent(parsed.pathname);

  // Live update stream
  if (p === '/events') {
     res.writeHead(200, {
         'Content-Type': 'text/event-stream',
         'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
          });
     res.write('\n');
     sseClients.add(res);
     req.on('close', () => sseClients.delete(res));
     return true;
      }

      // Whole state tree (used by the scene runner + control panel on load)
  if (p === '/api/state' && req.method === 'GET') {
     res.writeHead(200, { 'Content-Type': 'application/json' });
     res.end(JSON.stringify(loadState()));
     return true;
       }

      // Nested patch (the rich control-panel save path)
  if (p === '/api/state' && (req.method === 'PATCH' || req.method === 'POST')) {
     patchState(req, res);
     return true;
         }

      // Countdown: start or restart a scene's timer (the server owns its end time)
  if (p === '/api/timer/start' && req.method === 'POST') {
    startTimer(req, res);
    return true;
  }

  // The server's clock, for clients that count down against it
  if (p === '/api/time' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ now: Date.now() }));
    return true;
  }

  // Legacy flat broadcast, kept for the runner's commands
  if (p === '/api/broadcast' && req.method === 'POST') {
     broadcastRequest(req, res);
     return true;
         }

      // Live chat: status + recent history for a (re)loading browser source, plus the panel's
      // test message and clear buttons
  if (p === '/api/chat' && req.method === 'GET') {
     const c = getChat();
     res.writeHead(200, { 'Content-Type': 'application/json' });
     res.end(JSON.stringify({ status: c.getStatus(), messages: c.getHistory() }));
     return true;
       }
  if (p === '/api/chat/test' && req.method === 'POST') {
     collectBody(req, () => {
       getChat().inject(testMessage(testCount++));
       res.writeHead(200, { 'Content-Type': 'application/json' });
       res.end(JSON.stringify({ ok: true }));
     });
     return true;
       }
  if (p === '/api/chat/clear' && req.method === 'POST') {
     collectBody(req, () => {
       getChat().clear();
       res.writeHead(200, { 'Content-Type': 'application/json' });
       res.end(JSON.stringify({ ok: true }));
     });
     return true;
       }

      // Twitch login (/auth/twitch/*) and the setup wizard / status / test alerts (/api/twitch*)
  if (p.indexOf('/auth/twitch/') === 0 || p === '/api/twitch' || p.indexOf('/api/twitch/') === 0) {
     if (getTwitch().route(req, res, parsed)) return true;
       }

      // OBS camera placement: settings, status, apply now
  if (p === '/api/obs' || p === '/api/obs/apply' || p === '/api/obs/test') {
     if (getObs().route(req, res, parsed)) return true;
       }

      // First-run setup record
  if (p === '/api/setup' || p === '/api/setup/check') {
     if (getSetup().route(req, res, parsed)) return true;
       }

      // The user's logo / background uploads (public/brand/)
  if (brandFiles.route(req, res, parsed)) return true;

      // Where the bundled stinger lives, for the panel's Transition card (Streamlabs / OBS
      // stingers take a video file path, not a URL)
  if (p === '/api/brand' && req.method === 'GET') {
     const stingerPath = path.join(ROOT, 'public', 'stinger', 'stinger.webm');
     res.writeHead(200, { 'Content-Type': 'application/json' });
     res.end(JSON.stringify({
       stingerPath: stingerPath,
       stingerExists: fs.existsSync(stingerPath),
       transitionPointMs: 380,
       durationMs: 650
     }));
     return true;
       }

      // List configured scenes
  if (p === '/api/scenes' && req.method === 'GET') {
     res.writeHead(200, { 'Content-Type': 'application/json' });
     res.end(JSON.stringify(loadScenes()));
     return true;
       }

  // Third-party alert box: stored URL flags, save / remove, and the redirect the scene's iframe loads
  if (p.indexOf('/api/alerts/embed') === 0) {
    if (getAlertEmbed().route(req, res, parsed)) return true;
  }

  return false;
}

export {
  route, getState, setState, broadcast, emitEvent, getChat, startChat, getTwitch, getSecrets, runMigration, startAfterMigration, fakeBackendAllowed, startTwitch, getObs, startObs, startAlertEmbed, sseClients,
  state, scenesConfig
};
