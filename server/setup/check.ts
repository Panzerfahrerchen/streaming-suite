// Update check: runs the Twitch and OBS checks together and shapes the three wizard rows.
// Never rejects; a throwing or slow check only turns its own row into a problem. No secrets leave here.
import type { SetupCheckResult } from '../../shared/types.js';
import { errorCode } from '../errors.js';
import type { ObsCheck } from '../obs/index.js';
import type { TwitchCheck } from '../twitch/index.js';

const TIMEOUT = Symbol('timeout');

function withTimeout<T>(promiseFn: () => T | Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<typeof TIMEOUT>((resolve) => { timer = setTimeout(() => resolve(TIMEOUT), ms); });
  return Promise.race([Promise.resolve().then(promiseFn), timeout]).finally(() => clearTimeout(timer)); // the Promise executor ran synchronously, so timer is set
}

function twitchRow(r: TwitchCheck | null | undefined, channel: unknown): SetupCheckResult['twitch'] {
  const state = r && r.state;
  if (state === 'keystore') return { status: 'problem', code: 'keystore' };
  if (state === 'expired') return { status: 'problem', code: 'expired' };
  if (state === 'setup' || state === 'disconnected') {
    const c = typeof channel === 'string' ? channel.trim() : '';
    return c ? { status: 'ok', code: 'anonymous', channel: c } : { status: 'problem', code: 'none' };
  }
  if (r && r.ok) return { status: 'ok', code: 'login', login: r.login };
  return { status: 'problem', code: r && r.network === 'failing' ? 'network' : 'invalid' };
}

export interface RunChecksOptions {
  checkTwitch: () => Promise<TwitchCheck>;
  checkObs: () => Promise<ObsCheck>;
  getChannel: () => unknown; // the saved chat channel: whatever is stored
  timeoutMs?: number;
}

// One finished check: its value (or the timeout marker), or what it rejected with.
type Settled<T> = { value: T | typeof TIMEOUT; error?: undefined } | { value?: undefined; error: unknown };

async function runChecks({ checkTwitch, checkObs, getChannel, timeoutMs = 12000 }: RunChecksOptions): Promise<SetupCheckResult> {
  const settle = <T>(fn: () => Promise<T>): Promise<Settled<T>> => withTimeout(fn, timeoutMs).then((value): Settled<T> => ({ value }), (error: unknown): Settled<T> => ({ error }));
  const [t, o] = await Promise.all([settle(checkTwitch), settle(checkObs)]);

  let twitch: SetupCheckResult['twitch'];
  if (t.value === TIMEOUT) twitch = { status: 'problem', code: 'timeout' };
  else if (t.error) twitch = { status: 'problem', code: errorCode(t.error) === 'SECRETS_UNAVAILABLE' ? 'keystore' : 'invalid' };
  else {
    let channel: unknown = '';
    try { channel = getChannel(); } catch { /* no channel */ }
    twitch = twitchRow(t.value, channel);
  }

  let obs: SetupCheckResult['obs'];
  let camera: SetupCheckResult['camera'];
  if (o.value === TIMEOUT || o.error || !o.value) {
    obs = { status: 'problem', error: o.value === TIMEOUT ? 'timeout' : 'OBS check failed' };
    camera = { status: 'problem', code: 'obs-unreachable' };
  } else {
    const r = o.value;
    const { host, port, source } = r;
    if (r.ok) {
      obs = { status: 'ok', host, port };
      camera = !source ? { status: 'neutral', code: 'no-source' }
        : r.cameraFound ? { status: 'ok', source } : { status: 'problem', source, code: 'not-found' };
    } else {
      obs = { status: 'problem', host, port, error: r.error };
      camera = { status: 'problem', ...(source ? { source } : {}), code: 'obs-unreachable' };
    }
  }
  return { twitch, obs, camera };
}

export { runChecks };
