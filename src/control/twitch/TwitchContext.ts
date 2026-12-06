import { createContext, useContext } from 'react';
import { useTwitch, type TwitchData } from './useTwitch.ts';

// The shell's Twitch data, offered to the screens below it so a page keeps exactly one data source.
export const TwitchContext = createContext<TwitchData | null>(null);

// The shell's data when there is one; outside the shell (no provider) its own.
export function useSharedTwitch(): Pick<TwitchData, 'status' | 'defaults' | 'loaded'> {
  const shared = useContext(TwitchContext);
  const own = useTwitch({ skip: !!shared });
  return shared ?? own;
}
