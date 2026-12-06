import { savePatch } from '../../save.ts';
import { showToast } from '../../shell/toast.ts';
import { Card, Tile } from '../../ui/ui.tsx';
import { ALERT_PLACEMENTS, resolvePlacement } from '../../../scenes/layouts/alertPlacement.ts';
import { PLACEMENT_LABELS } from '../alerts/placementLabels.ts';

// Where alerts appear, changeable during the stream. The value is the stored (loose) setting.
export default function AlertPositionCard({ placement }: { placement?: unknown }) {
  const current = resolvePlacement(placement);
  const set = (value: (typeof ALERT_PLACEMENTS)[number]) => {
    const label = PLACEMENT_LABELS[value];
    savePatch('__global__', 'alertPlacement', value, false)
      .then(() => showToast('Alert-Position: ' + label))
      .catch(() => showToast('Alert-Position: Speichern fehlgeschlagen'));
  };
  return (
    <Card title="Alert-Position" sub="Wo Alerts im Bild erscheinen · wirkt sofort">
      <div role="group" aria-label="Alert-Position" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gridAutoRows: '56px', gap: 6, padding: 8, borderRadius: 8, background: 'var(--ground)', border: '1px solid var(--line)' }}>
        {ALERT_PLACEMENTS.map((p) => (
          <Tile key={p} pressed={p === current} onClick={() => set(p)}>{PLACEMENT_LABELS[p]}</Tile>
        ))}
      </div>
    </Card>
  );
}
