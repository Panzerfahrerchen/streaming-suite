// state.__global__.chat.hiddenUsers is a comma string (default) or, from older state, an array.
export function toUserList(stored: unknown): string[] {
  const raw = Array.isArray(stored) ? stored : String(stored || '').split(',');
  return raw.map((n: unknown) => String(n).trim()).filter(Boolean);
}

// Saved as a string: chat/filters.js on the server reads that.
export const fromUserList = (list: string[]) => list.join(', ');

export function addUsers(list: string[], input: unknown): string[] {
  const next = [...list];
  for (const name of toUserList(input)) {
    if (!next.some((n) => n.toLowerCase() === name.toLowerCase())) next.push(name);
  }
  return next;
}
