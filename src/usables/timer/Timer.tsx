import type { TimerConfig } from '../../../shared/types';
import { MarkerNote } from '../../theme/components.tsx';
import { useMarkerPhase, type MarkerPhase } from '../../theme/motion.ts';
import type { Usable } from '../types.ts';
import { useCountdown } from './useCountdown.ts';
import { formatDuration as fmt } from './countdown.ts';
import './Timer.css';

export const defaults: TimerConfig = { mode: 'countdown', seconds: 300, note: 'Snacks holen!', doneText: 'LIVE', doneNote: 'jeden Moment!' };

// Always a countdown (a stored `mode: 'countup'` from old state is ignored). It shows the stored run, which the
// server writes when the countdown is started (the panel's Starten / Neu starten, a preset, a custom time);
// until then it shows the default duration, standing still. Loading or reloading this scene never starts it.
function useTimer(scene: string, slice: TimerConfig) {
  const { total, done } = useCountdown(scene, slice.seconds || 0);
  return { total, done };
}

export function Scene({ scene, slice }: { scene: string; slice: TimerConfig }) {
  const { total, done } = useTimer(scene, slice);
  return (
    <div className="usable timer" data-done={done ? '1' : '0'}>
      <div className="timer-value">{fmt(Math.abs(total))}</div>
    </div>
  );
}

function Arrow({ phase }: { phase: MarkerPhase }) {
  return (
    <svg className="marker-arrow write-on rtl" data-phase={phase} viewBox="0 0 80 40" width="128" height="64" aria-hidden="true">
      <path d="M76 30 C 55 6, 30 4, 8 18" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M4 10 L4 26 L18 20 Z" fill="currentColor" />
    </svg>
  );
}

// Countdown chip + marker arrow + marker note. The arrow and the note write on and
// fade out together (one shared phase); the note swaps when the timer is done.
function TimerRow({ scene, slice }: { scene: string; slice: TimerConfig }) {
  const { total, done } = useTimer(scene, slice);
  const phase = useMarkerPhase();
  const note = done ? slice.doneNote || defaults.doneNote : slice.note;
  return (
    <div className="timer-row">
      <span className="chip h">{done ? slice.doneText || defaults.doneText : fmt(Math.abs(total))}</span>
      {note ? <Arrow phase={phase} /> : null}
      <MarkerNote size={36} rotate={-3} phase={phase}>{note}</MarkerNote>
    </div>
  );
}

export function Slots({ scene, slice }: { scene: string; slice: TimerConfig }) {
  return { timer: <TimerRow scene={scene} slice={slice} /> };
}

export default { name: 'timer', events: ['timer.config', 'timer.run'], stateEvent: 'timer.config', defaults, Scene, Slots } satisfies Usable<TimerConfig>;
