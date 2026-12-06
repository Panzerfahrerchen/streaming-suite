import { useEffect } from 'react';
import type { Global } from '../../shared/types';
import { useStore } from '../state/store.ts';
import { derivePanel } from './colors.ts';
import { resolveLook } from './look.ts';
import type { Look } from './look.ts';

// The CSS custom properties every surface (scenes, panel, wizard) reads. `--accent` is the accent as TEXT or outline
// (made readable on the ground); `--accent-fill` is the picked colour for fills.
export function themeVars(look: Look): Record<string, string> {
  const t = look.theme;
  const p = derivePanel(look.main, look.accent, look.ground);
  return {
    '--ground': t.ground, '--surface': t.surface, '--line': t.line, '--muted': t.muted, '--body': t.body, '--text': t.text,
    '--card-muted': t.cardMuted, '--chat-box': t.chatBox,
    '--main': t.main, '--main-text': t.mainText, '--ink-on-main': t.inkOnMain,
    '--accent': t.accentText, '--accent-fill': t.accent, '--ink-on-accent': t.inkOnAccent,
    '--rings': t.ringsOnGround, '--rings-on-main': t.ringsOnMain,
    // the control panel: colour as text at 4.5:1, plus its own surfaces
    '--p-main': p.mainText, '--p-accent': p.accentText, '--warn': p.warn, '--field': p.field, '--bar': p.bar, '--ui-border': p.uiBorder,
    '--btn-border': p.btnBorder, '--sel': p.sel, '--stand-a': p.standA, '--stand-b': p.standB
  };
}

// Writes the look onto :root, so a change in the panel reaches open scenes live (state arrives over SSE).
export function applyLook(look: Look, root: HTMLElement = document.documentElement): void {
  for (const [k, v] of Object.entries(themeVars(look))) root.style.setProperty(k, v);
  root.dataset.ground = look.ground;
  root.style.colorScheme = look.ground === 'light' ? 'light' : 'dark';
}

export function useThemeVars(globals?: Global): Look {
  const stored = useStore().__global__ as Global | undefined;
  const look = resolveLook(globals || stored);
  const { main, accent, ground } = look;
  useEffect(() => { applyLook(look); }, [main, accent, ground]); // eslint-disable-line react-hooks/exhaustive-deps -- look is derived from exactly these
  return look;
}
