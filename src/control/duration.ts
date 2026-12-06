// Durations in the panel: "12" (minutes), "7:30" (mm:ss) or "1:05:00" (h:mm:ss) -> seconds; null for anything
// else, for zero, or for more than the 24 hours the server accepts for a countdown.
export const MAX_SECONDS = 24 * 60 * 60;
const RES: [RegExp, (m: RegExpExecArray) => number][] = [
  [/^(\d{1,3})$/, (m) => Number(m[1]) * 60],
  [/^(\d{1,3}):([0-5]\d)$/, (m) => Number(m[1]) * 60 + Number(m[2])],
  [/^(\d{1,2}):([0-5]\d):([0-5]\d)$/, (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])]
];

export function parseCustomTime(text: unknown): number | null {
  const t = String(text).trim();
  for (const [re, toSeconds] of RES) {
    const m = re.exec(t);
    if (m) {
      const seconds = toSeconds(m);
      return seconds > 0 && seconds <= MAX_SECONDS ? seconds : null;
    }
  }
  return null;
}

// The scene editor's default duration uses the same grammar.
export const parseDuration = parseCustomTime;

// Seconds -> "05:00", or "1:05:00" from one hour on. parseCustomTime reads both back.
export { formatDuration } from '../usables/timer/countdown.ts';

// Seconds -> the three fields of the countdown card, as whole numbers.
export function splitDuration(seconds: number): { h: number; m: number; s: number } {
  const s = Math.max(0, Math.floor(seconds));
  return { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

// The three fields (strings, as typed; empty counts as 0) -> seconds, or null when a field is not a whole
// number or the total is not between one second and 24 hours. Minutes and seconds may overflow (90 min = 1:30 h).
export function fieldsToSeconds({ h = '', m = '', s = '' }: { h?: string; m?: string; s?: string }): number | null {
  const parts = [h, m, s].map((x) => String(x).trim());
  if (parts.every((x) => x === '') || parts.some((x) => !/^\d{0,2}$/.test(x))) return null;
  const [hh, mm, ss] = parts.map((x) => (x === '' ? 0 : Number(x))) as [number, number, number]; // three parts in, three numbers out
  const total = hh * 3600 + mm * 60 + ss;
  return total >= 1 && total <= MAX_SECONDS ? total : null;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

// A stored duration as the text of the three fields, as the countdown card and the scene editor show it:
// 7:30 -> '', '07', '30'; 1:05:00 -> '1', '05', '00'.
export function durationFields(seconds: number): { h: string; m: string; s: string } {
  const { h, m, s } = splitDuration(seconds);
  return { h: h > 0 ? String(h) : '', m: h > 0 || m > 0 ? pad2(m) : '', s: pad2(s) };
}
