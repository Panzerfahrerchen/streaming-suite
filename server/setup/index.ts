import type { IncomingMessage, ServerResponse } from 'http';
import type { ObsStatus, SetupCheckResult, SetupRecord, SetupSnapshot, StateTree, TwitchStatus } from '../../shared/types.js';
import { guard, originGuard } from '../guard.js';
import type { CollectBody } from '../http.js';

const KEYS: Record<string, 'boolean' | 'string'> = { started: 'boolean', completed: 'boolean', lastVersion: 'string' };

function json(res: ServerResponse, status: number, obj: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

export interface DeriveSetupInput {
  state: StateTree | undefined;
  obs: Pick<ObsStatus, 'hasPassword'> | undefined;
  twitch: Pick<TwitchStatus, 'state'> | undefined;
  version: string;
}

function deriveSetup({ state, obs, twitch, version }: DeriveSetupInput): SetupSnapshot {
  const s = (state && state.__global__ && state.__global__.setup) || {};
  const channel = state && state.__global__ && state.__global__.chat && state.__global__.chat.channel;
  const twitchState = twitch && twitch.state;
  const configured = !!(obs && obs.hasPassword)
    || twitchState === 'connected' || twitchState === 'expired' || twitchState === 'keystore'
    || (typeof channel === 'string' && channel.trim() !== '');
  return {
    completed: s.completed === true,
    started: s.started === true,
    lastVersion: typeof s.lastVersion === 'string' ? s.lastVersion : null,
    version,
    configured
  };
}

export interface SetupRoutesOptions {
  getState: () => StateTree | undefined;
  setState: (scene: string, keyPath: string, value: unknown) => unknown;
  getObsStatus: () => ObsStatus | undefined;
  getTwitchStatus: () => TwitchStatus | undefined;
  check: () => Promise<SetupCheckResult>;
  version: string;
  collectBody: CollectBody;
}

function createSetupRoutes({ getState, setState, getObsStatus, getTwitchStatus, check, version, collectBody }: SetupRoutesOptions): { route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean } {
  const snapshot = () => deriveSetup({ state: getState(), obs: getObsStatus(), twitch: getTwitchStatus(), version });

  function route(req: IncomingMessage, res: ServerResponse, parsedUrl: URL): boolean {
    const p = parsedUrl.pathname;
    if (p !== '/api/setup' && p !== '/api/setup/check') return false;
    const denied = guard(req);
    if (denied) { json(res, denied[0], { error: denied[1] }); return true; }
    if (p === '/api/setup/check') {
      if (req.method !== 'GET') return false;
      const bad = originGuard(req);
      if (bad) { json(res, bad[0], { error: bad[1] }); return true; }
      Promise.resolve().then(() => check()).then((r) => json(res, 200, r), () => json(res, 500, { error: 'internal' }));
      return true;
    }
    if (req.method === 'GET') { json(res, 200, snapshot()); return true; }
    if (req.method === 'POST') {
      collectBody(req, (err, body) => {
        if (err || !body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: 'invalid JSON body' });
        const b = body as Record<string, unknown>; // a plain object, checked just above
        const bad = Object.keys(b).some((k) => !(k in KEYS) || typeof b[k] !== KEYS[k]);
        if (bad) return json(res, 400, { error: 'unknown key or wrong type' });
        const current: SetupRecord = getState()?.__global__?.setup || {};
        const next: SetupRecord = { ...current, ...(b as SetupRecord) }; // keys and types were validated against KEYS above
        if (b.completed === true && !('lastVersion' in b)) next.lastVersion = version;
        setState('__global__', 'setup', next);
        json(res, 200, snapshot());
      });
      return true;
    }
    return false;
  }
  return { route };
}

export { deriveSetup, createSetupRoutes };
