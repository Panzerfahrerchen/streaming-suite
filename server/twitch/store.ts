import fs from 'fs';
import path from 'path';
import { APP_ROOT } from '../appRoot.js';
import type { TwitchInfo } from '../../shared/types.js';
import { errorCode } from '../errors.js';
import type { Secrets, SecretName } from '../secrets/index.js';

// What local/twitch.json plus the secrets store hold for the Twitch login. Everything is optional:
// a fresh install has none of it, and the file is user-editable.
export interface StoredTwitch {
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  userId?: string;
  login?: string;
  scopes?: string[];
  obtainedAt?: number;
  [other: string]: unknown;
}

type SecretKey = 'clientSecret' | 'accessToken' | 'refreshToken';

const TOKEN_KEYS = ['accessToken', 'refreshToken', 'userId', 'login', 'scopes', 'obtainedAt'];
// These live only in the encrypted secrets store, never in local/twitch.json.
const SECRET_NAMES: Record<SecretKey, SecretName> = {
  clientSecret: 'twitch.clientSecret',
  accessToken: 'twitch.accessToken',
  refreshToken: 'twitch.refreshToken',
};

// Non-secret fields (clientId, userId, login, scopes, ...) are kept in local/twitch.json;
// clientSecret and the tokens go through `secrets`.
const SECRET_KEYS = Object.keys(SECRET_NAMES) as SecretKey[]; // Object.keys loses the key type

export interface Store {
  getConfig(): TwitchInfo['config'];
  load(): StoredTwitch;
  save(patch: StoredTwitch): void;
  clearTokens(): void;
  secretsStatus(): ReturnType<Secrets['status']>;
}

function createStore({ root, secrets }: { root: string; secrets: Secrets }): Store {
  const dir = path.join(root, 'local');
  const file = path.join(dir, 'twitch.json');
  const committed = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'config', 'twitch.json'), 'utf8')) as Pick<TwitchInfo['config'], 'redirectUri' | 'scopes'>; // config/twitch.json, committed with the app

  function loadFile(): StoredTwitch {
    try {
      const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as StoredTwitch) : {}; // a plain object, checked on this line
    } catch { return {}; }
  }

  // file fields plus the secrets that are present; a legacy secret still in the file is ignored
  function load(): StoredTwitch {
    const out = loadFile();
    for (const k of SECRET_KEYS) delete out[k];
    for (const k of SECRET_KEYS) {
      const v = secrets.get(SECRET_NAMES[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  function write(obj: StoredTwitch): StoredTwitch {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
    return obj;
  }

  function save(patch: StoredTwitch): void {
    const plain: StoredTwitch = { ...patch };
    const secret: Partial<Record<SecretKey, string>> = {};
    for (const k of SECRET_KEYS) {
      if (k in plain) {
        // a malformed token response must not throw: only real strings are stored
        const v = plain[k];
        if (typeof v === 'string') secret[k] = v;
        delete plain[k];
      }
    }
    // secrets first: if the keystore is unavailable this throws before anything is written
    for (const k of SECRET_KEYS) { const v = secret[k]; if (v !== undefined) secrets.set(SECRET_NAMES[k], v); }
    const base = loadFile();
    // keystore down: legacy plaintext secrets stay in the file until migration can move them
    if (secrets.status().state !== 'unavailable') for (const k of SECRET_KEYS) delete base[k];
    write({ ...base, ...plain });
  }

  function clearTokens(): void {
    const s = loadFile();
    const keep: StoredTwitch = {};
    if (secrets.status().state === 'unavailable') {
      for (const k of SECRET_KEYS) if (k in s) keep[k] = s[k];
    }
    for (const k of TOKEN_KEYS) delete s[k];
    for (const k of SECRET_KEYS) delete s[k];
    write({ ...s, ...keep });
    try {
      secrets.delete(SECRET_NAMES.accessToken);
      secrets.delete(SECRET_NAMES.refreshToken);
    } catch (e) {
      if (errorCode(e) !== 'SECRETS_UNAVAILABLE') throw e;
    }
  }

  // the Client ID is user config: only from local/twitch.json, '' until the user enters one
  function getConfig(): TwitchInfo['config'] {
    const { clientId } = loadFile();
    return { ...committed, clientId: typeof clientId === 'string' ? clientId : '' };
  }

  function secretsStatus(): ReturnType<Secrets['status']> { return secrets.status(); }

  return { getConfig, load, save, clearTokens, secretsStatus };
}

export { createStore };
