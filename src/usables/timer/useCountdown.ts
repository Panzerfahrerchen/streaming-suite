import { useEffect, useState, useSyncExternalStore } from 'react';
import type { TimerRun } from '../../../shared/types';
import { useStore, getSlice } from '../../state/store.ts';
import { serverNow, subscribeClock, clockVersion } from '../../state/clock.ts';
import { remaining, validRun, type Countdown } from './countdown.ts';

const TICK_MS = 200; // finer than a second, so two views never show different seconds for long

// The countdown of a scene: the stored run (written by the server when it was started) against the server's
// clock. Nothing here starts or resets it, so reloading a source or navigating the panel changes nothing.
// The time is read fresh on every render (the interval only asks for a new render), so a value that has
// been sitting in state for a while can never be shown.
export function useCountdown(scene: string, idleSeconds: number): Countdown & { run: TimerRun | null } {
  const run = useStore(() => getSlice<TimerRun>(scene, 'timer.run'));
  const clock = useSyncExternalStore(subscribeClock, clockVersion, clockVersion); // changes when the server clock offset is measured
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!validRun(run)) return undefined;
    const id = setInterval(() => {
      setTick((n) => n + 1);
      if (serverNow() >= run.endsAt) clearInterval(id);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [run, clock]);

  return { ...remaining(run, serverNow(), idleSeconds), run: validRun(run) ? run : null };
}
