import { useEffect, useRef, useState } from 'react';

export type MarkerPhase = 'hidden' | 'writing' | 'shown' | 'fading';
export interface MarkerOptions { writeMs?: number; fadeMs?: number; periodMs?: number; startDelayMs?: number; gapMs?: number; holdMs?: number }

const DEFAULTS = { writeMs: 1200, fadeMs: 600, periodMs: 40000, startDelayMs: 1000, gapMs: 2000 };

// Per-note offsets so several notes on one screen never run in lockstep: each
// starts a little later and runs a slightly longer cycle than the one before.
export function markerStagger(index: number): { startDelayMs: number; periodMs: number } {
  const k = ((index % 3) + 3) % 3;
  return { startDelayMs: 1000 + k * 1500, periodMs: 40000 + k * 3000 };
}

// Marker-note cycle: hidden -> (startDelayMs) writing -> (writeMs) shown ->
// (holdMs) fading -> (fadeMs) hidden, then writing again periodMs after the
// previous write started. holdMs defaults to whatever leaves only gapMs hidden
// between runs. A setTimeout chain, so nothing drifts or stacks.
export function createMarkerCycle(options: MarkerOptions | undefined, onPhase: (phase: MarkerPhase) => void): { start(): void; stop(): void } {
  const o = { ...DEFAULTS, ...options };
  const holdMs = o.holdMs != null ? o.holdMs : Math.max(0, o.periodMs - o.writeMs - o.fadeMs - o.gapMs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const at = (ms: number, fn: () => void): void => { if (!stopped) timer = setTimeout(fn, ms); };

  function write() {
    onPhase('writing');
    const writeStart = Date.now();
    at(o.writeMs, () => {
      onPhase('shown');
      at(holdMs, () => {
        onPhase('fading');
        at(o.fadeMs, () => {
          onPhase('hidden');
          at(Math.max(0, o.periodMs - (Date.now() - writeStart)), write);
        });
      });
    });
  }

  return {
    start() {
      stopped = false;
      onPhase('hidden');
      at(o.startDelayMs, write);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    }
  };
}

let noteCounter = 0;

// `enabled: false` = the caller drives the phase itself (e.g. a note sharing one
// cycle with an arrow or a tape strip), so no cycle is started here.
export function useMarkerPhase(options?: MarkerOptions, enabled = true): MarkerPhase {
  const [phase, setPhase] = useState<MarkerPhase>('hidden');
  const index = useRef<number | null>(null);
  if (index.current === null) index.current = noteCounter++;
  useEffect(() => {
    if (!enabled) return undefined;
    const c = createMarkerCycle({ ...markerStagger(index.current as number), ...options }, setPhase); // set during the first render
    c.start();
    return () => c.stop();
    // options are treated as constant for a mounted note
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  return phase;
}
