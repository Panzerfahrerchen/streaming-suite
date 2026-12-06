import type { Api } from './category.js';

const CHANNELS_URL = 'https://api.twitch.tv/helix/channels';

export interface TitleOptions {
  api: Api;
  getUserId: () => string | null;
  hasScope: () => boolean; // the token carries channel:manage:broadcast
  emit: (title: string) => void;
  log: (message: string) => void;
}

export interface Title {
  onChannelUpdate(event: unknown): void;
  sync(): Promise<void>; // read the title and emit it; never throws
  get(): Promise<string>;
  set(title: string): Promise<void>;
}

// The stream title is not stored anywhere: Twitch owns it and the panel follows it through the twitch.title event.
// Twitch is not trusted, so everything it sends is read defensively and a bad answer emits nothing.
export function createTitle({ api, getUserId, hasScope, emit, log }: TitleOptions): Title {
  const named = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  // Bumped whenever a title is emitted from a newer source; a read that started before that is stale.
  let epoch = 0;
  const write = (title: string): void => { epoch += 1; emit(title); };

  return {
    onChannelUpdate(event) {
      const title = named(event && (event as { title?: unknown }).title);
      if (title) write(title);
    },

    async sync() {
      const id = getUserId();
      if (!id) return;
      const started = epoch;
      try {
        const r = await api(`${CHANNELS_URL}?broadcaster_id=${id}`);
        if (!r.ok) { log('title read failed, status ' + r.status); return; }
        const body = (await r.json()) as { data?: { title?: unknown }[] } | null;
        const title = named(body && body.data && body.data[0] && body.data[0].title);
        if (title && epoch === started) emit(title);
      } catch (_) {
        log('title read failed');
      }
    },

    async get() {
      const id = getUserId();
      if (!id) throw new Error('twitch');
      const r = await api(`${CHANNELS_URL}?broadcaster_id=${id}`);
      if (!r.ok) throw new Error('twitch');
      const body = (await r.json()) as { data?: { title?: unknown }[] } | null;
      const title = body && body.data && body.data[0] && body.data[0].title;
      if (typeof title !== 'string') throw new Error('twitch'); // "" is fine: a channel may not have set a title yet
      return title;
    },

    async set(title) {
      const user = getUserId();
      if (!hasScope()) throw new Error('scope');
      if (!user) throw new Error('twitch');
      const r = await api(`${CHANNELS_URL}?broadcaster_id=${user}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title })
      });
      if (!r.ok) throw new Error('twitch');
      write(title);
    }
  };
}
