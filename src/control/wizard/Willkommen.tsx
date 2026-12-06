import { useRef } from 'react';
import { Btn } from '../ui/ui.tsx';
import { Arrow } from './WizardShell.tsx';
import { navigate } from '../../router/index.tsx';
import type { PostSetup } from './types.ts';

const PLAN = [
  ['Twitch', 'Anmelden für Chat, Alerts und Bot-Antworten · ohne Anmeldung nur Chat, anonym gelesen'],
  ['OBS', 'WebSocket-Verbindung und Kamera-Quelle · damit die Kamera live verschoben werden kann'],
  ['Ausgabe & Look', 'Auflösung der Szenen und Akzentfarbe']
];

export default function Willkommen({ onExit, post }: { onExit: () => void; post: PostSetup }) {
  const starting = useRef(false);
  const start = () => {
    if (starting.current) return;
    starting.current = true;
    post({ started: true });
    navigate('/control/wizard/twitch/');
  };
  return (
    <>
      <div className="wiz-intro">
        <p className="sec">NOCH NICHTS EINGERICHTET</p>
        <h1>Willkommen bei Streaming Suite</h1>
        <p className="lead">Drei kurze Schritte, dann ist das Panel startklar. Die OBS-Verbindung ist Pflicht, die Twitch-Anmeldung kannst du auch später unter Einrichtung nachholen.</p>
      </div>
      <section className="card plan" aria-labelledby="h-plan">
        <h2 id="h-plan">Das richten wir ein</h2>
        <ol>
          {PLAN.map(([t, d], i) => (
            <li key={t} className="item">
              <span className="num">{i + 1}</span>
              <div><div className="t">{t}</div><div className="d">{d}</div></div>
            </li>
          ))}
        </ol>
      </section>
      <div className="wiz-actions">
        <Btn onClick={onExit}>Überspringen, ich kenne mich schon aus</Btn>
        <Btn variant="p" style={{ padding: '8px 24px' }} onClick={start}>Einrichtung starten<Arrow dir="right" /></Btn>
      </div>
    </>
  );
}
