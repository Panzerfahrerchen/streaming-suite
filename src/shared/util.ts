// Per-instance config for a scenes.json usable entry = its top-level keys other
// than `usable` / `optional` (e.g. {position, shape} for cam, {headline, subtext}
// for text). Shared by the scene view and the control panel.
import type { UsableEntry } from '../../shared/types';

export function instanceConfigOf(entry: string | UsableEntry): Record<string, unknown> {
   const e: Record<string, unknown> = (entry instanceof Object) ? entry : { usable: entry };
   const out: Record<string, unknown> = {};
   for (const k in e) {
     if (k !== 'usable' && k !== 'optional') out[k] = e[k];
        }
   return out;
}
