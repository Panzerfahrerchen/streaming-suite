import { useSyncExternalStore } from 'react';
import { patch } from '../state/useLive.ts';

export interface SaveState { state: 'idle' | 'saving' | 'saved' | 'error'; at: number | null }

// Save indicator state for the top bar: every write goes through trackSave/savePatch.
let current: SaveState = { state: 'idle', at: null };
let pending = 0;
let failed = false; // a save in the current batch failed
const listeners = new Set<() => void>();

const set = (next: SaveState): void => { current = next; for (const l of listeners) l(); };

export function getSaveState(): SaveState { return current; }
export function resetSaveState(): void { pending = 0; failed = false; set({ state: 'idle', at: null }); }

export function useSaveState(): SaveState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getSaveState, getSaveState);
}

export async function trackSave<T>(promise: Promise<T>): Promise<T> {
  if (pending === 0) failed = false;
  pending += 1;
  set({ ...current, state: 'saving' });
  try {
    const result = await promise;
    pending -= 1;
    if (pending === 0) set(failed ? { ...current, state: 'error' } : { state: 'saved', at: Date.now() });
    return result;
  } catch (e) {
    pending -= 1;
    failed = true;
    if (pending === 0) set({ ...current, state: 'error' });
    throw e;
  }
}

export function savePatch(scene: string, keyPath: string, value: unknown, merge?: boolean): Promise<void> {
  return trackSave(patch(scene, keyPath, value, merge));
}
