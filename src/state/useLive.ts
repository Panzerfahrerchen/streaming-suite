// src/state/useLive.js
//
// React glue that loads the live state tree + scenes config on mount and keeps
// the module store in sync with the server's /events SSE stream. Non-state
// commands are routed to the per-scene command bus.

import { useEffect, useState } from 'react';
import type { ScenesConfig, StateTree, TimerRun } from '../../shared/types';

// One /events message as it arrives: a state change (with a keyPath) or a command (without), read defensively.
// (the scene is whatever the panel sent, which is always a scene id string)
interface WireMessage { scene?: string | null; event?: string; keyPath?: string | null; value?: unknown; merge?: boolean }
import { setTree, setState, getSlice } from './store.ts';
import { emit } from './commandBus.ts';
import { syncClock } from './clock.ts';

// Scenes config, reachable module-wide. Seedable from useLive; getScenes() reads
// it (read by the control panel and Scene rendering).
let scenes: ScenesConfig = {};

export function getScenes(): ScenesConfig {
  return scenes;
}

export function setScenes(next: ScenesConfig | null | undefined): void {
  scenes = next || {};
}

// PATCH /api/state then mirror the change into the local store so the panel
// re-renders immediately instead of waiting for the SSE echo. `merge` defaults
// to false when not passed (the panel patches the whole slice with merge:false).
export async function patch(scene: string, keyPath: string, value: unknown, merge?: boolean): Promise<void> {
  const doMerge = !!merge;
  const res = await fetch('/api/state', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scene: scene, keyPath: keyPath, value: value, merge: doMerge })
   });
  if (!res || !res.ok) throw new Error('save failed');
  setState(scene, keyPath, value, doMerge);
}

// POST /api/timer/start: (re)start a scene's countdown. The server stores the end time (its own clock) and
// every view derives the remaining time from it; the run is mirrored into the local store at once.
export async function startTimer(scene: string, seconds: number): Promise<void> {
  const res = await fetch('/api/timer/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scene: scene, seconds: seconds })
  });
  if (!res || !res.ok) throw new Error('timer start failed');
  const { run } = (await res.json()) as { run: TimerRun }; // the server's answer to a successful start
  // The SSE message with this run usually arrives first; with two panels a newer run may already be here.
  const current = getSlice<TimerRun>(scene, 'timer.run');
  if (!current || !(current.endsAt > run.endsAt)) setState(scene, 'timer.run', run, false);
}

// POST /api/broadcast — fire a non-state command at a usable in a scene.
export async function command(scene: string, event: string, payload: unknown): Promise<void> {
  await fetch('/api/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scene: scene, event: event, payload: payload })
   });
}

// useLive(ids): on mount, load /api/state into the store, load /api/scenes into
// the module scenes var, and open a single /events EventSource. Each message
// whose data.scene is in `ids`:
//   - has a keyPath      -> a state update  -> setState(scene, keyPath, value, merge)
//   - has no keyPath     -> a command        -> emit(scene, event, value)
// This matches the server: PATCH emits with a keyPath (state), POST /api/broadcast
// emits without one (command). Empty dep array = mount only, so it is idempotent
// across re-mounts; cleanup closes the EventSource.
// Returns true once /api/state has been loaded into the store by this mount; until then the store may still
// be empty, so an absent value there does not mean the server has none.
export function useLive(ids?: string[]): boolean {
  const [loaded, setLoaded] = useState(false);
  useEffect(function () {
    let mounted = true;
    // ids omitted = listen to every scene (the control panel).
    const idSet = ids ? new Set(ids) : null;
    let es: EventSource | null = null;

    (async function load() {
      // The countdown is measured against the server's clock; no need to wait for it.
      syncClock();
      // Scenes first: setTree below bumps the store version, which is what
      // re-renders subscribers, so getScenes() is populated by then.
      try {
        const rs = await fetch('/api/scenes');
        if (rs.ok) setScenes((await rs.json()) as ScenesConfig || {}); // the scenes config as served
       } catch (_) { /* keep empty scenes */ }
      try {
        const r = await fetch('/api/state');
        if (r.ok) {
          setTree((await r.json()) as StateTree || {}); // the state tree as served
          if (mounted) setLoaded(true);
        }
       } catch (_) { /* offline / not started: keep empty tree */ }
    })();

    es = new EventSource('/events');
    es.onmessage = function onMessage(e) {
      let data: WireMessage | null = null;
      try { data = JSON.parse(e.data) as WireMessage | null; } catch (_) { return; } // wire format, read defensively below
      if (!data || data.scene == null || (idSet && !idSet.has(data.scene))) return;
      if (data.keyPath != null) {
        setState(data.scene, data.keyPath, data.value, data.merge);
      } else {
        emit(data.scene, data.event as string, data.value); // a command names its event; a missing one simply finds no listener
      }
   };
    es.onerror = function () { /* browser reconnects automatically */ };

    return function cleanup() {
      mounted = false;
      if (es) es.close();
    };
   // Intentionally mount-only: re-run would re-open a second EventSource.
  }, []);
  return loaded;
}