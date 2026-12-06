import type { ComponentProps, ReactNode } from 'react';
import type { ScenesConfig } from '../../../shared/types';
import { Link, type ControlView } from '../../router/index.tsx';
import { hrefFor, viewLabel, orderedSceneIds } from '../routes.ts';

function Item({ to, on, children, ...rest }: { to: string; on: boolean; children?: ReactNode } & Omit<ComponentProps<'a'>, 'href'>) {
  return <Link to={to} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined} {...rest}>{children}</Link>;
}

export default function Sidebar({ view, id, scenes, alertCount, twitchOk }: { view: ControlView; id?: string; scenes: ScenesConfig; alertCount: number; twitchOk: boolean }) {
  return (
    <nav className="nav" aria-label="Bereiche">
      <p className="navh">WÄHREND DES STREAMS</p>
      <Item to={hrefFor('live')} on={view === 'live'}>{viewLabel('live', id, scenes)}</Item>

      <p className="navh">SZENEN</p>
      {orderedSceneIds(scenes).map((sid) => (
        <Item key={sid} to={hrefFor('scene', sid)} on={view === 'scene' && id === sid}>{viewLabel('scene', sid, scenes)}</Item>
      ))}

      <p className="navh">CHAT &amp; TWITCH</p>
      <Item to={hrefFor('alerts')} on={view === 'alerts'}>{viewLabel('alerts', id, scenes)} <span className="count">{alertCount}</span></Item>
      <Item to={hrefFor('commands')} on={view === 'commands'}>{viewLabel('commands', id, scenes)}</Item>

      <p className="navh">EINRICHTUNG</p>
      <Item to={hrefFor('setup')} on={view === 'setup'}>
        {viewLabel('setup', id, scenes)}
        {!twitchOk && <span className="dot" data-warn="true" role="img" aria-label="Twitch fehlt" style={{ background: 'var(--warn)' }} />}
      </Item>
      <Item to={hrefFor('look')} on={view === 'look'}>{viewLabel('look', id, scenes)}</Item>
      <Item to={hrefFor('stinger')} on={view === 'stinger'}>{viewLabel('stinger', id, scenes)}</Item>
    </nav>
  );
}
