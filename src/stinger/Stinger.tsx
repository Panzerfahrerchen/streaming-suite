import { useEffect, useState } from 'react';
import { stingerState, W, H, LEAN, LINE_WIDTH, LINE_COLOR, PANEL_COLOR } from './geometry.ts';

// One white line, leaning: its top edge sits LEAN right of its bottom edge.
const line = (x: number): string => `${x + LEAN},0 ${x + LEAN + LINE_WIDTH},0 ${x + LINE_WIDTH},${H} ${x},${H}`;

// One frame on a transparent 1920x1080 page: the dark panel between the two white lines.
export function StingerFrame({ t }: { t: number }) {
  const { line1, line2, panel } = stingerState(t);
  return (
    <div style={{ position: 'fixed', left: 0, top: 0, width: W, height: H, overflow: 'hidden', background: 'transparent' }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', left: 0, top: 0 }}>
        {panel && <polygon data-part="panel" points={`${panel[0]},0 ${panel[1]},0 ${panel[2]},${H} ${panel[3]},${H}`} fill={PANEL_COLOR} />}
        {panel && <polygon data-part="line1" points={line(line1)} fill={LINE_COLOR} />}
        {panel && <polygon data-part="line2" points={line(line2)} fill={LINE_COLOR} />}
      </svg>
    </div>
  );
}

declare global {
  interface Window { __setT?: (ms: number) => Promise<void> }
}

// /render/stinger/?t=<ms>, or drive window.__setT(ms) from a capture script.
export default function Stinger() {
  const [t, setT] = useState(() => Number(new URLSearchParams(window.location.search).get('t')) || 0);
  useEffect(() => {
    window.__setT = (ms) => new Promise((resolve) => {
      setT(ms);
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    return () => { delete window.__setT; };
  }, []);
  return <StingerFrame t={t} />;
}
