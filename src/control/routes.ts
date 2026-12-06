import type { ScenesConfig } from '../../shared/types';
import type { ControlView } from '../router/index.tsx';

// Panel URLs, one place. Trailing slashes like the rest of the app.
export function hrefFor(view: ControlView, id?: string): string {
  if (view === 'scene') return '/control/scenes/' + encodeURIComponent(id as string) + '/'; // a scene link always names its scene
  if (view === 'live') return '/control/';
  if (view === 'look' || view === 'stinger') return '/control/setup/' + view + '/';
  return '/control/' + view + '/';
}

// German names for the sidebar and headings; unknown scene ids fall back to the configured name.
export const SCENE_LABELS: Record<string, string> = {
  starting: 'Starting',
  intermission: 'Pause',
  'just-chatting': 'Just Chatting',
  game: 'Game',
  ending: 'Ending',
  chat: 'Chat-Overlay',
  alert: 'Alert-Overlay'
};

export function sceneLabel(id: string, scene?: { name?: string } | null): string {
  return SCENE_LABELS[id] || (scene && scene.name) || id;
}

// What the sidebar entry for a view says, also shown as the current page in the compact menu button.
export function viewLabel(view: ControlView, id: string | undefined, scenes: ScenesConfig): string {
  switch (view) {
    case 'live': return 'Live-Steuerung';
    case 'scene': return sceneLabel(id as string, scenes[id as string]); // a scene view always names its scene
    case 'alerts': return 'Alerts';
    case 'commands': return 'Befehle & Info-Karten';
    case 'setup': return 'Verbindungen';
    case 'look': return 'Ausgabe & Look';
    case 'stinger': return 'Stinger';
  }
}

// Order of the scene entries in the sidebar and on Live.
export const SCENE_ORDER: string[] = ['starting', 'intermission', 'just-chatting', 'game', 'ending', 'chat', 'alert'];

export function orderedSceneIds(scenes: ScenesConfig | null | undefined): string[] {
  const ids = Object.keys(scenes || {});
  return [...SCENE_ORDER.filter((id) => ids.includes(id)), ...ids.filter((id) => !SCENE_ORDER.includes(id))];
}
