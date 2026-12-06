import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import type { ObsApplyResponse, ObsSettings, ObsStatus, SceneSlices, ScenesConfig, StateTree } from '../../shared/types.js';
import type { WebSocketCtor } from '../chat/client.js';
import { errorMessage } from '../errors.js';
import type { CollectBody } from '../http.js';
import { redact } from '../secrets/redact.js';
import type { Secrets } from '../secrets/index.js';
import { ObsClient } from './client.js';
import { camFrame, type Frame } from './frames.js';
import { testObsConnection } from './test.js';
import { guard } from '../guard.js';

// OBS must run on the same computer as the tool, so the host is fixed; neither obs.json nor a request can change it.
const OBS_HOST = '127.0.0.1';
const DEFAULTS = { port: 4455, source: '' };

export type ApplyResult = ObsApplyResponse['results'][number];

// What the update check needs from OBS.
export interface ObsCheck {
  ok: boolean;
  error?: string;
  cameraFound: boolean | null;
  host: string;
  port: number;
  source: string;
}

export interface CreateObsOptions {
  root: string;
  secrets: Secrets; // createObs still throws when it is missing, for callers without types (and its test)
  getState: () => StateTree | undefined;
  getScenes: () => ScenesConfig | undefined;
  emitEvent?: (scene: string, event: string, value: unknown) => void;
  collectBody: CollectBody;
  log?: (message: string) => void;
  WebSocket?: WebSocketCtor;
}

export interface Obs {
  start(): void;
  stop(): void;
  applyScene(sceneId: string): Promise<ApplyResult>;
  applyAll(): Promise<ApplyResult[]>;
  route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean;
  status(): ObsStatus;
  check(): Promise<ObsCheck>;
}

// local/obs.json: user-editable, so everything is optional and may be the wrong type
type StoredObs = Partial<ObsSettings> & Record<string, unknown>;

