import { useCallback, useEffect, useRef, useState } from 'react';
import type { SetupCheckResult } from '../../../shared/types';

const TIMEOUT_MS = 20000;
// Show the "running" screen at least this long: a fast answer (OBS closed, say) would otherwise flash it for a few frames.
const MIN_RUNNING_MS = 600;

export interface UpdateCheckState { phase: 'running' | 'done'; result: SetupCheckResult | null; failed: boolean }

// Runs GET /api/setup/check on mount and on rerun(). A rejected fetch, a non-ok answer or no
// answer within TIMEOUT_MS ends in { phase: 'done', failed: true, result: null }.
export function useUpdateCheck({ minRunningMs = MIN_RUNNING_MS }: { minRunningMs?: number } = {}): UpdateCheckState & { rerun: () => void } {
  const [state, setState] = useState<UpdateCheckState>({ phase: 'running', result: null, failed: false });
  const run = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const start = useCallback(() => {
    const id = ++run.current;
    if (ctrl.current) ctrl.current.abort();
    const c = new AbortController();
    ctrl.current = c;
    setState({ phase: 'running', result: null, failed: false });
    const startedAt = Date.now();
    const apply = (result: SetupCheckResult | null): void => {
      if (id !== run.current) return;
      setState(result ? { phase: 'done', result, failed: false } : { phase: 'done', result: null, failed: true });
    };
    const finish = (result: SetupCheckResult | null): void => {
      if (id !== run.current) return;
      clearTimeout(timer);
      const wait = minRunningMs - (Date.now() - startedAt);
      if (wait > 0) setTimeout(() => apply(result), wait); else apply(result);
    };
    const timer = setTimeout(() => { c.abort(); finish(null); }, TIMEOUT_MS);
    fetch('/api/setup/check', { signal: c.signal })
      .then((r) => (r.ok ? (r.json() as Promise<SetupCheckResult>) : null)) // GET /api/setup/check
      .catch(() => null)
      .then(finish);
  }, [minRunningMs]);
  useEffect(() => {
    start();
    return () => { run.current++; if (ctrl.current) ctrl.current.abort(); };
  }, [start]);
  return { ...state, rerun: start };
}
