import WizardShell from './WizardShell.tsx';
import LookFields from '../look/LookFields.tsx';
import ScenePreview from '../look/ScenePreview.tsx';
import { useLive } from '../../state/useLive.ts';
import { useStore } from '../../state/store.ts';
import { navigate } from '../../router/index.tsx';

// Step 3. Resolution, ground, colours and logo save immediately; the preview follows.
export default function LookStep({ onClose }: { onClose: () => void }) {
  useLive();
  const global = useStore().__global__ || {};

  return (
    <WizardShell
      step={3}
      onClose={onClose}
      back={{ label: 'Zurück', onClick: () => navigate('/control/wizard/obs/') }}
      next={{ label: 'Weiter', onClick: () => navigate('/control/wizard/alerts/') }}
    >
      <div className="wiz-head1">
        <p className="sec">SCHRITT 3 VON 4</p>
        <h1>Ausgabe &amp; Look</h1>
        <p className="lead">Auflösung, deine zwei Farben und optional dein Logo. Alles lässt sich später unter Einrichtung ändern.</p>
      </div>
      <div className="look-layout">
        <LookFields global={global} />
        <ScenePreview />
      </div>
    </WizardShell>
  );
}
