import type { ReactNode } from 'react';
import type { CamUpdate, Global } from '../../../shared/types';

// What SceneView hands a layout: the usables' slots, keyed by slot name, and their slices by usable name.
export type LayoutSlots = Record<string, ReactNode>;
export interface LayoutSlices { cam?: CamUpdate; [usable: string]: unknown }
export interface LayoutProps { slots: LayoutSlots; globals: Global; slices: LayoutSlices; scene: string }
