// Chat commands: exact first-word match, per-command cooldown, global 1 reply / 2 s cap.
import type { ChatMessage, CommandConfig } from '../../shared/types.js';

const DEFAULT_COMMANDS: CommandConfig[] = [
  { trigger: '!discord', reply: "Discord: [DISCORD-INVITE]", cooldownSeconds: 30, enabled: true },
  { trigger: '!socials', reply: '[SOCIALS]', cooldownSeconds: 30, enabled: true },
  { trigger: '!lurk', reply: 'Danke fürs Mitlaufen lassen, {user}!', cooldownSeconds: 30, enabled: true }
];

const GLOBAL_GAP_MS = 2000;

function resolveCommands(raw: unknown): CommandConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_COMMANDS.map((c) => ({ ...c }));
  return (raw as (Partial<CommandConfig> | null)[]) // user-edited: each field is checked below
    .filter((c): c is Partial<CommandConfig> & { trigger: string } => !!c && typeof c.trigger === 'string')
    .map((c) => ({
      trigger: c.trigger,
      reply: typeof c.reply === 'string' ? c.reply : '',
      cooldownSeconds: typeof c.cooldownSeconds === 'number' && Number.isFinite(c.cooldownSeconds) && c.cooldownSeconds >= 0 ? c.cooldownSeconds : 30,
      enabled: c.enabled !== false
    }));
}

const ECHO_TTL_MS = 60000;
const ECHO_MAX = 10;

export interface CommandRunnerOptions {
  getCommands: () => Partial<CommandConfig>[] | null | undefined;
  send: (text: string) => unknown; // may return a promise; a rejection is swallowed
  getOwnLogin?: () => string | null | undefined;
  now?: () => number;
}

class CommandRunner {
  getCommands: CommandRunnerOptions['getCommands'];
  send: CommandRunnerOptions['send'];
  getOwnLogin: NonNullable<CommandRunnerOptions['getOwnLogin']>;
  now: () => number;
  lastUsed: Map<string, number>;
  lastAny: number;
  recentReplies: { text: string; at: number }[];

  constructor({ getCommands, send, getOwnLogin = () => null, now = Date.now }: CommandRunnerOptions) {
    this.getCommands = getCommands;
    this.send = send;
    this.getOwnLogin = getOwnLogin;
    this.now = now;
    this.lastUsed = new Map();
    this.lastAny = -Infinity;
    this.recentReplies = []; // { text, at } of replies sent, for the echo guard
  }

  handle(message: Partial<ChatMessage> | null | undefined): void {
    try {
      if (!message || typeof message.text !== 'string') return;
      const said = message.text; // narrowed here; the closure below cannot see the narrowing on `message`
      const own = this.getOwnLogin();
      const t = this.now();
      this.recentReplies = this.recentReplies.filter((e) => t - e.at < ECHO_TTL_MS);
      // The owner may trigger commands, but our own replies come back as owner messages: ignore those.
      if (own && String(message.user || '').toLowerCase() === String(own).toLowerCase()
        && this.recentReplies.some((e) => e.text === said.trim())) return;
      const word = (message.text.trim().split(/\s+/)[0] ?? '').toLowerCase();
      if (!word) return;
      const cmd = (this.getCommands() || []).find((c): c is Partial<CommandConfig> & { trigger: string } =>
        !!c && c.enabled !== false && typeof c.trigger === 'string' && c.trigger.toLowerCase() === word);
      if (!cmd || typeof cmd.reply !== 'string' || !cmd.reply) return;

      const cooldownMs = (typeof cmd.cooldownSeconds === 'number' && Number.isFinite(cmd.cooldownSeconds) ? cmd.cooldownSeconds : 30) * 1000;
      const key = cmd.trigger.toLowerCase();
      const last = this.lastUsed.get(key);
      if (last !== undefined && t - last < cooldownMs) return;
      if (t - this.lastAny < GLOBAL_GAP_MS) return;

      this.lastUsed.set(key, t);
      this.lastAny = t;
      const name = String(message.displayName || message.user || '');
      const text = cmd.reply.replace(/\{user\}/g, () => name);
      this.recentReplies.push({ text: text.trim(), at: t });
      if (this.recentReplies.length > ECHO_MAX) this.recentReplies.shift();
      Promise.resolve(this.send(text)).catch(() => { /* a failed reply must not break chat reading */ });
    } catch (_) { /* never throw into the reader */ }
  }
}

export { CommandRunner, DEFAULT_COMMANDS, resolveCommands };
