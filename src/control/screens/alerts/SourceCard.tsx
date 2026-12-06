import { useState } from 'react';
import type { AlertEmbedInfo, EmbedSlot } from '../../../../shared/types';
import { Card } from '../../ui/ui.tsx';
import { savePatch } from '../../save.ts';
import { resolveSource } from '../../../scenes/layouts/alertPlacement.ts';
import { AlertSourceFields, SOURCE_HINT } from './AlertSourceFields.tsx';
import type { EmbedWriteResult } from './useAlertEmbed.ts';

interface Props {
  source: unknown; // the stored (loose) setting
  info: AlertEmbedInfo | null;
  hasEmbed: boolean; // a URL exists for the current mode
  onSave: (slot: EmbedSlot, url: string) => Promise<EmbedWriteResult>;
  onRemove: (slot: EmbedSlot) => Promise<EmbedWriteResult>;
}

// Where alerts come from: the source switch and the URL field of the current mode. The embed info is fetched once
// by the scene page and handed in.
export default function SourceCard({ source, info, hasEmbed, onSave, onRemove }: Props) {
  const [saveFailed, setSaveFailed] = useState(false);
  const mode = resolveSource(source);
  const setSource = (value: string) => {
    savePatch('__global__', 'alertSource', value, false).then(() => setSaveFailed(false), () => setSaveFailed(true));
  };
  return (
    <Card title="Alert-Quelle" sub={`Woher die Alerts kommen. ${SOURCE_HINT}`} aria-label="Alert-Quelle">
      {saveFailed && <p role="alert" className="hint warn">Speichern fehlgeschlagen</p>}
      <AlertSourceFields source={mode} info={info} onSource={setSource} onSave={onSave} onRemove={onRemove} />
      {hasEmbed && <p className="hint">Fade-In und Fade-Out im Alert-Editor aktivieren, damit Alerts weich ein- und ausblenden.</p>}
    </Card>
  );
}
