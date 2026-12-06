import { useState } from 'react';
import { Card, Seg, radioKeyDown } from '../../ui/ui.tsx';
import { savePatch } from '../../save.ts';
import { ALERT_PLACEMENTS, resolveEmbedSize, resolvePlacement } from '../../../scenes/layouts/alertPlacement.ts';
import { PLACEMENT_LABELS } from './placementLabels.ts';

interface Props {
  placement: unknown; // the stored (loose) settings
  size: unknown;
  hasEmbed: boolean; // an embed URL exists for the current mode: only then does the size apply
}

// Where alerts appear (and, for a third-party alert box, how big). Its own card on the Alert-Overlay scene page.
export default function PlacementCard({ placement, size, hasEmbed }: Props) {
  const [saveFailed, setSaveFailed] = useState(false);
  const set = (key: string, value: unknown) => {
    savePatch('__global__', key, value, false).then(() => setSaveFailed(false), () => setSaveFailed(true));
  };
  const place = resolvePlacement(placement);
  const embedSize = resolveEmbedSize(size);
  return (
    <Card title="Position der Alerts" sub="Wo Alerts im Bild erscheinen." aria-label="Position der Alerts">
      {saveFailed && <p role="alert" className="hint warn">Speichern fehlgeschlagen</p>}
      <div role="radiogroup" aria-label="Position der Alerts" onKeyDown={radioKeyDown}
           style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {ALERT_PLACEMENTS.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={p === place ? 'true' : 'false'} tabIndex={p === place ? 0 : -1}
                  className={'pos' + (p === place ? ' sel' : '')} onClick={() => set('alertPlacement', p)}>{PLACEMENT_LABELS[p]}</button>
        ))}
      </div>
      {hasEmbed && (
        <div className="lbl">Größe des Drittanbieter-Alerts
          <Seg label="Größe des Drittanbieter-Alerts" fill value={String(embedSize)} onChange={(v) => set('alertEmbedSize', Number(v))}
               options={[{ value: '100', label: '100 %' }, { value: '75', label: '75 %' }, { value: '50', label: '50 %' }]} />
        </div>
      )}
    </Card>
  );
}
