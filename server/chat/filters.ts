// Chat settings (global, persisted in state.__global__.chat) and the server-side message filter.
import type { ChatSettings } from '../../shared/types.js';
const DEFAULTS: ChatSettings = {
  channel: '',
  maxMessages: 20,           // more than fit: the box fills to the top and the oldest fades out
  lifetimeSeconds: 0,       // 0 = keep
  hideCommands: true,       // hide messages starting with "!"
  hiddenUsers: 'nightbot, streamelements, streamlabs, moobot, fossabot, sery_bot',
  maxLength: 300
};

// "Foo, bar  baz" or ['Foo'] -> ['foo', 'bar', 'baz']
function parseUserList(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/) : [];
  return list.map((u) => String(u).trim().toLowerCase()).filter(Boolean);
}

// stored settings over the defaults; wrong types fall back to the default
function resolveSettings(stored: unknown): ChatSettings {
  const s: Partial<ChatSettings> = stored && typeof stored === 'object' ? stored : {};
  const hidden = typeof s.hiddenUsers === 'string' || Array.isArray(s.hiddenUsers) ? s.hiddenUsers : DEFAULTS.hiddenUsers;
  return {
    ...DEFAULTS,
    ...s,
    hiddenUsers: hidden,
    hideCommands: typeof s.hideCommands === 'boolean' ? s.hideCommands : DEFAULTS.hideCommands
  };
}

function shouldShow(message: { text?: string; user?: string }, settings: unknown): boolean {
  const s = resolveSettings(settings);
  if (s.hideCommands && String(message.text || '').startsWith('!')) return false;
  return !parseUserList(s.hiddenUsers).includes(String(message.user || '').toLowerCase());
}

export { DEFAULTS, parseUserList, resolveSettings, shouldShow };
