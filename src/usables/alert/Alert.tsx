import { useEffect, useRef, useState } from 'react';
import type { AlertUpdate } from '../../../shared/types';
import { Rings, MarkerNote } from '../../theme/components.tsx';
import type { Usable } from '../types.ts';
import './Alert.css';

export const defaults: AlertUpdate = { headline: '', subtext: '', visible: false, ttlMs: 5000 };

const STALE_GRACE_MS = 2000;
const NONE = {};
// a visible slice whose server timestamp is older than its own lifetime: an old alert
const isStale = (s: AlertUpdate): boolean => !!s.visible && typeof s.at === 'number' && Date.now() - s.at > (s.ttlMs || 5000) + STALE_GRACE_MS;

// Shown while slice.visible, auto-hidden locally after ttlMs (no server round-trip).
// Phases: out (unmounted) -> in (slides in 600ms) -> leaving (slides out 450ms) -> out.
// A stale alert found on first render (browser source reloaded) is ignored: no banner, no sound.
export function AlertBanner({ slice: raw, compact = false }: { slice: AlertUpdate; compact?: boolean }) {
  // The banner is unmounted until the first alert, so the webfonts would only start loading
  // then and the first banner could render in fallback fonts: load them up front.
  useEffect(() => {
    if (!document.fonts || !document.fonts.load) return;
    ["800 1em 'Unbounded'", "700 1em 'Instrument Sans'", "1em 'Caveat Brush'"].forEach((f) => document.fonts.load(f).catch(() => {}));
  }, []);
  const [staleId] = useState<AlertUpdate['id'] | typeof NONE>(() => (isStale(raw) ? raw.id : NONE));
  const slice = raw.visible && raw.id === staleId ? { ...raw, visible: false } : raw;
  const [expired, setExpired] = useState(false);
  const [phase, setPhase] = useState<'out' | 'in' | 'leaving'>('out');
  const show = !!slice.visible && !expired;

  useEffect(() => {
    setExpired(false);
    if (!slice.visible) return undefined;
    const id = setTimeout(() => setExpired(true), slice.ttlMs || 5000);
    return () => clearTimeout(id);
  }, [slice.visible, slice.headline, slice.subtext, slice.ttlMs, slice.id]);

  // One sound per alert id; a missing file or blocked autoplay must never break the banner.
  const played = useRef<AlertUpdate['id'] | null>(null);
  useEffect(() => {
    if (!slice.visible || !slice.sound || played.current === slice.id) return;
    played.current = slice.id;
    try {
      const audio = new Audio(`/brand/sounds/${slice.sound}`);
      audio.volume = Math.min(1, Math.max(0, Number(slice.volume ?? 1)));
      const r = audio.play();
      if (r && r.catch) r.catch(() => {});
    } catch { /* ignore */ }
  }, [slice.visible, slice.sound, slice.volume, slice.id]);

  useEffect(() => {
    if (show) { setPhase('in'); return undefined; }
    setPhase((p) => (p === 'in' ? 'leaving' : p));
    const id = setTimeout(() => setPhase('out'), 450);
    return () => clearTimeout(id);
  }, [show]);

  if (phase === 'out') return null;
  // compact = the Just Chatting card: inverted against the ground (text colour as fill), label over name, no ring block
  if (compact) {
    return (
      <div className="alert-banner compact" data-phase={phase}>
        <div>
          {slice.subtext && <div className="m alert-label">{slice.subtext}</div>}
          <div className="h alert-name">{slice.headline || ''}</div>
          {slice.extra && <div className="alert-extra">{slice.extra}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="alert-banner" data-phase={phase}>
      <div className="alert-block"><Rings dot={false} inner={false} color="var(--rings-on-main)" /></div>
      <div className="alert-text">
        {slice.subtext && <div className="m alert-label">{slice.subtext}</div>}
        <div className="h alert-name">{slice.headline || ''}</div>
        {slice.extra && <div className="alert-extra">{slice.extra}</div>}
      </div>
      {slice.note && <MarkerNote size={36} rotate={-4} options={{ startDelayMs: 300, holdMs: 1e9, periodMs: 1e9 }}>{slice.note}</MarkerNote>}
    </div>
  );
}

export function Scene({ slice }: { slice: AlertUpdate }) {
  return (
    <div className="usable alert">
      <AlertBanner slice={slice} />
    </div>
  );
}

export function Slots({ slice }: { slice: AlertUpdate }) {
  return { alert: <AlertBanner slice={slice} /> };
}

export default { name: 'alert', events: ['alert.update'], stateEvent: 'alert.update', defaults, Scene, Slots } satisfies Usable<AlertUpdate>;
