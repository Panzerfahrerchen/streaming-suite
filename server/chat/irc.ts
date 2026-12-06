// Twitch IRC (with tags) parsing. Pure functions, no I/O.
import type { ChatMessage, ChatPart, ChatRole } from '../../shared/types.js';

export type IrcTags = Record<string, string>;

export interface IrcLine {
  tags: IrcTags;
  prefix: string;
  command: string;
  params: string[];
  trailing: string;
}

const ACTION_PREFIX = '\x01ACTION ';
const ROLES: ChatRole[] = ['broadcaster', 'moderator', 'vip', 'subscriber'];
const SAFE_ID = /^[a-zA-Z0-9_]+$/;

function unescapeTag(v: string): string {
  return v.replace(/\\(.)/g, (_: string, c: string) => (c === 's' ? ' ' : c === ':' ? ';' : c === 'r' ? '\r' : c === 'n' ? '\n' : c));
}

function parseTags(str: string): IrcTags {
  const tags: IrcTags = {};
  for (const pair of str.split(';')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    tags[eq < 0 ? pair : pair.slice(0, eq)] = eq < 0 ? '' : unescapeTag(pair.slice(eq + 1));
  }
  return tags;
}

// "@tags :prefix COMMAND param param :trailing" -> {tags, prefix, command, params, trailing}
function parseLine(raw: unknown): IrcLine {
  let rest = String(raw).replace(/\r?\n$/, '');
  let tags: IrcTags = {};
  let prefix = '';
  if (rest[0] === '@') {
    const sp = rest.indexOf(' ');
    tags = parseTags(rest.slice(1, sp < 0 ? undefined : sp));
    rest = sp < 0 ? '' : rest.slice(sp + 1).trimStart();
  }
  if (rest[0] === ':') {
    const sp = rest.indexOf(' ');
    prefix = rest.slice(1, sp < 0 ? undefined : sp);
    rest = sp < 0 ? '' : rest.slice(sp + 1);
  }
  let trailing = '';
  const ti = rest.indexOf(' :');
  if (ti > -1) { trailing = rest.slice(ti + 2); rest = rest.slice(0, ti); }
  const parts = rest.split(' ').filter(Boolean);
  const command = parts.shift() || '';
  return { tags, prefix, command, params: parts, trailing };
}

// subscriber months -> the tier 1, 3, 6 or 12
function subTier(months: number): 1 | 3 | 6 | 12 {
  if (months >= 12) return 12;
  if (months >= 6) return 6;
  if (months >= 3) return 3;
  return 1;
}

function parseRoles(badges: string | undefined): ChatRole[] {
  const names = String(badges || '').split(',').map((b) => b.split('/')[0]);
  return names.filter((n): n is ChatRole => n !== undefined && (ROLES as string[]).includes(n)); // widen ROLES so includes() accepts any badge name; same order and duplicates as the badges
}

function subscriberMonths(badgeInfo: string | undefined): number | null {
  for (const item of String(badgeInfo || '').split(',')) {
    const [name, value] = item.split('/');
    if (name === 'subscriber') return Number(value) || 0;
  }
  return null;
}

// "25:0-4,6-10/1902:12-16" -> [{id, start, end}], sorted. Unsafe ids and bad ranges are dropped.
interface EmoteRange { id: string; start: number; end: number }

function parseEmoteRanges(tag: string | undefined, offset: number, length: number): EmoteRange[] {
  const out: EmoteRange[] = [];
  for (const group of String(tag || '').split('/')) {
    const [id, ranges] = group.split(':');
    if (!id || !ranges || !SAFE_ID.test(id)) continue;
    for (const r of ranges.split(',')) {
      const m = /^(\d+)-(\d+)$/.exec(r);
      if (!m) continue;
      const start = Number(m[1]) - offset;
      const end = Number(m[2]) - offset;
      if (start >= 0 && end >= start && end < length) out.push({ id, start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

// A PRIVMSG line -> the chat.message payload, or null for any other command.
// Emote indices count code points (not UTF-16 units), and for /me messages they include
// the "\x01ACTION " prefix, so they are shifted back.
function parseMessage(parsed: IrcLine | null | undefined, { maxLength = 300 }: { maxLength?: number } = {}): ChatMessage | null {
  if (!parsed || parsed.command !== 'PRIVMSG') return null;
  const tags = parsed.tags || {};
  const user = (parsed.prefix.split('!')[0] || '').toLowerCase();

  let text = parsed.trailing;
  let action = false;
  let offset = 0;
  if (text.startsWith(ACTION_PREFIX)) {
    action = true;
    offset = Array.from(ACTION_PREFIX).length;
    text = text.slice(ACTION_PREFIX.length).replace(/\x01$/, '');
  }

  const all = Array.from(text);
  let cps = all;
  let ranges = parseEmoteRanges(tags.emotes, offset, all.length);
  if (all.length > maxLength) {
    const limit = Math.max(0, maxLength - 1);
    cps = all.slice(0, limit).concat('…');
    ranges = ranges.filter((r) => r.end < limit);
  }

  const parts: ChatPart[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start < cursor) continue; // overlapping range
    if (r.start > cursor) parts.push({ type: 'text', text: cps.slice(cursor, r.start).join('') });
    parts.push({ type: 'emote', id: r.id, alt: cps.slice(r.start, r.end + 1).join('') });
    cursor = r.end + 1;
  }
  if (cursor < cps.length) parts.push({ type: 'text', text: cps.slice(cursor).join('') });

  const roles = parseRoles(tags.badges);
  let subMonths = 0;
  if (roles.includes('subscriber')) {
    const months = subscriberMonths(tags['badge-info']);
    subMonths = months === null ? 1 : subTier(months);
  }

  return {
    id: tags.id || '',
    user,
    displayName: tags['display-name'] || user,
    color: tags.color || '',
    roles,
    subMonths,
    parts,
    text: cps.join(''),
    action
  };
}

export { parseLine, parseMessage, parseTags, subTier };
