import { useEffect, type ReactNode } from 'react';
import type { Global, Resolution, SceneEntry } from '../../shared/types';
import type { LayoutSlices, LayoutSlots } from './layouts/types.ts';
import { useLive, getScenes } from '../state/useLive.ts';
import { useStore, getInstanceSlice, getSlice } from '../state/store.ts';
import { getUsable } from '../usables/registry.ts';
import { instanceConfigOf } from '../shared/util.ts';
import { layoutCopy } from './layouts/channel.ts';
import { LAYOUTS } from './layouts/index.ts';
import './scene.css';

const DEFAULT_RES = { width: 1920, height: 1080 };

// A usable as the scene renders it. The registry's usables each take their own slice shape; the merged slice
// is trusted to match (see getInstanceSlice), so it travels as unknown.
interface Renderable {
  name: string;
  stateEvent: string;
  Scene(props: { scene: string; slice: unknown; globals: Global }): ReactNode;
  Slots(props: { scene: string; slice: unknown; globals: Global }): Record<string, ReactNode>;
}

// An optional usable stays hidden until its stored + instance config is fully filled in.
function hasValue(obj: unknown) {
  if (!obj || typeof obj !== 'object') return false;
  for (const k in obj) {
    const v = (obj as Record<string, unknown>)[k];
    if (v === undefined || v === null || v === '') return false;
  }
  return Object.keys(obj).length > 0;
}

export default function Scene({ id }: { id: string }) {
  // the talk layout shows Twitch alerts itself, from the alert scene's slice
  useLive([id, '__global__', 'alert']);
  const state = useStore();
  const entry = getScenes()[id];
  const theme = (entry && entry.theme) || {};
  const globals = (state.__global__ as Global | undefined) || {};
  const res = globals.resolution || DEFAULT_RES;

  useEffect(() => {
    const root = document.documentElement;
    if (theme.bg) root.style.setProperty('--bg', theme.bg);
    if (theme.fg) root.style.setProperty('--fg', theme.fg);
  }, [theme.bg, theme.fg]);

  if (!entry) return null;
  return <SceneView id={id} entry={entry} globals={globals} res={res} />;
}

// Pure render of one scene: layout-driven when entry.layout names a known layout,
// otherwise the legacy centred stack of usables.
export function SceneView({ id, entry, globals, res = DEFAULT_RES }: { id: string; entry: SceneEntry; globals: Global; res?: Partial<Resolution> }) {
  if (!Array.isArray(entry.usables)) {
    console.warn('Scene', id, 'missing or has no usables');
    return null;
  }
  const width = res.width || 1920;
  const height = res.height || 1080;
  const layout = entry.layout ? LAYOUTS[entry.layout as keyof typeof LAYOUTS] : null; // an unknown name finds nothing (or an inherited member), as before
  if (entry.layout && !layout) console.warn('Scene', id, 'unknown layout', entry.layout);

  const items: { i: number; u: Renderable; slice: unknown }[] = [];
  entry.usables.forEach((raw, i) => {
    const e = raw instanceof Object ? raw : { usable: raw };
    const u = getUsable(e.usable) as Renderable | undefined; // each usable's slice shape is trusted, see Renderable
    if (!u) return;
    if (e.optional === true && !hasValue({ ...getSlice<Record<string, unknown>>(id, u.stateEvent), ...instanceConfigOf(e) })) return;
    items.push({ i, u, slice: getInstanceSlice(id, e, layout ? layoutCopy(layout, globals) : undefined) });
  });

  if (!layout) {
    return (
      <main id="scene-root" style={{ width: width + 'px', height: height + 'px', left: 0, top: 0 }}>
        {items.map(({ i, u, slice }) => <u.Scene key={i} scene={id} slice={slice} globals={globals} />)}
      </main>
    );
  }

  // Slots from every usable; the intermission layout simply ignores `timer`.
  const slots: LayoutSlots = {};
  const slices: LayoutSlices = {};
  items.forEach(({ u, slice }) => {
    Object.assign(slots, u.Slots({ scene: id, slice, globals }));
    slices[u.name] = slice;
  });
  const { Layout, ground } = layout;
  return (
    <main id="scene-root" style={{ width: width + 'px', height: height + 'px', left: 0, top: 0 }}>
      <div className={'stage ground-' + ground} style={{ transform: `scale(${width / 1920})` }}>
        <Layout slots={slots} globals={globals} slices={slices} scene={id} />
      </div>
    </main>
  );
}
