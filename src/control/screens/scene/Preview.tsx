import type { CSSProperties } from 'react';
import type { CamUpdate, TextSlice, TimerConfig } from '../../../../shared/types';
import { formatDuration } from '../../duration.ts';

const BOX: Record<string, CSSProperties> = {
  'top-left': { left: '4%', top: '6%' }, 'top-right': { right: '4%', top: '6%' },
  'middle-left': { left: '4%', top: '34%' }, 'middle-right': { right: '4%', top: '34%' },
  'bottom-left': { left: '4%', bottom: '6%' }, 'bottom-right': { right: '4%', bottom: '6%' },
  fullscreen: { inset: 0, width: 'auto', height: 'auto' }
};

// Simplified live mock of the scene (not the real layout): updates as the slices change.
export default function Preview({ id, name, layout, slices }: { id: string; name: string; layout?: string; slices: { text?: TextSlice; cam?: CamUpdate; timer?: TimerConfig } }) {
  const text = slices.text || {};
  const cam = slices.cam;
  const timer = slices.timer;
  const lines = String(text.headline || '');
  return (
    <div role="img" aria-label={'Vorschau der Szene ' + name}
         style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--line)', background: 'var(--ground)', backgroundImage: 'linear-gradient(#0E1626 1px, transparent 1px), linear-gradient(90deg, #0E1626 1px, transparent 1px)', backgroundSize: '32px 32px' }}>
      {cam && layout !== 'chat' && (
        <span style={{ position: 'absolute', width: '34%', aspectRatio: '16 / 9', border: '2px dashed var(--p-main)', borderRadius: 6, ...(BOX[cam.position ?? ''] || BOX['bottom-left']) }} />
      )}
      {text.note && <span style={{ position: 'absolute', right: '6%', top: '9%', fontFamily: "'Caveat Brush', cursive", color: 'var(--p-accent)', fontSize: 18, transform: 'rotate(-5deg)' }}>{text.note}</span>}
      <div style={{ position: 'absolute', left: '6%', bottom: '12%', right: '6%', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {text.kicker && <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.16em', color: 'var(--p-main)', textTransform: 'uppercase' }}>{text.kicker}</span>}
        <span style={{ fontSize: 'clamp(18px, 4vw, 44px)', fontWeight: 900, fontStretch: '115%', lineHeight: .95, textTransform: 'uppercase', whiteSpace: 'pre-line' }}>{lines}</span>
        {timer && (
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 14, marginTop: 6 }}>
            <span style={{ fontSize: 28, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{formatDuration(timer.seconds || 0)}</span>
            {timer.note && <span style={{ fontFamily: "'Caveat Brush', cursive", color: 'var(--p-accent)', fontSize: 15 }}>{timer.note}</span>}
          </span>
        )}
      </div>
    </div>
  );
}
