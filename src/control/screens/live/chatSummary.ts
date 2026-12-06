// What the Live chat card says about the chat and the Twitch features that hang off it.

const enabledCount = (list: unknown[]): number =>
  list.filter((c) => !!c && typeof c === 'object' && typeof (c as { trigger?: unknown }).trigger === 'string' && (c as { enabled?: unknown }).enabled !== false).length;

// Chat commands that answer right now. A stored list replaces the defaults entirely (as on the server);
// null = not known yet (nothing stored and the defaults have not loaded).
export function activeCommands(stored: unknown, defaults: unknown): number | null {
  if (Array.isArray(stored)) return enabledCount(stored);
  return Array.isArray(defaults) ? enabledCount(defaults) : null;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many} aktiv`;

export function activityLabel(commands: number | null, infoCards: number): string {
  const cards = plural(infoCards, 'Info-Karte', 'Info-Karten');
  return commands === null ? cards : `${plural(commands, 'Befehl', 'Befehle')} · ${cards}`;
}

const MODE: Record<string, string> = { anonymous: 'Anonym, nur lesen', token: 'Mit Login' };

// `login`: the connected Twitch account, if any. The chat is read without a login of its own, but commands
// answer through that account, so "anonym" would mislead.
export function chatSubtitle({ mode, channel, login }: { mode: string; channel: string; login: string | null }): string {
  const who = login && mode === 'anonymous' ? 'Angemeldet als @' + login.toLowerCase() : MODE[mode] || mode;
  return who + (channel ? ' · #' + channel : '');
}
