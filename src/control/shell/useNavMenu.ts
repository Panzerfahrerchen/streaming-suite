import { useCallback, useEffect, useRef, useState } from 'react';

export interface NavMenu {
  open: boolean;
  toggle(): void; // click on the menu button
  close(): void;
  hoverEnter(e: { pointerType: string }): void; // the button or the open menu
  hoverLeave(e: { pointerType: string }): void;
}

const HOVER_QUERY = '(hover: hover) and (pointer: fine)';
const COMPACT_QUERY = '(max-width: 899px)'; // where the menu button is shown; a wide window has the sidebar and no menu to open

// Open/closed state of the compact nav. A mouse hover opens it and closes it shortly after the pointer
// leaves; a click (or a tap) opens and pins it, so it stays until the next click, Esc, a tap outside or an entry.
export function useNavMenu({ closeDelayMs = 250 }: { closeDelayMs?: number } = {}): NavMenu {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => cancel, []);

  const canHover = (e: { pointerType: string }) =>
    e.pointerType === 'mouse' && (typeof window.matchMedia !== 'function' || (window.matchMedia(HOVER_QUERY).matches && window.matchMedia(COMPACT_QUERY).matches));

  const hoverEnter = useCallback((e: { pointerType: string }) => {
    if (!canHover(e)) return;
    cancel();
    setOpen(true);
  }, []);
  const hoverLeave = useCallback((e: { pointerType: string }) => {
    if (!canHover(e) || pinned) return;
    cancel();
    timer.current = setTimeout(() => { timer.current = null; setOpen(false); }, closeDelayMs);
  }, [pinned, closeDelayMs]);
  const toggle = useCallback(() => {
    cancel();
    if (open && pinned) { setOpen(false); setPinned(false); } else { setOpen(true); setPinned(true); }
  }, [open, pinned]);
  const close = useCallback(() => { cancel(); setOpen(false); setPinned(false); }, []);

  return { open, toggle, close, hoverEnter, hoverLeave };
}
