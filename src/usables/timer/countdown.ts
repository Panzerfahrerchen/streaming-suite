// The countdown, as pure functions of a run (what the server stored when it was started) and a time.

import type { TimerRun } from '../../../shared/types';

export interface Countdown { total: number; running: boolean; done: boolean }

// A usable run: finite end time. Anything else (never started, hand-edited garbage) counts as no run.
export function validRun(run: TimerRun | null | undefined): run is TimerRun {
  return !!run && typeof run === 'object' && Number.isFinite(run.endsAt);
}

// What to show at `now` (server epoch ms). Without a run the timer is idle and shows the default
// duration, frozen. With a run it shows the whole seconds left (rounded up, so a fresh 5:00 reads 05:00
// and the last second reads 00:01); `running` is true until the end time is reached.
export function remaining(run: TimerRun | null | undefined, now: number, idleSeconds: number): Countdown {
  if (!validRun(run)) {
    const total = idleSeconds || 0;
    return { total, running: false, done: total <= 0 };
  }
  const left = Math.max(0, Math.ceil((run.endsAt - now) / 1000));
  return { total: left, running: left > 0, done: left <= 0 };
}

// Whole seconds as "05:00", or "1:05:00" from one hour on: what the scene, the panel and the previews show.
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const ss = String(s % 60).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  return s >= 3600 ? Math.floor(s / 3600) + ':' + mm + ':' + ss : mm + ':' + ss;
}
