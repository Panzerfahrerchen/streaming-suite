import { lazy, Suspense, useEffect } from 'react';
import { useRoute, navigate } from './router/index.tsx';
import { useThemeVars } from './theme/useThemeVars.ts';
import './theme/theme.css';

// Lazy so each route only loads its own CSS (the panel's body styles must not
// leak into transparent OBS scenes).
const ControlApp = lazy(() => import('./control/ControlApp.tsx'));
const TwitchRedirect = lazy(() => import('./control/TwitchRedirect.tsx'));
const WizardApp = lazy(() => import('./control/wizard/WizardApp.tsx'));
const UpdateApp = lazy(() => import('./control/update/UpdateApp.tsx'));
const Stinger = lazy(() => import('./stinger/Stinger.tsx'));
const Scene = lazy(() => import('./scenes/Scene.tsx'));

// The look (colours, ground) goes onto :root for every route; renders nothing.
function ThemeSync() {
  useThemeVars();
  return null;
}

export default function App() {
  const route = useRoute();

  useEffect(() => {
    if (route.name === 'root') navigate('/control/', true);
  }, [route.name]);

  return (
    <Suspense fallback={null}>
      <ThemeSync />
      {route.name === 'control' && <ControlApp route={route} />}
      {route.name === 'wizard' && <WizardApp route={route} />}
      {route.name === 'update' && <UpdateApp />}
      {route.name === 'controlTwitch' && <TwitchRedirect />}
      {route.name === 'stinger' && <Stinger />}
      {route.name === 'scene' && <Scene id={route.params.id} />}
    </Suspense>
  );
}
