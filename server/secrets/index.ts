import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { errorMessage } from '../errors.js';

export type SecretName =
  | 'twitch.clientSecret' | 'twitch.accessToken' | 'twitch.refreshToken'
  | 'obs.password' | 'streamlabs.token' | 'streamelements.token'
  | 'alerts.donationUrl' | 'alerts.fullUrl';

export type SecretsState = 'ready' | 'insecure' | 'unavailable';

// Where the 32-byte master key lives (OS keystore, a dev file, or an in-memory fake in tests).
export interface SecretsBackend {
  name: string;
  insecure?: boolean;
  denied?: boolean; // the fake backend can be told to refuse
  getMasterKey(): Buffer | null;
  createMasterKey(): Buffer;
}

export interface SecretsStatus {
  state: SecretsState;
  backend: string;
  reason?: string; // never sent over the API
}

export interface Secrets {
  init(): void;
  get(name: SecretName): string | undefined;
  set(name: SecretName, value: string): void;
  delete(name: SecretName): void;
  status(): SecretsStatus;
}

interface Envelope { v: 1; iv: string; tag: string; data: string }
type Payload = Partial<Record<SecretName, string>>;

const NAMES = new Set<string>([
  'twitch.clientSecret', 'twitch.accessToken', 'twitch.refreshToken',
  'obs.password', 'streamlabs.token', 'streamelements.token',
  'alerts.donationUrl', 'alerts.fullUrl',
]);

class SecretsUnavailableError extends Error {
  code: string;
  constructor(message = 'secrets unavailable') {
    super(message);
    this.name = 'SecretsUnavailableError';
    this.code = 'SECRETS_UNAVAILABLE';
  }
}

function checkName(name: string): asserts name is SecretName {
  if (!NAMES.has(name)) throw new TypeError(`unknown secret name: ${name}`);
}

function encrypt(key: Buffer, obj: Payload): Envelope {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}

function decrypt(key: Buffer, env: Partial<Envelope> | null): Payload {
  if (!env || env.v !== 1) throw new Error('unsupported secrets file version');
  if (typeof env.iv !== 'string' || typeof env.tag !== 'string' || typeof env.data !== 'string') throw new Error('malformed secrets envelope');
  const iv = Buffer.from(env.iv, 'base64');
  const tag = Buffer.from(env.tag, 'base64');
  if (iv.length !== 12) throw new Error('bad IV length');
  if (tag.length !== 16) throw new Error('bad auth tag length');
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  const plain = Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]).toString('utf8');
  const obj: unknown = JSON.parse(plain);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('bad secrets payload');
  return obj as Payload; // a plain object; the values were written by set(), which only stores strings
}

export interface CreateSecretsOptions {
  root: string;
  backend: SecretsBackend;
  log?: (message: string) => void;
}

function createSecrets({ root, backend, log = console.log }: CreateSecretsOptions): Secrets {
  const dir = path.join(root, 'local');
  const file = path.join(dir, 'secrets.json');
  let state: SecretsState = 'unavailable';
  let reason: string | undefined = 'not initialised';
  let key: Buffer | null = null;
  let cache: Payload = {};

  function fail(msg: string): void {
    state = 'unavailable';
    reason = msg;
    key = null;
    cache = {};
    log(`[secrets] unavailable: ${msg}`);
  }

  function init(): void {
    try {
      const exists = fs.existsSync(file);
      let k = backend.getMasterKey();
      if (!k) {
        if (exists) return fail('master key missing for existing secrets file');
        k = backend.createMasterKey();
      }
      if (!Buffer.isBuffer(k) || k.length !== 32) return fail('invalid master key');
      if (exists) {
        try {
          cache = decrypt(k, JSON.parse(fs.readFileSync(file, 'utf8')));
        } catch (e) {
          return fail(`cannot decrypt secrets file (${errorMessage(e)})`);
        }
      } else {
        cache = {};
      }
      key = k;
      state = backend.insecure ? 'insecure' : 'ready';
      reason = undefined;
    } catch (e) {
      fail(e instanceof SecretsUnavailableError ? e.message : `backend error (${errorMessage(e)})`);
    }
  }

  function persist(next: Payload): void {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      if (!key) throw new SecretsUnavailableError('secrets unavailable'); // writable() has checked the state
      fs.writeFileSync(tmp, JSON.stringify(encrypt(key, next)), { mode: 0o600 });
      fs.chmodSync(tmp, 0o600);
      fs.renameSync(tmp, file);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
      throw e;
    }
    cache = next;
  }

  function writable(): void {
    if (state !== 'ready' && state !== 'insecure') {
      throw new SecretsUnavailableError(reason || 'secrets unavailable');
    }
  }

  return {
    init,
    get(name: SecretName) {
      checkName(name);
      return state === 'unavailable' ? undefined : cache[name];
    },
    set(name: SecretName, value: string) {
      checkName(name);
      writable();
      if (typeof value !== 'string') throw new TypeError('secret value must be a string');
      persist({ ...cache, [name]: value });
    },
    delete(name: SecretName) {
      checkName(name);
      writable();
      if (!(name in cache)) return;
      const next = { ...cache };
      delete next[name];
      persist(next);
    },
    status() {
      const s: SecretsStatus = { state, backend: backend.name };
      if (reason) s.reason = reason;
      return s;
    },
  };
}

export { createSecrets, SecretsUnavailableError };
