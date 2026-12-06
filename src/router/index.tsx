import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';

export type ControlView = 'live' | 'alerts' | 'commands' | 'setup' | 'look' | 'stinger' | 'scene';
export type WizardStep = 'start' | 'twitch' | 'obs' | 'look' | 'alerts' | 'done';
export type Route =
  | { name: 'root' | 'controlTwitch' | 'update' | 'stinger' | 'notfound'; params: Record<string, never> }
  | { name: 'control'; params: { view: ControlView; id?: string } }
  | { name: 'wizard'; params: { step: WizardStep } }
  | { name: 'scene'; params: { id: string } };

// Match location.pathname to a route: {name, params}.
export function match(pathname: string): Route {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/') return { name: 'root', params: {} };
  if (p === '/control') return { name: 'control', params: { view: 'live' } };
  if (p === '/control/twitch') return { name: 'controlTwitch', params: {} };
  if (p === '/control/alerts') return { name: 'control', params: { view: 'alerts' } };
  if (p === '/control/commands') return { name: 'control', params: { view: 'commands' } };
  if (p === '/control/setup') return { name: 'control', params: { view: 'setup' } };
  if (p === '/control/setup/look') return { name: 'control', params: { view: 'look' } };
  if (p === '/control/setup/stinger') return { name: 'control', params: { view: 'stinger' } };
  if (p === '/control/update') return { name: 'update', params: {} };
  const wz = p.match(/^\/control\/wizard(?:\/(twitch|obs|look|alerts|done))?$/);
  if (wz) return { name: 'wizard', params: { step: (wz[1] || 'start') as WizardStep } }; // the pattern only lets those steps through
  const sc = p.match(/^\/control\/scenes\/([^/]+)$/);
  if (sc) return { name: 'control', params: { view: 'scene', id: decodeURIComponent(sc[1] as string) } }; // the pattern has one group
  if (p === '/render/stinger') return { name: 'stinger', params: {} };
  const m = p.match(/^\/scenes\/([^/]+)$/);
  if (m) return { name: 'scene', params: { id: decodeURIComponent(m[1] as string) } }; // the pattern has one group
  return { name: 'notfound', params: {} };
}

export function navigate(to: string, replace?: boolean): void {
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => match(window.location.pathname));
  useEffect(() => {
    const onPop = () => setRoute(match(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return route;
}

export function Link({ to, children, ...rest }: { to: string; children?: ReactNode } & Omit<ComponentProps<'a'>, 'href'>) {
  return (
    <a href={to} {...rest} onClick={(e) => { e.preventDefault(); navigate(to); }}>
      {children}
    </a>
  );
}
