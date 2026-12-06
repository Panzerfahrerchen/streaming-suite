import { useEffect } from 'react';
import { useLive } from '../state/useLive.ts';
import Shell from './shell/Shell.tsx';
import * as Live from './screens/Live.tsx';
import * as SceneScreen from './screens/Scene.tsx';
import * as Alerts from './screens/Alerts.tsx';
import * as Commands from './screens/Commands.tsx';
import * as Setup from './screens/Setup.tsx';
import * as Look from './screens/Look.tsx';
import * as Stinger from './screens/Stinger.tsx';
import { navigate, type Route } from '../router/index.tsx';
import { useSetup } from './wizard/useSetup.ts';
import { gateTarget } from './wizard/gate.ts';
import './ui/panel.css';

// Screens arrive with their tasks; each is { title, Screen }.
const SCREENS = {
  live: { title: Live.title, Screen: Live.Screen },
  scene: { title: SceneScreen.title, Screen: SceneScreen.Screen },
  alerts: { title: Alerts.title, Screen: Alerts.Screen },
  commands: { title: Commands.title, Screen: Commands.Screen },
  setup: { title: Setup.title, Screen: Setup.Screen },
  look: { title: Look.title, Screen: Look.Screen },
  stinger: { title: Stinger.title, Screen: Stinger.Screen }
};

function useScrollToHash(route: Route) {
  useEffect(() => {
    const h = window.location.hash.slice(1);
    const el = h ? document.getElementById(h) : null;
    if (el) el.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [route]);
}

// The panel itself; ControlApp only lets it show once the first-run gate allows.
export function ControlPanel({ route }: { route: Extract<Route, { name: 'control' }> }) {
  useLive(); // no ids: the panel mirrors every scene
  useScrollToHash(route);
  const { view, id } = route.params;
  const screen = SCREENS[view]; // only the scene screen reads the id, the others get undefined
  return (
    <Shell view={view} id={id} title={screen && screen.title}>
      {screen ? <screen.Screen id={id as string} /> : null}
    </Shell>
  );
}

export default function ControlApp({ route }: { route: Extract<Route, { name: 'control' }> }) {
  const { setup, failed } = useSetup();
  const target = setup ? gateTarget(setup) : null;
  useEffect(() => { if (target) navigate(target, true); }, [target]);
  // a broken or slow /api/setup must not lock the panel: then the gate is open
  if (target || (!setup && !failed)) return null;
  return <ControlPanel route={route} />;
}
