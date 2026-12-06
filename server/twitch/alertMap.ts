import type { AlertKind } from '../../shared/types.js';

// Per-kind editable text of an alert.
export interface AlertCopy { label: string; extra: string; note: string }

// What the mapper makes of one EventSub notification, before sound and volume are added.
export interface MappedAlert {
  kind: AlertKind;
  label: string;
  name: string;
  extra: string;
  note: string;
}

type CopySource = Partial<Record<AlertKind, Partial<AlertCopy>>>;

// The EventSub `event` objects this mapper reads, one per subscription type. Twitch sends more fields;
// only the ones read here are listed, and every one is optional because the payload is not trusted.
interface ChatNoticeEvent {
  notice_type?: string;
  chatter_is_anonymous?: boolean;
  chatter_user_name?: string;
  message?: { text?: string };
  sub?: { sub_tier?: string; is_prime?: boolean };
  resub?: { cumulative_months?: number | string; sub_tier?: string; is_prime?: boolean };
  community_sub_gift?: { id?: string; total?: number };
  sub_gift?: { community_gift_id?: string; recipient_user_name?: string };
}
interface FollowEvent { user_name?: string }
interface CheerEvent { user_name?: string; is_anonymous?: boolean; bits?: number; message?: string }
interface RaidEvent { from_broadcaster_user_name?: string; viewers?: number }

// Per-kind editable text. Placeholders (single pass, so user text is never re-expanded):
// {n} months/bits/viewers/count, {tier} "Tier 1"/"Prime", {recipient}, {message}.
const DEFAULT_COPY: Record<AlertKind, AlertCopy> = {
  follow:   { label: 'Neuer Follower',  extra: '',                   note: 'danke!' },
  sub:      { label: 'Neuer Sub',       extra: '{tier}',             note: 'willkommen!' },
  resub:    { label: 'Resub · {n} Monate', extra: '{message}',       note: 'danke fürs Bleiben!' },
  giftbomb: { label: 'Sub-Geschenk',    extra: 'verschenkt {n} Subs', note: 'Ehrenmann!' },
  gift:     { label: 'Sub-Geschenk',    extra: 'an {recipient}',     note: 'danke!' },
  cheer:    { label: '{n} Bits',        extra: '{message}',          note: 'danke!' },
  raid:     { label: 'Raid',            extra: 'mit {n} Leuten',     note: 'willkommen, Raider!' },
};

const MAX_MSG = 140;
const BOMB_CAP = 200;

const clip = (s: unknown): string => {
  const cps = [...String(s || '')];
  return cps.length <= MAX_MSG ? cps.join('') : cps.slice(0, MAX_MSG - 1).join('') + '…';
};
const tierLabel = (t: string | undefined, prime: boolean | undefined): string => (prime ? 'Prime' : `Tier ${Math.max(1, parseInt(String(t), 10) / 1000 || 1)}`);

export interface Mapper { map(type: string, event: unknown): MappedAlert | null }

function createMapper({ copy }: { copy?: CopySource | (() => CopySource | undefined) } = {}): Mapper {
  const bombs = new Set<string>();
  const get = (kind: AlertKind): AlertCopy => {
    const c = typeof copy === 'function' ? copy() : copy;
    return { ...DEFAULT_COPY[kind], ...((c && c[kind]) || {}) } as AlertCopy; // stored copy is partial; the defaults fill every field
  };

  function build(kind: AlertKind, vars: Record<string, string | number>, name: string): MappedAlert {
    const c = get(kind);
    const fill = (t: unknown) => String(t == null ? '' : t).replace(/\{(\w+)\}/g, (m: string, k: string) => (k in vars ? String(vars[k]) : m));
    return { kind, label: fill(c.label), name, extra: fill(c.extra), note: fill(c.note) };
  }

  function remember(id: string | undefined): void {
    if (!id) return;
    bombs.add(id);
    if (bombs.size > BOMB_CAP) bombs.delete(bombs.values().next().value as string); // the set is non-empty here
  }

  function chat(e: ChatNoticeEvent): MappedAlert | null {
    const who = e.chatter_is_anonymous ? 'Anonym' : (e.chatter_user_name || '');
    const text = e.message && e.message.text;
    switch (e.notice_type) {
      case 'sub': {
        const s = e.sub || {};
        return build('sub', { tier: tierLabel(s.sub_tier, s.is_prime) }, who);
      }
      case 'resub': {
        const s = e.resub || {};
        const n = Number(s.cumulative_months) || 1;
        return build('resub', { n, tier: tierLabel(s.sub_tier, s.is_prime), message: clip(text) }, who);
      }
      case 'community_sub_gift': {
        const s = e.community_sub_gift || {};
        remember(s.id);
        return build('giftbomb', { n: s.total ?? 0 }, who);
      }
      case 'sub_gift': {
        const s = e.sub_gift || {};
        if (s.community_gift_id && bombs.has(s.community_gift_id)) return null;
        return build('gift', { recipient: s.recipient_user_name || '' }, who);
      }
      default: return null;
    }
  }

  function map(type: string, event: unknown): MappedAlert | null {
    if (!event || typeof event !== 'object') return null;
    switch (type) {
      // each case reads the payload of its own subscription type; fields are checked defensively below
      case 'channel.follow': return build('follow', {}, (event as FollowEvent).user_name || '');
      case 'channel.chat.notification': return chat(event as ChatNoticeEvent);
      case 'channel.cheer': {
        const e = event as CheerEvent;
        return build('cheer', { n: e.bits ?? 0, message: clip(e.message) }, e.is_anonymous ? 'Anonym' : (e.user_name || ''));
      }
      case 'channel.raid': {
        const e = event as RaidEvent;
        return build('raid', { n: e.viewers ?? 0 }, e.from_broadcaster_user_name || '');
      }
      default: return null;
    }
  }

  return { map };
}

export { createMapper, DEFAULT_COPY };
