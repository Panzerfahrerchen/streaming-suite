import { useState } from 'react';
import type { Global } from '../../../shared/types';
import { useStore } from '../../state/store.ts';
import { Eyebrow } from '../ui/ui.tsx';
import LookCard from './setup/LookCard.tsx';
import LookFields from '../look/LookFields.tsx';
import BackgroundCard from '../look/BackgroundCard.tsx';
import ScenePreview from '../look/ScenePreview.tsx';

export function LookView({ globals }: { globals: Global }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="page">
      <Eyebrow>Einrichtung</Eyebrow>
      <h1>Ausgabe &amp; Look</h1>
      <p className="crumb">Auflösung, Farben, Logo und Hintergrund gelten für alle Szenen.</p>

      <section aria-labelledby="h-look" className="stack">
        <h2 className="sec" id="h-look">FARBEN &amp; LOGO</h2>
        <LookCard global={globals} open={open} onToggle={() => setOpen((o) => !o)} />
        {open && <LookFields global={globals} />}
      </section>

      <section aria-labelledby="h-bg" className="stack">
        <h2 className="sec" id="h-bg">HINTERGRUND</h2>
        <div className="look-layout">
          <BackgroundCard global={globals} />
          <ScenePreview scene="intermission" label="VORSCHAU · INTERMISSION" />
        </div>
      </section>

      <section aria-labelledby="h-font" className="stack">
        <h2 className="sec" id="h-font">SCHRIFT</h2>
        <div className="card">
          <p style={{ margin: 0 }}>Überschriften <b>Unbounded</b>, Notizen <b>Caveat Brush</b>, alles andere <b>Instrument Sans</b>. Alle drei sind frei (SIL OFL) und liegen im Programm. Eine Auswahl gibt es nicht.</p>
        </div>
      </section>
    </div>
  );
}

export const title = 'Ausgabe & Look';

export function Screen() {
  const globals = useStore().__global__ || {};
  return <LookView globals={globals} />;
}
