import { useState } from 'react';
import type { AlertKind } from '../../../../shared/types';
import { Link } from '../../../router/index.tsx';
import { savePatch } from '../../save.ts';
import { showToast } from '../../shell/toast.ts';
import { postJson } from '../../post.ts';
import { hrefFor } from '../../routes.ts';
import { ALERT_KINDS } from '../../alertKinds.ts';
import { Card, Btn, Lbl, Icon } from '../../ui/ui.tsx';
import { resolveSource } from '../../../scenes/layouts/alertPlacement.ts';

export default function AlertTestCard({ source }: { source?: unknown }) { // the stored (loose) alertSource setting
  // In third-party mode the server drops native alerts, so a test here would show nothing: the card is inert and says where to test.
  const thirdparty = resolveSource(source) === 'thirdparty';
  const [name, setName] = useState('TestViewer');
  const [line, setLine] = useState('Resub · 6 Monate');

  const fire = (kind: AlertKind, label: string) => postJson('/api/twitch/test/alert', { kind })
    .then(() => showToast('Test-Alert „' + label + '“ gesendet'))
    .catch(() => showToast('Test-Alert „' + label + '“ fehlgeschlagen'));

  // a fresh id and timestamp so the overlay plays it again and a reloaded source ignores it later
  const show = () => savePatch('alert', 'alert.update', {
    headline: name, subtext: line, visible: true, ttlMs: 5000, id: 'manual-' + Date.now(), at: Date.now()
  }, false).then(() => showToast('Eigener Alert angezeigt')).catch(() => showToast('Eigener Alert fehlgeschlagen'));

  return (
    <Card className="full" title="Alert testen" sub={thirdparty ? 'Die Alerts kommen jetzt vom Drittanbieter.' : 'Spielt den Alert mit deinen Texten und Sounds ab'}
          actions={<Link className="btn g" to={hrefFor('alerts')}>Alerts bearbeiten</Link>}>
      {thirdparty && <p role="note" className="hint warn">Getestet wird beim Drittanbieter: im Alert-Editor von Streamlabs oder StreamElements gibt es einen eigenen Test-Knopf.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
        {ALERT_KINDS.map(([kind, label]) => (
          <Btn key={kind} disabled={thirdparty} onClick={() => fire(kind, label)} style={{ justifyContent: 'flex-start' }}><Icon name="play" size={14} />{label}</Btn>
        ))}
      </div>
      <div className="inline" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
        <span style={{ fontWeight: 700, fontSize: 14, paddingBottom: 10, flex: '0 0 auto' }}>Eigener Alert</span>
        <Lbl label="Name" className="grow"><input className="in" disabled={thirdparty} value={name} onChange={(e) => setName(e.target.value)} /></Lbl>
        <Lbl label="Zeile darunter" className="grow"><input className="in" disabled={thirdparty} value={line} onChange={(e) => setLine(e.target.value)} /></Lbl>
        <Btn disabled={thirdparty} onClick={show}>Anzeigen</Btn>
      </div>
    </Card>
  );
}
