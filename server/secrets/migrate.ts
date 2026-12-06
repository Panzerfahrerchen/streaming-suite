import fs from 'node:fs';
import path from 'node:path';
import type { FetchFn } from '../http.js';
import { createSecrets, type Secrets, type SecretsBackend, type SecretName } from './index.js';

// The legacy plaintext files under local/: JSON key -> the secret name it moves to.
const LEGACY: Record<'twitch.json' | 'obs.json', Record<string, SecretName>> = {
  'twitch.json': { clientSecret: 'twitch.clientSecret', accessToken: 'twitch.accessToken', refreshToken: 'twitch.refreshToken' },
  'obs.json': { password: 'obs.password' },
};

type Json = Record<string, unknown>;

export interface MigrateResult {
  migrated: SecretName[];
  clientId: 'missing' | 'kept' | 'recovered';
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function readJson(file: string): Json | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null; // a plain JSON object, checked on this line
  } catch {
    return null;
  }
}

function scrubAndDelete(file: string): void {
  try {
    fs.writeFileSync(file, Buffer.alloc(fs.statSync(file).size));
  } catch { /* best effort */ }
  try { fs.unlinkSync(file); } catch { /* ignore */ }
}

function rewrite(file: string, obj: Json): void {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw e;
  }
}

async function recoverClientId({ root, obj, token, fetch }: { root: string; obj: Json; token: unknown; fetch: FetchFn | null }): Promise<{ id: string } | null> {
  if (isStr(obj.clientIdOverride)) return { id: obj.clientIdOverride };
  const committed = readJson(path.join(root, 'config', 'twitch.json'));
  if (committed && isStr(committed.clientId)) return { id: committed.clientId };
  if (isStr(token) && typeof fetch === 'function') {
    try {
      const res = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(5000) });
      if (res && res.ok) {
        const body = (await res.json()) as { client_id?: unknown } | null; // Twitch's validate response
        if (body && isStr(body.client_id)) return { id: body.client_id };
      }
    } catch { /* fall through to missing */ }
  }
  return null;
}

// `backend` is the same keystore backend `secrets` was built with; it is needed to open a fresh
// copy of the encrypted file for the read-back compare.
export interface MigrateOptions {
  root: string;
  secrets: Secrets;
  backend?: SecretsBackend | null;
  fetch?: FetchFn | null; // null: no network (tests)
  log?: (message: string) => void;
}

async function migrate({ root, secrets, backend, fetch = globalThis.fetch, log = () => {} }: MigrateOptions): Promise<MigrateResult> {
  const result: MigrateResult = { migrated: [], clientId: 'missing' };
  const st = secrets.status().state;
  if (st !== 'ready' && st !== 'insecure') return result;
  if (!backend) { log('[migrate] no backend given, skipping'); return result; }
  const dir = path.join(root, 'local');

  for (const name of Object.keys(LEGACY) as (keyof typeof LEGACY)[]) { // Object.keys loses the key type; LEGACY has exactly these two
    const file = path.join(dir, name);
    // leftover temp files from an interrupted write may hold plaintext
    try {
      for (const f of fs.readdirSync(dir)) {
        if (f.startsWith(`${name}.`) && f.endsWith('.tmp')) scrubAndDelete(path.join(dir, f));
      }
    } catch { /* no local dir */ }

    if (!fs.existsSync(file)) continue;
    const obj = readJson(file);
    if (!obj) { log(`[migrate] ${name} is not usable JSON, left untouched`); continue; }

    const found = Object.entries(LEGACY[name]).flatMap(([k, sn]) => {
      const v = obj[k];
      return isStr(v) ? [[k, sn, v] as const] : [];
    });
    if (found.length) {
      let ok: boolean;
      try {
        for (const [, sn, v] of found) secrets.set(sn, v);
        const fresh = createSecrets({ root, backend, log: () => {} });
        fresh.init();
        ok = found.every(([, sn, v]) => fresh.get(sn) === v);
      } catch {
        ok = false;
      }
      if (!ok) { log(`[migrate] could not verify secrets for ${name}, legacy file kept`); continue; }
    }

    const next = { ...obj };
    for (const [k] of found) delete next[k];

    if (name === 'twitch.json') {
      if (isStr(next.clientId)) {
        result.clientId = 'kept';
        delete next.clientIdOverride;
      } else {
        const token = isStr(obj.accessToken) ? obj.accessToken : secrets.get('twitch.accessToken');
        const rec = await recoverClientId({ root, obj: next, token, fetch });
        // the user may have saved a Client ID while we awaited; theirs wins
        const cur = readJson(file);
        if (cur && isStr(cur.clientId)) {
          next.clientId = cur.clientId;
          delete next.clientIdOverride;
          result.clientId = 'kept';
        } else if (rec) {
          next.clientId = rec.id;
          delete next.clientIdOverride;
          result.clientId = 'recovered';
        }
      }
    }

    if (JSON.stringify(next) !== JSON.stringify(obj)) {
      if (Object.keys(next).length === 0) scrubAndDelete(file);
      else rewrite(file, next);
    }
    for (const [, sn] of found) result.migrated.push(sn);
  }
  if (result.migrated.length) log(`[migrate] moved to encrypted store: ${result.migrated.join(', ')}`);
  return result;
}

export { migrate };
