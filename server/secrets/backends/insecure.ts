import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SecretsUnavailableError, type SecretsBackend } from '../index.js';

// Dev-only: the key sits next to the secrets file, so this protects nothing.
function createInsecureBackend({ root }: { root: string }): SecretsBackend {
  const dir = path.join(root, 'local');
  const file = path.join(dir, 'masterkey.insecure');
  return {
    name: 'insecure',
    insecure: true,
    getMasterKey() {
      if (!fs.existsSync(file)) return null;
      let key: Buffer | null;
      try { key = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64'); } catch { key = null; }
      if (!key || key.length !== 32) throw new SecretsUnavailableError('insecure master key file is invalid');
      return key;
    },
    createMasterKey() {
      const key = crypto.randomBytes(32);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(file, key.toString('base64'), { mode: 0o600 });
      fs.chmodSync(file, 0o600);
      return key;
    },
  };
}

export { createInsecureBackend };
