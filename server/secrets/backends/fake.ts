import crypto from 'node:crypto';
import { SecretsUnavailableError, type SecretsBackend } from '../index.js';

function createFakeBackend({ key, deny = false }: { key?: Buffer | null; deny?: boolean } = {}): SecretsBackend {
  let master: Buffer | null = key || null;
  const backend: SecretsBackend = {
    name: 'fake',
    denied: deny,
    getMasterKey() {
      if (backend.denied) {
        throw new SecretsUnavailableError('fake backend denied');
      }
      return master;
    },
    createMasterKey() {
      if (backend.denied) {
        throw new SecretsUnavailableError('fake backend denied');
      }
      master = crypto.randomBytes(32);
      return master;
    },
  };
  return backend;
}

export { createFakeBackend };
