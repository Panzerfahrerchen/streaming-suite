import { useEffect } from 'react';
import { navigate } from '../router/index.tsx';
import { useTwitch } from './twitch/useTwitch.ts';
import { hrefFor } from './routes.ts';

// Old /control/twitch/ bookmarks: alerts when the account is connected, else its setup card.
export function twitchRedirectTarget(status: { state: string } | null | undefined): string {
  return status && status.state === 'connected' ? hrefFor('alerts') : hrefFor('setup') + '#twitch';
}

export default function TwitchRedirect() {
  const twitch = useTwitch();
  useEffect(() => {
    if (twitch.loaded) { navigate(twitchRedirectTarget(twitch.status), true); return undefined; }
    // /api/twitch never answered: do not wait forever, the setup card shows what is wrong
    const id = setTimeout(() => navigate(twitchRedirectTarget(null), true), 3000);
    return () => clearTimeout(id);
  }, [twitch.loaded, twitch.status]);
  return null;
}
