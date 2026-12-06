const RE = /\[[^\]]+\]/g;

export const hasOpenPlaceholder = (reply: unknown): boolean => /\[[^\]]+\]/.test(String(reply || ''));

export function openPlaceholders(commands: { reply?: unknown }[]): string[] {
  const seen: string[] = [];
  for (const c of commands) for (const m of String(c.reply || '').match(RE) || []) if (!seen.includes(m)) seen.push(m);
  return seen;
}
