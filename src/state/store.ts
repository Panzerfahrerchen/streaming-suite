// src/state/store.js
//
// Module-level client-state store built on React's useSyncExternalStore.
// Holds the live state tree ({__global__, <sceneId>: {...}}), mutated in place
// on each change, and a monotonic VERSION exposed as the snapshot so the hook
// stays referentially stable and never loop-guards against it.

import { useSyncExternalStore } from 'react';
import type { StateTree, UsableEntry } from '../../shared/types';
import { instanceConfigOf } from '../shared/util.ts';
import { getUsable } from '../usables/registry.ts';

// Live state tree. Mutated in place by setState; getState() returns this ref.
let tree: StateTree = {};

// Monotonic version. useSyncExternalStore requires getSnapshot() to return a
// value that is referentially stable between calls unless the data changed.
// Because we mutate `tree` in place, returning the tree reference would trip
// React's "getSnapshot should be cached" guard and infinite-loop; bumping this
// integer on every mutation and returning it is the standard safe pattern.
let VERSION = 0;

const listeners = new Set<() => void>();

// Notify every subscribed listener after a mutation.
function notify() {
  for (const l of listeners) l();
}

// Register a listener; returns an unsubscribe function.
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return function unsubscribe() {
    listeners.delete(listener);
  };
}

// Snapshot handed to useSyncExternalStore: stable across renders unless the tree
// changed (VERSION only changes on mutation).
export function getSnapshot(): number {
  return VERSION;
}

// The current tree (live reference).
export function getState(): StateTree {
  return tree;
}

// Replace/seed the whole tree (used when /api/state loads on mount).
export function setTree(next: StateTree | null | undefined): void {
  tree = next || {};
  VERSION++;
  notify();
}

// Nested setter mirroring api.js / control.js: split keyPath on '.', create any
// missing intermediate objects, then assign the value at the leaf (or, when
// `merge` is truthy, shallow-merge it into the existing leaf object).
function setNested(obj: Record<string, unknown>, keyPath: string, value: unknown, merge?: boolean): void {
  const parts = keyPath.split('.');
  if (parts.some((s) => s === '__proto__' || s === 'constructor' || s === 'prototype')) return; // would reach Object.prototype
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i] as string; // i is within the array
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
    if (cur[key] == null || typeof cur[key] !== 'object') cur[key] = {};
    cur = cur[key] as Record<string, unknown>; // an object, ensured on the line above
  }
  const leaf = parts[parts.length - 1] as string; // a split always yields at least one part
  if (leaf === '__proto__' || leaf === 'constructor' || leaf === 'prototype') return;
  if (merge && cur[leaf] != null && typeof cur[leaf] === 'object') {
    cur[leaf] = Object.assign(cur[leaf] as object, value); // a shallow merge of the new fields into the stored object
  } else {
    cur[leaf] = value;
  }
}

// Mutate the tree at scene+'.'+keyPath (merge shallow-merges into the leaf),
// bump VERSION, and notify subscribers so React re-renders.
export function setState(scene: string | number, keyPath: string, value: unknown, merge?: boolean): void {
  setNested(tree, String(scene) + '.' + keyPath, value, merge);
  VERSION++;
  notify();
}

// Slice for a scene + stateEvent key, or undefined when absent.
// Dotted events ('timer.config') are written nested by setState / the server
// (scene.timer.config); an older hand-seeded state.json may hold the flat key
// instead. Nested wins, flat is the fallback.
// T is the shape the caller expects of this slice (see shared/types.d.ts); the stored data is only trusted that far.
export function getSlice<T = unknown>(sceneId: string, stateEvent: string): T | undefined {
  const s = tree[sceneId] as Record<string, unknown> | undefined; // a scene's slices (callers never ask for '__global__' this way)
  if (!s) return undefined;
  const nested = stateEvent.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), s);
  return (nested !== undefined ? nested : s[stateEvent]) as T | undefined;
}

// Per-usable instance slice = defaults ⊕ stored ⊕ instanceConfig.
//
// RULING: kept the fixed 2-arg signature `getInstanceSlice(sceneId, entry)`.
// The scene-entry itself does not carry `defaults`/`stateEvent`, so we resolve
// them by reading the registry via getUsable. This is NOT a circular import:
// usables/ -> util only, so store -> usables -> util is a DAG. The merge order
// matches the original control.js sliceFor, so instanceConfig wins.
// S is the slice shape the caller expects of this usable (see shared/types.d.ts); the merged data is only trusted that far.
export function getInstanceSlice<S = Record<string, unknown>>(sceneId: string, entry: string | UsableEntry, layoutCopy?: Record<string, Record<string, unknown>>): S {
  const e = (entry instanceof Object) ? entry : { usable: entry };
  const u = getUsable(e.usable);
  const stored = u ? getSlice<Record<string, unknown>>(sceneId, u.stateEvent) : undefined;
  // layoutCopy (optional) = a layout's default copy for this usable; it sits
  // between the usable defaults and stored panel values.
  const copy = (layoutCopy && layoutCopy[e.usable]) || {};
  return Object.assign({}, u ? u.defaults : {}, copy, stored, instanceConfigOf(entry)) as S; // the merge has the usable's slice shape
}

const identity = <T,>(x: T): T => x;

// useStore(selector = identity): subscribes to the store (snapshot = VERSION)
// and recomputes selector(getState()) on every version bump.
export function useStore<T = StateTree>(selector: (tree: StateTree) => T = identity as unknown as (tree: StateTree) => T): T { // the default returns the tree itself
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return selector(getState());
}