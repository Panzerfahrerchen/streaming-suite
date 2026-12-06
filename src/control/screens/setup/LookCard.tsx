import type { Global } from '../../../../shared/types';
import { resolveLook } from '../../../theme/look.ts';
import { ACCENT_PRESETS, MAIN_PRESETS } from '../../../theme/colors.ts';
import { Btn } from '../../ui/ui.tsx';

export const RES: Record<string, [number, number]> = { '720p': [1280, 720], '1080p': [1920, 1080], '1440p': [2560, 1440] };

// A colour's preset name, or its hex when it is a custom one.
export function colorName(hex: string, presets: readonly { name: string; hex: string }[]): string {
  return presets.find((p) => p.hex.toLowerCase() === hex.toLowerCase())?.name ?? hex;
}

// "Farben & Logo": the current choices at a glance; "Ändern" opens the same fields as the wizard.
export default function LookCard({ global, open, onToggle }: { global: Global; open: boolean; onToggle: () => void }) {
  const look = resolveLook(global);
  const res = global.resolution && global.resolution.label ? global.resolution.label : '1080p';
  return (
    <div className="card">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 28px', alignItems: 'center' }}>
          <span>{res}</span>
          <span className="rswatch" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="sw" aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 4, background: look.main, border: '1px solid var(--line)' }} />Haupt: {colorName(look.main, MAIN_PRESETS)}</span>
          <span className="rswatch" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="sw" aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 4, background: look.accent, border: '1px solid var(--line)' }} />Akzent: {colorName(look.accent, ACCENT_PRESETS)}</span>
          <span>{look.ground === 'light' ? 'Hell' : 'Dunkel'}</span>
          <span style={{ color: 'var(--muted)' }}>{look.logo ? 'Logo gesetzt' : 'Kein Logo'}</span>
        </div>
        <Btn onClick={onToggle} aria-expanded={open ? 'true' : 'false'}>{open ? 'Schließen' : 'Ändern'}</Btn>
      </div>
    </div>
  );
}
