import type { SetupSnapshot } from '../../../shared/types';

// Where an unfinished first run or a new version goes; null means the panel may show.
export function gateTarget(setup: SetupSnapshot): string | null {
  if (!setup.completed && (!setup.configured || setup.started)) return '/control/wizard/';
  if (setup.configured && setup.lastVersion !== setup.version) return '/control/update/';
  return null;
}
