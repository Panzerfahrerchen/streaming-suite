// The channel name the scene texts default to: the Twitch login, or (anonymous chat) the channel typed in the chat
// settings. The server keeps `chat.channel` in step with the login, so one read covers both.
import type { Global, TextSlice } from '../../../shared/types';
import { resolveChat } from '../../chat/settings.ts';

export const channelOf = (globals: Global): string => resolveChat(globals.chat).channel;

// Read-time defaults: a text the user has not edited follows the channel, an edited one stays as typed.
export const liveKicker = (channel: string): string => (channel ? channel + ' · Live' : 'Live');

// The footer texts of Starting and Ending. Their defaults come from the layout's copy (see footerCopy), an edited text
// stays as typed and an emptied one leaves that side out.
export const footerCopy = (channel: string) => ({
  footerLeft: channel ? 'twitch.tv/' + channel : '',
  footerRight: '!discord · !socials'
});

export function footerOf(text: TextSlice | undefined): { left: string; right: string } {
  return { left: text?.footerLeft ?? '', right: text?.footerRight ?? '' };
}

type Copy = Record<string, Record<string, unknown>>;

// A layout's default copy per usable; the channel-aware defaults (kicker, headline) follow the channel when it is read.
export function layoutCopy(layout: { copy: Copy; copyFor?: (channel: string) => Copy }, globals: Global): Copy {
  return layout.copyFor ? layout.copyFor(channelOf(globals)) : layout.copy;
}
