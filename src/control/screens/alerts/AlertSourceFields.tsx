import { useState } from 'react';
import type { AlertEmbedInfo, AlertSource, EmbedSlot } from '../../../../shared/types';
import { Btn, Seg } from '../../ui/ui.tsx';
import { activeSlot } from '../../../scenes/layouts/alertPlacement.ts';
import type { EmbedWriteResult } from './useAlertEmbed.ts';

interface Props {
  source: AlertSource;
  info: AlertEmbedInfo | null;
  onSource: (source: AlertSource) => void;
  onSave: (slot: EmbedSlot, url: string) => Promise<EmbedWriteResult>;
  onRemove: (slot: EmbedSlot) => Promise<EmbedWriteResult>;
}

// Explains the two modes; shown in the subtitle of the card (alert scene page) and in the wizard step.
export const SOURCE_HINT = 'Drittanbieter: Streamlabs oder StreamElements zeigt die Alerts, Streaming Suite blendet sie nur ein.';

const FIELD_LABEL: Record<EmbedSlot, string> = { donation: 'Nur Spenden (optional)', full: 'Alle Alerts' };

// One write-only URL field: it is always empty after render and after saving; only the host of a stored URL is shown.
function UrlField({ slot, label, locked, info, onSave, onRemove }: {
  slot: EmbedSlot; label: string; locked: boolean; info: AlertEmbedInfo | null;
  onSave: Props['onSave']; onRemove: Props['onRemove'];
}) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState<EmbedWriteResult | null>(null); // 'error' or 'invalid' while a note shows
  const [busy, setBusy] = useState(false);
  const stored = info ? info[slot] : null;
  const run = async (job: () => Promise<EmbedWriteResult>, clear: boolean) => {
    setBusy(true);
    const result = await job();
    setBusy(false);
    setFailed(result === 'ok' ? null : result);
    if (result === 'ok' && clear) setUrl('');
  };
  return (
    <div className="lbl">
      <span>{label}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="in" type="password" aria-label={label} placeholder="Alert-Box-URL einfügen" autoComplete="off"
               spellCheck={false} style={{ flex: '1 1 260px' }} value={url}
               onChange={(e) => { setUrl(e.target.value); setFailed(null); }} />
        <Btn variant="p" aria-label={label + ': Speichern'} disabled={locked || busy || url.trim() === ''}
             onClick={() => run(() => onSave(slot, url.trim()), true)}>Speichern</Btn>
        {stored?.set && <Btn disabled={busy} aria-label={label + ': Entfernen'} onClick={() => run(() => onRemove(slot), false)}>Entfernen</Btn>}
      </div>
      <span className="hint">{stored?.set ? 'URL gespeichert · ' + (stored.host ?? 'unbekannter Host') : 'nicht verbunden'}</span>
      {failed === 'invalid' && <span role="alert" className="hint warn">Nur https-Links von streamlabs.com oder streamelements.com werden akzeptiert.</span>}
      {failed === 'error' && <span role="alert" className="hint warn">Das hat nicht geklappt. Bitte noch einmal versuchen.</span>}
    </div>
  );
}

// Alert source and the write-only third-party URLs. Shared by the Alert-Quelle card (scene page) and the wizard step.
export function AlertSourceFields({ source, info, onSource, onSave, onRemove }: Props) {
  const thirdparty = source === 'thirdparty';
  const slot = activeSlot(source);
  return (
    <>
      <div className="lbl">Alert-Quelle
        <Seg label="Alert-Quelle" fill value={source} onChange={(v) => onSource(v === 'thirdparty' ? 'thirdparty' : 'native')}
             options={[{ value: 'native', label: 'Eigene Alerts' }, { value: 'thirdparty', label: 'Drittanbieter' }]} />
      </div>
      {info?.secrets.state === 'unavailable' && (
        <p role="alert" className="hint warn">Der Schlüsselbund des Systems ist nicht verfügbar. URLs können nicht gespeichert werden.</p>
      )}
      {/* Only the field of the current mode is shown. The other slot's stored URL is kept (not deleted), so switching
          modes shows that field again with its host. key = slot: a mode switch never carries typed text over. */}
      <UrlField key={slot} slot={slot} label={FIELD_LABEL[slot]} locked={info?.secrets.state === 'unavailable'}
                info={info} onSave={onSave} onRemove={onRemove} />
      {thirdparty && info && !info.full.set && <p role="note" className="hint warn">Noch keine URL: es erscheinen keine Alerts</p>}
    </>
  );
}
