import type { TwitchCategory } from '../../shared/types.js';

const CHANNELS_URL = 'https://api.twitch.tv/helix/channels';
const SEARCH_URL = 'https://api.twitch.tv/helix/search/categories';
const TOP_URL = 'https://api.twitch.tv/helix/games/top';

export type Api = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface CategoryOptions {
  api: Api;
  getUserId: () => string | null;
  hasScope: () => boolean; // the token carries channel:manage:broadcast
  setCaption: (name: string) => void;
  log: (message: string) => void;
}

export interface Category {
  onChannelUpdate(event: unknown): void;
  sync(): Promise<void>;
  top(): Promise<TwitchCategory[]>; // the five most popular, for an empty search box
  search(q: string): Promise<TwitchCategory[]>;
  set(id: string, name: string): Promise<void>;
}

// The stream category, as far as the tool cares: it is the game scene's caption. Twitch is not trusted,
// so everything it sends is read defensively and a bad answer leaves the caption as it is.
export function createCategory({ api, getUserId, hasScope, setCaption, log }: CategoryOptions): Category {
  const named = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  // Bumped whenever the caption is set from a newer source; a read that started before that is stale.
  let epoch = 0;
  const categories = async (url: string): Promise<TwitchCategory[]> => {
    const r = await api(url);
    if (!r.ok) throw new Error('search');
    const body = (await r.json()) as { data?: { id?: unknown; name?: unknown }[] } | null;
    return ((body && body.data) || []).flatMap((c) => (typeof c.id === 'string' && typeof c.name === 'string' ? [{ id: c.id, name: c.name }] : []));
  };
  const write = (name: string): void => { epoch += 1; setCaption(name); };

  return {
    onChannelUpdate(event) {
      const name = named(event && (event as { category_name?: unknown }).category_name);
      if (name) write(name);
    },

    async sync() {
      const id = getUserId();
      if (!id) return;
      const started = epoch;
      try {
        const r = await api(`${CHANNELS_URL}?broadcaster_id=${id}`);
        if (!r.ok) { log('category read failed, status ' + r.status); return; }
        const body = (await r.json()) as { data?: { game_name?: unknown }[] } | null;
        const name = named(body && body.data && body.data[0] && body.data[0].game_name);
        if (name && epoch === started) setCaption(name);
      } catch (_) {
        log('category read failed');
      }
    },

    top: () => categories(`${TOP_URL}?first=5`),

    async search(q) {
      if (!q.trim()) return [];
      return categories(`${SEARCH_URL}?first=20&query=${encodeURIComponent(q)}`);
    },

    async set(id, name) {
      const user = getUserId();
      if (!hasScope()) throw new Error('scope');
      if (!user) throw new Error('twitch');
      const r = await api(`${CHANNELS_URL}?broadcaster_id=${user}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game_id: id })
      });
      if (!r.ok) throw new Error('twitch');
      write(name);
    }
  };
}
