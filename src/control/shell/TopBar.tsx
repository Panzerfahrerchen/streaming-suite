import type { PointerEvent, Ref } from 'react';
import { Pill } from '../ui/ui.tsx';
import AppMark from '../ui/AppMark.tsx';
import type { SaveState } from '../save.ts';
import type { Connections } from './useConnections.ts';

const SAVE_TEXT: Record<SaveState['state'], string> = {
  idle: 'Alles gespeichert',
  saving: 'Speichert …',
  saved: 'Gespeichert · gerade eben',
  error: 'Speichern fehlgeschlagen'
};

const PILLS: ['obs' | 'chat' | 'twitch', string][] = [['obs', 'OBS'], ['chat', 'Chat'], ['twitch', 'Twitch']];

// The compact nav's button (shown below 900 px): the current page's name, the open state for assistive tech.
export interface MenuButton {
  open: boolean;
  label: string;
  controlsId: string;
  buttonRef: Ref<HTMLButtonElement>;
  onClick(): void;
  onPointerEnter(e: PointerEvent): void;
  onPointerLeave(e: PointerEvent): void;
}

export default function TopBar({ connections, save, toast, menu }: { connections: Connections; save: SaveState; toast: string | null; menu: MenuButton }) {
  return (
    <header className="bar">
      <div className="brand">
        <AppMark />
        <b>STREAMING SUITE</b>
      </div>
      <button type="button" className="menu-btn" ref={menu.buttonRef} aria-expanded={menu.open} aria-controls={menu.controlsId}
              onClick={menu.onClick} onPointerEnter={menu.onPointerEnter} onPointerLeave={menu.onPointerLeave}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        <span className="menu-label"><span className="sr-only">Menü: </span>{menu.label}</span>
      </button>
      <div className="pills" role="group" aria-label="Verbindungen">
        {PILLS.map(([key, name]) => (
          <Pill key={key} tone={connections[key].ok ? 'ok' : 'warn'} href={connections[key].to}>
            <span className="pill-text">{name}<span className="pill-state"> · {connections[key].label}</span></span>
          </Pill>
        ))}
      </div>
      <div className={'saveind' + (save.state === 'error' ? ' err' : '')} role="status" aria-live="polite">
        {toast && <span className="toast" title={toast}>{toast}</span>}
        <span>{SAVE_TEXT[save.state] || SAVE_TEXT.idle}</span>
      </div>
    </header>
  );
}
