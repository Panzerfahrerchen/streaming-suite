// Chat settings (state.__global__.chat) over the defaults. Mirrors chat/filters.js on the
// server; a test keeps the two in step.
import type { ChatSettings } from '../../shared/types';

export const chatDefaults: ChatSettings = {
  channel: '',
  maxMessages: 20,
  lifetimeSeconds: 0,
  hideCommands: true,
  hiddenUsers: 'nightbot, streamelements, streamlabs, moobot, fossabot, sery_bot',
  maxLength: 300
};

const num = (v: unknown, min: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= min ? v : fallback);

export function resolveChat(stored: unknown): ChatSettings {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>; // stored config, checked field by field below
  return {
    ...chatDefaults,
    ...s,
    channel: typeof s.channel === 'string' && s.channel ? s.channel : chatDefaults.channel,
    maxMessages: Math.min(30, Math.round(num(s.maxMessages, 1, chatDefaults.maxMessages))),
    lifetimeSeconds: num(s.lifetimeSeconds, 0, chatDefaults.lifetimeSeconds),
    maxLength: num(s.maxLength, 20, chatDefaults.maxLength),
    hideCommands: typeof s.hideCommands === 'boolean' ? s.hideCommands : chatDefaults.hideCommands,
    hiddenUsers: typeof s.hiddenUsers === 'string' || Array.isArray(s.hiddenUsers) ? s.hiddenUsers : chatDefaults.hiddenUsers
  };
}