function json(res: ServerResponse, status: number, obj: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
// Moves the cam source in OBS to the frame the scene layout gives it, so the position picked in
// the panel needs no manual work in OBS. Port/source live in local/obs.json; the password in the encrypted store.
function createObs({ root, secrets, getState, getScenes, emitEvent = () => {}, collectBody, log = console.log, WebSocket = globalThis.WebSocket as unknown as WebSocketCtor | undefined }: CreateObsOptions): Obs { // the global WebSocket is structurally a SocketLike
  if (!secrets) throw new Error('createObs requires a secrets store');
  const file = path.join(root, 'local', 'obs.json');
  const load = (): StoredObs => {
    try {
      const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as StoredObs) : {}; // a plain object, checked on this line
    } catch (e) { return {}; }
  };
  const save = (obj: StoredObs): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  };
  const settings = (): ObsSettings & { password: string | undefined } => {
    const rest = load();
    delete rest.password; // a legacy password in the file is ignored until migration removes it
    return { ...DEFAULTS, ...rest, host: OBS_HOST, password: secrets.get('obs.password') };
  };

  const client = new ObsClient({
    WebSocket, log,
    onStatus: (s) => {
      emitEvent('__global__', 'obs.status', s);
      if (s.state === 'connected') applyAll().catch(() => {});
    }
  });
  const configure = () => { const s = settings(); client.configure({ host: s.host, port: s.port, password: s.password }); };

  // scene id -> {obsScene, frame} for scenes that have a cam frame, else null
  function target(sceneId: string): { obsScene: string; frame: Frame } | null {
    const entry = (getScenes() || {})[sceneId];
    if (!entry || !Array.isArray(entry.usables) || !entry.usables.some((u) => typeof u === 'object' && u !== null && u.usable === 'cam')) return null;
    // only the nested form the server writes; a flat seeded 'cam.update' is not seen here (known issue)
    const stored = ((getState() || {})[sceneId] as SceneSlices | undefined)?.cam?.update || {}; // a scene id from scenes.json, never '__global__'
    const position = stored.position || (entry.layout === 'game' ? 'bottom-left' : undefined);
    const frame = camFrame(entry.layout, position);
    return frame ? { obsScene: String(stored.obsScene || entry.name || sceneId), frame } : null;
  }

  async function applyScene(sceneId: string): Promise<ApplyResult> {
    const t = target(sceneId);
    const { source } = settings();
    if (!t || !source || client.getStatus().state !== 'connected') return { scene: sceneId, ok: false, skipped: true };
    try {
      const { baseWidth, baseHeight } = await client.request<{ baseWidth: number; baseHeight: number }>('GetVideoSettings');
      const { sceneItemId } = await client.request<{ sceneItemId: number }>('GetSceneItemId', { sceneName: t.obsScene, sourceName: source });
      const k = baseWidth / 1920;
      const kv = baseHeight / 1080;
      await client.request('SetSceneItemTransform', {
        sceneName: t.obsScene, sceneItemId,
        sceneItemTransform: {
          positionX: t.frame.left * k, positionY: t.frame.top * kv, rotation: 0, alignment: 5,
          boundsType: 'OBS_BOUNDS_SCALE_OUTER', boundsAlignment: 0,
          boundsWidth: t.frame.width * k, boundsHeight: t.frame.height * kv,
          cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0
        }
      });
      return { scene: sceneId, ok: true };
    } catch (e) {
      let pw: string | undefined;
      try { pw = secrets.get('obs.password'); } catch { /* keystore unavailable: token-shape redaction only */ }
      const msg = redact(errorMessage(e), [pw]);
      log(`[obs] could not place the camera for ${sceneId}: ${msg}`);
      return { scene: sceneId, ok: false, error: msg };
    }
  }
  const applyAll = () => Promise.all(Object.keys(getScenes() || {}).filter((id) => target(id)).map(applyScene));

  function status(): ObsStatus {
    const s = settings();
    return { ...client.getStatus(), config: { host: s.host, port: s.port, source: s.source }, hasPassword: !!s.password, secrets: { state: secrets.status().state, backend: secrets.status().backend } };
  }

  // Update check: tests the stored settings with a temporary client (the live one stays untouched).
  async function check(): Promise<ObsCheck> {
    const { host, port, source, password } = settings();
    const base = { host, port, source };
    const r = await testObsConnection({ host, port, password, source }, { WebSocket, log, requireAuth: false });
    return { ok: r.ok, ...(r.error ? { error: redact(r.error, [password]) } : {}), cameraFound: r.cameraFound, ...base };
  }

  function route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean {
    const p = parsedUrl.pathname;
    const denied = guard(req);
    if (denied) { json(res, denied[0], { error: denied[1] }); return true; }
    if (p === '/api/obs' && req.method === 'GET') { json(res, 200, status()); return true; }
    if (p === '/api/obs' && req.method === 'POST') {
      collectBody(req, (err, body) => {
        if (err || !body || typeof body !== 'object') return json(res, 400, { error: 'invalid JSON body' });
        const b = body as Record<string, unknown>; // a plain object, checked just above
        const port = Number(b.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof b.source !== 'string') {
          return json(res, 400, { error: 'port and source are required' });
        }
        if (secrets.status().state === 'unavailable') return json(res, 503, { error: 'keystore unavailable' });
        const typed = typeof b.password === 'string' && b.password !== '';
        if (!typed && !settings().password) return json(res, 400, { error: 'password required' });
        try {
          if (typeof b.password === 'string' && b.password !== '') secrets.set('obs.password', b.password);
        } catch (e) { return json(res, 503, { error: 'keystore unavailable' }); }
        const { host: _ignored, ...kept } = load(); // an old obs.json may still name a host; it is dropped on save
        save({ ...kept, port, source: b.source.trim() });
        configure();
        json(res, 200, { ok: true });
        // saved while already connected: place the cam with the new source name right away
        applyAll().catch(() => {});
      });
      return true;
    }
    if (p === '/api/obs/test' && req.method === 'POST') {
      collectBody(req, (err, body) => {
        if (err || !body || typeof body !== 'object') return json(res, 400, { error: 'invalid JSON body' });
        const b = body as Record<string, unknown>; // a plain object, checked just above
        const port = Number(b.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535 || (b.source != null && typeof b.source !== 'string')) {
          return json(res, 400, { error: 'port and source are required' });
        }
        let stored: string | undefined;
        try { stored = secrets.get('obs.password'); } catch (e) { /* keystore unavailable: only a typed password works */ }
        const password = typeof b.password === 'string' && b.password !== '' ? b.password : stored;
        if (!password) return json(res, 400, { error: 'password required' });
        testObsConnection({ host: OBS_HOST, port, password, source: (b.source || '').trim() }, { WebSocket, log })
          .then((r) => json(res, 200, { ...r, ...(r.error ? { error: redact(r.error, [password]) } : {}) }))
          .catch(() => json(res, 500, { error: 'internal' }));
      });
      return true;
    }
    if (p === '/api/obs/apply' && req.method === 'POST') {
      collectBody(req, () => { applyAll().then((results) => json(res, 200, { results })).catch(() => json(res, 500, { error: 'internal' })); });
      return true;
    }
    return false;
  }

  return { start() { configure(); client.start(); }, stop: () => client.stop(), applyScene, applyAll, route, status, check };
}

export { createObs };
