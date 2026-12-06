import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { SecretsUnavailableError, type SecretsBackend } from '../index.js';
import type { ExecFn } from './index.js';
import { errorCode } from '../../errors.js';

const TIMEOUT_MS = 60000;
const ITEM_MISSING = 44; // errSecItemNotFound exit status of /usr/bin/security

const TIMEOUT_MSG = 'Keychain did not answer in time';
// `killed` is set on the error execFileSync throws when its timeout kills the child; read it without assuming the error's shape
const isTimeout = (e: unknown): boolean => !!e && (errorCode(e) === 'ETIMEDOUT' || (e as { killed?: unknown }).killed === true);

// execFileSync's overloads are wider than ExecFn; every caller wraps the result in String()
function createDarwinBackend({ exec = execFileSync as ExecFn, service = 'stream-tool', account = 'master-key' }: { exec?: ExecFn; service?: string; account?: string } = {}): SecretsBackend {
  const run = (args: string[]) => exec('/usr/bin/security', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: TIMEOUT_MS });
  return {
    name: 'keychain',
    getMasterKey() {
      let out: string | Buffer;
      try {
        out = run(['find-generic-password', '-s', service, '-a', account, '-w']);
      } catch (e) {
        if (e && (e as { status?: unknown }).status === ITEM_MISSING) return null; // `security` exits 44 for a missing item
        if (isTimeout(e)) throw new SecretsUnavailableError(TIMEOUT_MSG);
        throw new SecretsUnavailableError('Keychain access denied or locked');
      }
      const key = Buffer.from(String(out).trim(), 'base64');
      return key.length === 32 ? key : null;
    },
    createMasterKey() {
      const key = crypto.randomBytes(32);
      try {
        run(['add-generic-password', '-s', service, '-a', account, '-U', '-w', key.toString('base64')]);
      } catch (e) {
        throw new SecretsUnavailableError(isTimeout(e) ? TIMEOUT_MSG : 'Keychain access denied or locked');
      }
      return key;
    },
  };
}

export { createDarwinBackend };
