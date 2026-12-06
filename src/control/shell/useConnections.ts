import { useCallback, useEffect, useState } from 'react';
import type { AlertConfig, AlertKind, ChatStatus, ObsStatus } from '../../../shared/types';
import { useChatStatus } from '../../chat/useChat.ts';
import type { TwitchData } from '../twitch/useTwitch.ts';
import { ALERT_KINDS } from '../alertKinds.ts';
import { hrefFor } from '../routes.ts';

// ObsStatus before its first answer: just a state.
export type ObsInfo = Pick<ObsStatus, 'state'> & Partial<ObsStatus>;
export interface Connection { ok: boolean; label: string; to: string }
export type Connections = Record<'obs' | 'chat' | 'twitch', Connection>;
type AlertSettings = Partial<Record<AlertKind, Partial<AlertConfig>>>;

const setup = (anchor: string): string => hrefFor('setup') + '#' + anchor;

// Pure: what the three top-bar pills say. ok = dot --signal, otherwise --accent, always with text.
export function deriveConnections({ obs, chat, twitch }: { obs: ObsInfo; chat: ChatStatus; twitch: Pick<TwitchData['status'], 'state'> }): Connections {
  const chatState = chat && chat.state;
  return {
    obs: { ok: obs.state === 'connected', label: obs.state === 'connected' ? 'Verbunden' : 'Nicht verbunden', to: setup('obs') },
    chat: {
      ok: chatState === 'connected',
      label: chatState === 'connected' ? '#' + chat.channel : chatState === 'reconnecting' ? 'Verbindet …' : 'Offline',
      to: setup('chat')
    },
    twitch: { ok: twitch.state === 'connected', label: twitch.state === 'connected' ? 'Verbunden' : 'Nicht verbunden', to: setup('twitch') }
  };
}

// Sidebar badge on Alerts: enabled kinds, a kind never saved counts as its default.
export function alertCount(stored: AlertSettings | null | undefined, defaults: AlertSettings | null | undefined): number {
  const s: AlertSettings = stored && typeof stored === 'object' ? stored : {};
  const d: AlertSettings = defaults && typeof defaults === 'object' ? defaults : {};
  return ALERT_KINDS.filter(([k]) => {
    const c = { ...d[k], ...s[k] };
    return Object.keys(c).length > 0 && c.enabled !== false;
  }).length;
}

// OBS status polled like the old OBS card; also used by the setup screen.
export function useObsInfo(): { info: ObsInfo; refresh: () => Promise<void> } {
  const [info, setInfo] = useState<ObsInfo>({ state: 'offline' });
  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/obs');
      if (r.ok) { const d = (await r.json()) as ObsStatus | null; /* GET /api/obs */ if (d && d.state) setInfo(d); }
    } catch (_) { /* server restarting: keep the last status */ }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);
  return { info, refresh };
}

export const useObsStatus = (): ObsInfo => useObsInfo().info;

export function useConnections(twitch: Pick<TwitchData, 'status'>): Connections {
  const obs = useObsStatus();
  const chat = useChatStatus();
  return deriveConnections({ obs, chat, twitch: twitch.status });
}
