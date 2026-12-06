import type { ObsTestResponse } from '../../shared/types.js';
import type { WebSocketCtor } from '../chat/client.js';
import { errorMessage } from '../errors.js';
import { ObsClient } from './client.js';

const CONNECT_TIMEOUT_MS = 8000;

// One-shot connection check with a temporary client; the live client and stored settings stay untouched.
export interface ObsTestTarget { host: string; port: number | string; password?: string; source?: string }
export interface ObsTestOptions { WebSocket?: WebSocketCtor; log?: (message: string) => void; requireAuth?: boolean }
type Settled = { state: string; error?: string | null };

async function testObsConnection({ host, port, password, source }: ObsTestTarget, { WebSocket = globalThis.WebSocket as unknown as WebSocketCtor | undefined, log = console.log, requireAuth = true }: ObsTestOptions = {}): Promise<ObsTestResponse> { // the global WebSocket is structurally a SocketLike
  let settle!: (s: Settled) => void; // assigned synchronously by the Promise executor below
  const first = new Promise<Settled>((resolve) => { settle = resolve; });
  const client = new ObsClient({
    WebSocket, log,
    onStatus: (s) => { if (s.state === 'connected' || s.state === 'error') settle(s); }
  });
  const timer = setTimeout(() => settle({ state: 'error', error: 'OBS not reachable (is it running with the WebSocket server on?)' }), CONNECT_TIMEOUT_MS);
  try {
    client.configure({ host, port, password });
    client.start();
    const s = await first;
    if (s.state !== 'connected') return { ok: false, error: s.error ?? undefined, cameraFound: null };
    // without authentication any typed password "works": the wizard must not report that as secured
    // (the update check only asks whether OBS answers, so it passes requireAuth:false)
    if (requireAuth && !client.authRequired) return { ok: false, error: 'OBS authentication is off', cameraFound: null };
    if (!source) return { ok: true, cameraFound: null };
    const { inputs } = await client.request<{ inputs?: { inputName?: string }[] }>('GetInputList');
    return { ok: true, cameraFound: (inputs || []).some((i) => i.inputName === source) };
  } catch (e) {
    return { ok: false, error: errorMessage(e), cameraFound: null };
  } finally {
    clearTimeout(timer);
    client.stop();
  }
}

export { testObsConnection };
