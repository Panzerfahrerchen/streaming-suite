import text from './text/Text.tsx';
import timer from './timer/Timer.tsx';
import alert from './alert/Alert.tsx';
import cam from './cam/Cam.tsx';

// Registry of all usables, keyed by the id used in scenes.json.
export const registry = { text, timer, alert, cam };

export type AnyUsable = (typeof registry)[keyof typeof registry];

export function getUsable(id: string): AnyUsable | undefined {
  const u = registry[id as keyof typeof registry]; // an unknown id finds nothing (or an inherited member, as before) and is warned about below
  if (!u) console.warn('Unknown usable:', id);
  return u;
}
