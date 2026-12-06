import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AlertConfig, AlertKind, CommandConfig, EventSubStatus, TwitchInfo, TwitchStatus } from '../../../shared/types';
import { on } from '../../state/commandBus.ts';

// GET /api/twitch as the panel holds it. Before the first answer it is a placeholder (`loaded: false`) that is
// a little less complete than the real thing: no network fields, no EventSub start time, no default commands.
export interface TwitchData extends Omit<TwitchInfo, 'status' | 'eventsub' | 'defaults'> {
  status: Omit<TwitchStatus, 'network' | 'networkFailingSince'> & Partial<Pick<TwitchStatus, 'network' | 'networkFailingSince'>>;
  eventsub: Omit<EventSubStatus, 'since'> & { since: number | null };
  defaults: { alerts: Partial<Record<AlertKind, AlertConfig>>; commands: CommandConfig[] | Record<string, never> };
  loaded: boolean;
}

const EMPTY: TwitchData = {
  status: { state: 'setup', login: null, scopes: [] },
  eventsub: { state: 'off', since: null, lastEventAt: null },
  config: { clientId: '', redirectUri: '', scopes: [] },
  hasSecret: false,
  secrets: { state: 'ready', backend: '' },
  defaults: { alerts: {}, commands: {} },
  loaded: false
};

// Twitch connection state: GET /api/twitch, then live from the twitch.status SSE command.
// skip: another caller already owns the data source (no fetch, no subscription).
export function useTwitch({ skip = false }: { skip?: boolean } = {}): TwitchData & { refresh: () => Promise<void> } {
  const [data, setData] = useState<TwitchData>(EMPTY);

  const refresh = useCallback(() => fetch('/api/twitch')
    .then((r) => (r.ok ? (r.json() as Promise<TwitchInfo>) : null)) // GET /api/twitch
    .then((d) => { if (d) setData((prev) => ({ ...prev, ...d, loaded: true })); })
    .catch(() => {}), []);

  useEffect(() => {
    if (skip) return undefined;
    let live = true;
    fetch('/api/twitch')
      .then((r) => (r.ok ? (r.json() as Promise<TwitchInfo>) : null)) // GET /api/twitch
      .then((d) => { if (live && d) setData((prev) => ({ ...prev, ...d, loaded: true })); })
      .catch(() => {});
    const off = on('__global__', 'twitch.status', (payload) => {
      const v = payload as { status?: Partial<TwitchStatus>; eventsub?: Partial<EventSubStatus> } | null; // the twitch.status event
      if (!v) return;
      setData((prev) => ({
        ...prev,
        status: v.status ? { ...prev.status, ...v.status } : prev.status,
        eventsub: v.eventsub ? { ...prev.eventsub, ...v.eventsub } : prev.eventsub
      }));
    });
    return () => { live = false; off(); };
  }, [skip]);

  // one object until something changes: it is shared through a context, whose consumers re-render on a new one
  return useMemo(() => ({ ...data, refresh }), [data, refresh]);
}
