import type { ReactNode } from 'react';

// What every usable module exports as its default and the registry hands out. S is the slice the usable
// reads: its stored state over `defaults` (see getInstanceSlice in state/store.ts).
export interface Usable<S> {
  name: string;
  events: string[];
  stateEvent: string;
  defaults: S;
  Scene: (props: { scene: string; slice: S }) => ReactNode;
  Slots: (props: { scene: string; slice: S }) => Record<string, ReactNode>;
}
