import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { SecretsUnavailableError, type SecretsBackend } from '../index.js';
import type { ExecFn } from './index.js';
import { errorCode } from '../../errors.js';

const TIMEOUT_MS = 60000;
const TIMEOUT_MSG = 'DPAPI did not answer in time';
// `killed` is set on the error execFileSync throws when its timeout kills the child; read it without assuming the error's shape
const isTimeout = (e: unknown): boolean => !!e && (errorCode(e) === 'ETIMEDOUT' || (e as { killed?: unknown }).killed === true);

// Plaintext key / blob travels over stdin only, never on the command line.
const script = (method: 'Protect' | 'Unprotect') =>
  "$ErrorActionPreference='Stop';" +
  'Add-Type -AssemblyName System.Security;' +
  '$in=[Console]::In.ReadToEnd().Trim();' +
  `$out=[Security.Cryptography.ProtectedData]::${method}([Convert]::FromBase64String($in),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);` +
  '[Console]::Out.Write([Convert]::ToBase64String($out))';

// execFileSync's overloads are wider than ExecFn; every caller wraps the result in String()
function createWin32Backend({ root, exec = execFileSync as ExecFn, env = process.env }: { root: string; exec?: ExecFn; env?: NodeJS.ProcessEnv }): SecretsBackend {
  const dir = path.join(root, 'local');
  const blobFile = path.join(dir, 'masterkey.dpapi');
  const exe = env.SystemRoot
    ? `${env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
    : 'powershell.exe';
  const ps = (method: 'Protect' | 'Unprotect', input: string) =>
    String(exec(exe, ['-NoProfile', '-NonInteractive', '-Command', script(method)],
      { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: TIMEOUT_MS })).trim();
  return {
    name: 'dpapi',
    getMasterKey() {
      if (!fs.existsSync(blobFile)) return null;
      try {
        const key = Buffer.from(ps('Unprotect', fs.readFileSync(blobFile, 'utf8')), 'base64');
        return key.length === 32 ? key : null;
      } catch (e) {
        throw new SecretsUnavailableError(isTimeout(e) ? TIMEOUT_MSG : 'DPAPI could not unprotect the master key');
      }
    },
    createMasterKey() {
      const key = crypto.randomBytes(32);
      try {
        const blob = ps('Protect', key.toString('base64'));
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(blobFile, blob, { mode: 0o600 });
      } catch (e) {
        throw new SecretsUnavailableError(isTimeout(e) ? TIMEOUT_MSG : 'DPAPI could not protect the master key');
      }
      return key;
    },
  };
}

export { createWin32Backend };
