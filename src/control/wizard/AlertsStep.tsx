import { useState } from 'react';
import WizardShell from './WizardShell.tsx';
import { AlertSourceFields, SOURCE_HINT } from '../screens/alerts/AlertSourceFields.tsx';
import { useAlertEmbed } from '../screens/alerts/useAlertEmbed.ts';
import { resolveSource } from '../../scenes/layouts/alertPlacement.ts';
import { savePatch } from '../save.ts';
import { useLive } from '../../state/useLive.ts';
import { useStore } from '../../state/store.ts';
import { navigate } from '../../router/index.tsx';

const FAILED = 'Speichern fehlgeschlagen';

// Step 4. The source saves immediately; Weiter without a choice saves the built-in alerts, so the update
// check does not ask again. An existing choice is never overwritten, and nothing is saved before the state loaded.
export default function AlertsStep({ onClose }: { onClose: () => void }) {
  const loaded = useLive();
  const global = useStore().__global__ || {};
  const source = resolveSource(global.alertSource);
  const { info, save, remove } = useAlertEmbed();
  const [notice, setNotice] = useState('');

  const onSource = (value: string) => {
    setNotice('');
    savePatch('__global__', 'alertSource', value, false).catch(() => setNotice(FAILED));
  };

  const onNext = () => {
    if (loaded && !global.alertSource) savePatch('__global__', 'alertSource', 'native', false).catch(() => { /* never blocks; asked again later */ });
    navigate('/control/wizard/done/');
  };

  return (
    <WizardShell
      step={4}
      onClose={onClose}
      back={{ label: 'Zurück', onClick: () => navigate('/control/wizard/look/') }}
      next={{ label: 'Weiter', onClick: onNext }}
    >
      <div className="wiz-head1">
        <p className="sec">SCHRITT 4 VON 4</p>
        <h1>Alerts</h1>
        <p className="lead">Woher kommen die Alerts im Bild? {SOURCE_HINT}</p>
      </div>

      {notice && <p role="alert" className="hint warn">{notice}</p>}

      <section className="card look" aria-label="Alert-Quelle">
        <AlertSourceFields source={source} info={info} onSource={onSource} onSave={save} onRemove={remove} />
      </section>
    </WizardShell>
  );
}
