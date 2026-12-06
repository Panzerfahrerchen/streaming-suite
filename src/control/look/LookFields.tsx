import { useState } from 'react';
import type { Global } from '../../../shared/types';
import { Seg } from '../ui/ui.tsx';
import { savePatch } from '../save.ts';
import { ACCENT_PRESETS, MAIN_PRESETS } from '../../theme/colors.ts';
import { resolveLook } from '../../theme/look.ts';
import { RES } from '../screens/setup/LookCard.tsx';
import ColorField from './ColorField.tsx';
import LogoField from './LogoField.tsx';
import './look.css';

const FAILED = 'Speichern fehlgeschlagen';

// Step 3 of the wizard and the "Ändern" panel of the Look screen: resolution, ground, two colours, optional logo.
// Every field saves immediately.
export default function LookFields({ global, className = '' }: { global: Global; className?: string }) {
  const look = resolveLook(global);
  const resolution = global.resolution && RES[global.resolution.label] ? global.resolution.label : '1080p';
  const [notice, setNotice] = useState('');
  const save = (key: string, value: unknown) => {
    setNotice('');
    savePatch('__global__', key, value, false).catch(() => setNotice(FAILED));
  };
  const accentAdjusted = look.theme.accentText.toLowerCase() !== look.accent.toLowerCase();

  return (
    <section className={'card look ' + className} aria-label="Ausgabe und Look">
      {notice && <p role="alert" className="hint warn">{notice}</p>}
      <div className="lbl">Auflösung der Szenen
        <Seg label="Auflösung" value={resolution} onChange={(label) => {
          const [width, height] = RES[label] as [number, number]; // the label comes from RES itself
          save('resolution', { label, width, height });
        }} options={Object.keys(RES).map((k) => ({ value: k, label: k }))} />
      </div>
      <div className="lbl ruled">Grund der Szenen
        <Seg label="Grund" value={look.ground} onChange={(g) => save('ground', g)}
             options={[{ value: 'dark', label: 'Dunkel' }, { value: 'light', label: 'Hell' }]} />
        <span className="hint">Hell oder dunkel. Schrift und Akzente passen sich an, damit alles lesbar bleibt.</span>
      </div>
      <div className="lbl ruled">Hauptfarbe
        <ColorField label="Hauptfarbe" presets={MAIN_PRESETS} value={look.main} onChange={(hex) => save('mainColor', hex)} />
        <span className="hint">Für Platten, Countdown, Ring, Alert-Rand und den Pausen-Hintergrund. Die Schrift darauf wird automatisch hell oder dunkel.</span>
      </div>
      <div className="lbl ruled">Akzentfarbe
        <ColorField label="Akzentfarbe" presets={ACCENT_PRESETS} value={look.accent} onChange={(hex) => save('accentColor', hex)} />
        <span className="hint">Für Marker-Notizen und Hervorhebungen.</span>
        {accentAdjusted && (
          <span role="status" className="hint">Für Text auf diesem Grund wird die Akzentfarbe etwas angepasst, damit sie lesbar bleibt.</span>
        )}
      </div>
      <div className="ruled"><LogoField file={look.logo} /></div>
    </section>
  );
}
