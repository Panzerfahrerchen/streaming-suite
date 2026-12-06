import { useEffect, useRef } from 'react';
import { Link } from '../router/index.tsx';
import type { TwitchProblem } from './useTwitchProblem.ts';

// Not dismissible. role="alert" only on first appearance; "status" while it persists.
export default function TwitchBanner({ problem }: { problem: TwitchProblem }) {
  const announced = useRef(false);
  const role = announced.current ? 'status' : 'alert';
  useEffect(() => { announced.current = true; }, []);
  return (
    <div className={`twitch-banner twitch-banner-${problem.level}`} role={role}>
      <span className="twitch-banner-text">{problem.text}</span>
      {problem.action.href.startsWith('/control/')
        ? <Link className="twitch-banner-action" to={problem.action.href}>{problem.action.label}</Link>
        : <a className="twitch-banner-action" href={problem.action.href}>{problem.action.label}</a>}
    </div>
  );
}
