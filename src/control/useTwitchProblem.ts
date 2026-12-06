import { useEffect, useState } from 'react';
import { useTwitch, type TwitchData } from './twitch/useTwitch.ts';

const RECONNECT_MS = 60_000;
const NETWORK_MS = 2 * 3600_000;
const DETAILS = { label: 'Details', href: '/control/setup/#twitch' };

export interface TwitchProblem { level: 'error' | 'warning'; text: string; action: { label: string; href: string } }

// Pure: the single most severe problem to show on every panel page, or null.
export function deriveProblem({ status, eventsub, now }: { status?: TwitchData['status'] | null; eventsub?: TwitchData['eventsub'] | null; now: number }): TwitchProblem | null {
  if (status && status.state === 'keystore') {
    return {
      level: 'error',
      text: 'Twitch aus: Der Schlüsselbund (Keychain bzw. Windows-Datenschutz) ist nicht verfügbar.',
      action: DETAILS
    };
  }
  if (status && status.state === 'expired') {
    return {
      level: 'error',
      text: 'Twitch-Verbindung abgelaufen — Alerts und Befehle sind aus.',
      action: { label: 'Neu verbinden', href: '/auth/twitch/start' }
    };
  }
  // `since` is only null in the placeholder before the first answer, whose state is 'off', never 'reconnecting'
  if (eventsub && eventsub.state === 'reconnecting' && now - (eventsub.since as number) > RECONNECT_MS) {
    return { level: 'warning', text: 'Twitch-Events getrennt — verbinde neu …', action: DETAILS };
  }
  if (status && status.network === 'failing' && status.networkFailingSince != null
    && now - status.networkFailingSince > NETWORK_MS) {
    return { level: 'warning', text: 'Twitch nicht erreichbar — prüfe die Internetverbindung.', action: DETAILS };
  }
  return null;
}

// useTwitch + a 10 s ticker so time-based thresholds re-evaluate without new events.
// own: an existing useTwitch() result to reuse, so a page has exactly one data source.
export function useTwitchProblem(own?: ReturnType<typeof useTwitch>): { problem: TwitchProblem | null; status: TwitchData['status'] } {
  const fallback = useTwitch({ skip: !!own });
  const twitch = own || fallback;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);
  return { problem: deriveProblem({ status: twitch.status, eventsub: twitch.eventsub, now }), status: twitch.status };
}
