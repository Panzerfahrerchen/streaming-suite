// src/state/commandBus.js
//
// Per-scene command emitter. State updates flow through the store (store.js);
// non-state commands (e.g. infocard.show, chat.message) flow through here. Backed by
// a nested map Map<scene, Map<event, Set<fn>>> and robust to missing keys.

// What a command carries depends on the event; the listener narrows it.
export type CommandListener = (value: unknown) => void;

const bus = new Map<string, Map<string, Set<CommandListener>>>();

// sceneMap[scene][event] -> Set<fn>, creating any missing levels on use.
function eventSet(scene: string, event: string, create: boolean): Set<CommandListener> | null {
  let sceneMap = bus.get(scene);
  if (!sceneMap && create) {
    sceneMap = new Map();
    bus.set(scene, sceneMap);
  }
  if (!sceneMap) return null;
  let set = sceneMap.get(event);
  if (!set && create) {
    set = new Set();
    sceneMap.set(event, set);
  }
  return set || null;
}

// Subscribe fn to (scene, event). Returns an unsubscribe function.
export function on(scene: string, event: string, fn: CommandListener): () => void {
  const set = eventSet(scene, event, true) as Set<CommandListener>; // created on demand
  set.add(fn);
  return function off() {
    (eventSet(scene, event, false) as Set<CommandListener>).delete(fn); // on() created it
  };
}

// Remove a specific fn from (scene, event); no-op if absent.
export function off(scene: string, event: string, fn: CommandListener): void {
  const set = eventSet(scene, event, false);
  if (set) set.delete(fn);
}

// Invoke every listener for (scene, event) with value.
export function emit(scene: string, event: string, value: unknown): void {
  const set = eventSet(scene, event, false);
  if (!set) return;
  for (const fn of set) fn(value);
}