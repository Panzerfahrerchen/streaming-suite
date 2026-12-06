import type { CamUpdate } from '../../../../shared/types';
import { savePatch } from '../../save.ts';
import { showToast } from '../../shell/toast.ts';
import { Card, Tile } from '../../ui/ui.tsx';
import { POSITIONS } from './helpers.ts';

export default function CameraCard({ position, slice = {} }: { position?: string; slice?: CamUpdate }) {
  const set = (value: string, label: string) => {
    savePatch('game', 'cam.update', { ...slice, position: value }, true)
      .then(() => showToast('Kamera: ' + label)).catch(() => {});
  };
  return (
    <Card title="Kamera" sub="Szene Game · OBS verschiebt die Kamera sofort">
      <div role="group" aria-label="Kameraposition" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: 'repeat(3, 48px)', gap: 6, padding: 8, borderRadius: 8, background: 'var(--ground)', border: '1px solid var(--line)' }}>
        {POSITIONS.map((p) => (
          <Tile key={p.value} pressed={position === p.value} onClick={() => set(p.value, p.label)}>{p.label}</Tile>
        ))}
      </div>
      <Tile pressed={position === 'fullscreen'} className="pushdown" onClick={() => set('fullscreen', 'Vollbild')}>Vollbild</Tile>
    </Card>
  );
}
