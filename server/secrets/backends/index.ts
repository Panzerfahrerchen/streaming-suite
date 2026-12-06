import { execFileSync } from 'node:child_process';
import { SecretsUnavailableError, type SecretsBackend } from '../index.js';
import { createDarwinBackend } from './darwin.js';
import { createWin32Backend } from './win32.js';
import { createInsecureBackend } from './insecure.js';

// The command runner is injectable so tests never start /usr/bin/security or PowerShell.
export type ExecFn = (file: string, args: readonly string[], options: Record<string, unknown>) => string | Buffer;

export interface SelectBackendOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  root?: string;
  exec?: ExecFn;
}

// execFileSync's overloads are wider than ExecFn; every caller wraps the result in String(); the win32 and insecure backends need a root, and api.js always passes one
function selectBackend({ platform = process.platform, env = process.env, root, exec = execFileSync as ExecFn }: SelectBackendOptions = {}): SecretsBackend {
  if (platform === 'darwin') return createDarwinBackend({ exec });
  if (platform === 'win32') return createWin32Backend({ root: root as string, exec, env });
  if (env.STREAM_TOOL_INSECURE_STORE === '1') return createInsecureBackend({ root: root as string });
  const fail = () => {
    throw new SecretsUnavailableError('no secure key store on this platform (set STREAM_TOOL_INSECURE_STORE=1 for dev)');
  };
  return { name: 'unavailable', getMasterKey: fail, createMasterKey: fail };
}

export { selectBackend };
