import { useCallback, useEffect, useState } from 'react';
import type { SetupPostRequest, SetupSnapshot } from '../../../shared/types';

const TIMEOUT_MS = 4000;

// GET/POST /api/setup. `setup` is null until the first load answers; `failed` turns true when
// the load is rejected, not ok or slower than TIMEOUT_MS (callers then must not wait for it).
// refresh() and post() resolve to the record, or null on any failure.
export function useSetup() {
  const [setup, setSetup] = useState<SetupSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => { ctrl.abort(); setFailed(true); }, TIMEOUT_MS);
    return fetch('/api/setup', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((s: SetupSnapshot | null) => {
        clearTimeout(timer);
        if (s) { setSetup(s); setFailed(false); } else setFailed(true);
        return s;
      });
  }, []);
  const post = useCallback((body: SetupPostRequest) => fetch('/api/setup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((s: SetupSnapshot | null) => { if (s) setSetup(s); return s; }), []);
  useEffect(() => { refresh(); }, [refresh]);
  return { setup, failed, post, refresh };
}
