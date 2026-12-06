import { useCallback, useEffect, useRef, useState } from 'react';
import type { AlertEmbedInfo, AlertEmbedRemoveRequest, AlertEmbedSaveRequest, EmbedSlot } from '../../../../shared/types';
import { PostError, postJson } from '../../post.ts';

// 'invalid': the server refused the URL itself (400), not a transient failure.
export type EmbedWriteResult = 'ok' | 'error' | 'invalid';

export interface UseAlertEmbed {
  info: AlertEmbedInfo | null;
  save: (slot: EmbedSlot, url: string) => Promise<EmbedWriteResult>;
  remove: (slot: EmbedSlot) => Promise<EmbedWriteResult>;
}

const isInfo = (v: unknown): v is AlertEmbedInfo => {
  const o = v as AlertEmbedInfo | null;
  return !!o && typeof o === 'object' && !!o.donation && !!o.full && !!o.secrets;
};

// Which third-party alert URLs are stored (never the URLs themselves). Writes are write-only POSTs.
export function useAlertEmbed(): UseAlertEmbed {
  const [info, setInfo] = useState<AlertEmbedInfo | null>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  // true when the stored state was read; false keeps the last known state
  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const r = await fetch('/api/alerts/embed'); // GET /api/alerts/embed
      const body: unknown = r.ok ? await r.json() : null;
      if (!isInfo(body)) return false;
      if (live.current) setInfo(body);
      return true;
    } catch { return false; }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const write = useCallback(async (url: string, body: AlertEmbedSaveRequest | AlertEmbedRemoveRequest, sendsUrl: boolean): Promise<EmbedWriteResult> => {
    // a 400 on a save means the server refused the URL itself; a remove has no URL to refuse
    try { await postJson(url, body); } catch (e) { return e instanceof PostError && e.status === 400 && sendsUrl ? 'invalid' : 'error'; }
    // The write went through; if the status cannot be re-read the shown state is stale, so report that instead of 'ok'.
    return (await refresh()) ? 'ok' : 'error';
  }, [refresh]);

  const save = useCallback((slot: EmbedSlot, url: string) => write('/api/alerts/embed', { slot, url }, true), [write]); // POST /api/alerts/embed
  const remove = useCallback((slot: EmbedSlot) => write('/api/alerts/embed/remove', { slot }, false), [write]); // POST /api/alerts/embed/remove
  return { info, save, remove };
}
