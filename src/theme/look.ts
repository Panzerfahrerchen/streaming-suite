// The user's look (state.__global__): two colours, a ground, an optional logo and a background.
// Every reader is loose: a missing or invalid value shows the default.
import type { BackgroundKind, Global, GroundKey } from '../../shared/types';
import { DEFAULT_ACCENT, DEFAULT_MAIN, deriveTheme, isHex } from './colors.ts';

export const BACKGROUND_KINDS: BackgroundKind[] = ['color', 'diagonal', 'grid', 'image', 'video'];
export const DEFAULT_VEIL = 15;
export const MAX_VEIL = 80;
export const VEIL_STEP = 5;

export interface Background { kind: BackgroundKind; file: string; veil: number }

export interface Look {
  main: string;
  accent: string;
  ground: GroundKey;
  theme: ReturnType<typeof deriveTheme>;
  background: Background;
  logo: string | null; // file name in public/brand/logo/
}

// A file name as the server stores it: one path segment, no separators.
const SAFE_FILE = /^[A-Za-z0-9._-]+$/;
const safeFile = (v: unknown): string => (typeof v === 'string' && SAFE_FILE.test(v) && v !== '.' && v !== '..' ? v : '');

export function resolveBackground(stored: unknown): Background {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>; // stored config, checked field by field below
  const file = safeFile(s.file);
  let kind = BACKGROUND_KINDS.includes(s.kind as BackgroundKind) ? s.kind as BackgroundKind : 'color';
  if ((kind === 'image' || kind === 'video') && !file) kind = 'color'; // media chosen but no file yet
  const veil = typeof s.veil === 'number' && Number.isFinite(s.veil) ? Math.min(MAX_VEIL, Math.max(0, Math.round(s.veil))) : DEFAULT_VEIL;
  return { kind, file, veil };
}

export function resolveLook(globals: Global | undefined): Look {
  const g = globals || {};
  const main = isHex(g.mainColor) ? g.mainColor.toUpperCase() : DEFAULT_MAIN;
  const accent = isHex(g.accentColor) ? g.accentColor.toUpperCase() : DEFAULT_ACCENT;
  const ground: GroundKey = g.ground === 'light' ? 'light' : 'dark';
  const logoFile = safeFile(g.logo && typeof g.logo === 'object' ? g.logo.file : '');
  return { main, accent, ground, theme: deriveTheme(main, accent, ground), background: resolveBackground(g.background), logo: logoFile || null };
}

export const logoUrl = (file: string): string => '/brand/logo/' + encodeURIComponent(file);
export const backgroundUrl = (file: string): string => '/brand/background/' + encodeURIComponent(file);
