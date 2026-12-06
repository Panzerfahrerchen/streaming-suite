import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { ControlView } from '../../router/index.tsx';
import { useStore } from '../../state/store.ts';
import { getScenes } from '../../state/useLive.ts';
import { viewLabel } from '../routes.ts';
import { TwitchContext } from '../twitch/TwitchContext.ts';
import { useTwitch } from '../twitch/useTwitch.ts';
import { useTwitchProblem } from '../useTwitchProblem.ts';
import TwitchBanner from '../TwitchBanner.tsx';
import { useSaveState } from '../save.ts';
import TopBar from './TopBar.tsx';
import Sidebar from './Sidebar.tsx';
import { useConnections, alertCount } from './useConnections.ts';
import { useToast } from './toast.ts';
import { useNavMenu } from './useNavMenu.ts';

const PREFIX = '(!) ';

// Keeps "(!) " in front of document.title while active, even when a screen sets its title later.
function useTitlePrefix(active: boolean): void {
  useEffect(() => {
    if (!active) return undefined;
    const apply = () => { if (!document.title.startsWith(PREFIX)) document.title = PREFIX + document.title; };
    apply();
    let tag = document.querySelector('title');
    if (!tag) { tag = document.createElement('title'); document.head.appendChild(tag); }
    const mo = new MutationObserver(apply);
    mo.observe(tag, { childList: true, characterData: true, subtree: true });
    return () => {
      mo.disconnect();
      if (document.title.startsWith(PREFIX)) document.title = document.title.slice(PREFIX.length);
    };
  }, [active]);
}

// Height of the pinned header (top bar + banner), published as --head-h so the sticky sidebar and
// anchor scrolling can sit below it. It changes when the banner appears or the pills wrap.
function useHeadHeight(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setHeight(Math.round(el.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, height];
}

// Chrome shared by every screen: skip link, top bar, sidebar, content.
export default function Shell({ view, id, title, children }: { view: ControlView; id?: string; title?: string; children?: ReactNode }) {
  const [headRef, headHeight] = useHeadHeight();
  const twitch = useTwitch();
  const connections = useConnections(twitch);
  const { problem } = useTwitchProblem(twitch);
  const save = useSaveState();
  const toast = useToast();
  const menu = useNavMenu();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const { open: menuOpen, close: closeMenu } = menu;
  // While the compact menu is open: Esc closes it and returns focus to its button, a press outside closes it.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // back to the button only when focus was in the menu; a hover-opened menu must not pull focus out of a field being typed in
      const a = document.activeElement;
      const inside = !!a && (asideRef.current?.contains(a) || buttonRef.current?.contains(a));
      closeMenu();
      if (inside) buttonRef.current?.focus();
    };
    const onDown = (e: Event) => {
      const t = e.target as Node;
      if (asideRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      closeMenu();
    };
    // focus moving on into the page (Tab past the last entry) closes it: an open menu must not cover the focused field
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as Node;
      if (asideRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      closeMenu();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('focusin', onFocusIn);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); document.removeEventListener('focusin', onFocusIn); };
  }, [menuOpen, closeMenu]);
  // Opened with the button (click, Enter, Space): Tab should start in the menu, on the current page's entry.
  const focusEntry = useRef(false);
  useEffect(() => {
    if (!menuOpen || !focusEntry.current) { focusEntry.current = false; return; }
    focusEntry.current = false;
    const entry = asideRef.current?.querySelector<HTMLElement>('a[aria-current="page"]') ?? asideRef.current?.querySelector<HTMLElement>('a');
    entry?.focus();
  }, [menuOpen]);
  const globals = useStore().__global__ || {}; // the tree's '__global__' entry holds the Global settings
  useTitlePrefix(!!problem && problem.level === 'error');
  useEffect(() => { document.title = (title ? title + ' · ' : '') + 'Streaming Suite'; }, [title]);

  // '--head-h' is a CSS custom property, which CSSProperties does not list
  return (
    <div className="cp" data-menu={menuOpen ? 'open' : 'closed'} style={{ '--head-h': headHeight + 'px' } as CSSProperties}>
      <a className="skip-link" href="#main">Zum Inhalt</a>
      <div className="head" ref={headRef}>
        <TopBar connections={connections} save={save} toast={toast}
                // only a closed menu opens with focus inside it; a hover-opened one is already showing
                menu={{ open: menuOpen, label: viewLabel(view, id, getScenes()), controlsId: 'nav-menu', buttonRef, onClick: () => { focusEntry.current = !menuOpen; menu.toggle(); }, onPointerEnter: menu.hoverEnter, onPointerLeave: menu.hoverLeave }} />
        {problem ? <TwitchBanner problem={problem} /> : null}
      </div>
      <div className="frame">
        <aside id="nav-menu" ref={asideRef} onPointerEnter={menu.hoverEnter} onPointerLeave={menu.hoverLeave}
               onClick={(e) => { if ((e.target as Element).closest('a') && menuOpen) { menu.close(); mainRef.current?.focus(); } }}>
          <Sidebar view={view} id={id} scenes={getScenes()} alertCount={alertCount(globals.twitchAlerts, twitch.defaults.alerts)} twitchOk={connections.twitch.ok} />
        </aside>
        <main id="main" ref={mainRef} tabIndex={-1}><TwitchContext.Provider value={twitch}>{children}</TwitchContext.Provider></main>
      </div>
    </div>
  );
}
