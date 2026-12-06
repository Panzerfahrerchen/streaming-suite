import { useState } from 'react';
import type { TimerConfig } from '../../../../shared/types';
import { Link } from '../../../router/index.tsx';
import { startTimer } from '../../../state/useLive.ts';
import { useCountdown } from '../../../usables/timer/useCountdown.ts';
import { savePatch } from '../../save.ts';
import { showToast } from '../../shell/toast.ts';
import { durationFields, fieldsToSeconds, formatDuration } from '../../duration.ts';
import { hrefFor } from '../../routes.ts';
import { Card, Btn, Tile } from '../../ui/ui.tsx';
import { PRESET_MINUTES, pickAction } from './helpers.ts';
import TimeFields, { type TimeValue } from './TimeFields.tsx';

const SCENE = 'starting';

// The scene's countdown, shown from the same server-side run the scene uses, so the two always agree. Leaving
// and coming back to this screen changes nothing. One button starts it (Starten, Neu starten while it runs); the
// presets and the custom time only choose the duration of the next start, and a typed custom time counts: it
// replaces the preset and is what the button starts with.
const EMPTY: TimeValue = { h: '', m: '', s: '' };
// The big number gets smaller as it gets longer (05:00, 1:05:00, 10:05:00), so the row with the start button keeps
// its shape: it must not jump or wrap when someone types an hour.
export const sizeFor = (text: string): number => (text.length <= 5 ? 64 : text.length <= 7 ? 48 : 42);

export default function CountdownCard({ slice, initialCustom = null }: { slice: TimerConfig; initialCustom?: TimeValue | null }) {
  const seconds = slice.seconds || 0;
  const { total: left, running, run } = useCountdown(SCENE, seconds);
  const isPreset = PRESET_MINUTES.some((m) => m * 60 === seconds);
  const [custom, setCustom] = useState<TimeValue | null>(initialCustom); // { h, m, s } as typed, or null: follow the stored duration
  // a stored duration that is not a preset stays visible in the fields, so a custom time keeps counting
  const fields = custom !== null ? custom : (!isPreset && seconds >= 1 ? durationFields(seconds) : EMPTY);
  const typed = custom !== null && [custom.h, custom.m, custom.s].some((x) => x.trim() !== '');
  const parsed = typed ? fieldsToSeconds(custom) : null;
  const want = parsed ?? seconds; // the duration the next start uses
  const [tried, setTried] = useState(false);
  const invalid = typed && parsed == null;
  // Nothing running (not started yet, or run out): show the duration of the next start as a preview.
  const shown = running ? left : want;
  // A running countdown keeps its own duration; a newly chosen one only applies from the next start.
  const pending = running && !!run && run.seconds !== want;
  const caption = !running ? 'Vorschau: nächster Start'
    : pending ? 'Ab dem nächsten Start: ' + formatDuration(want)
      : 'Nächster Start: ' + formatDuration(want);

  const saveDuration = (secs: number) => savePatch(SCENE, 'timer.config', { ...slice, seconds: secs }, true);
  const start = (secs: number, message: string) => startTimer(SCENE, secs).then(() => showToast(message)).catch(() => showToast('Countdown konnte nicht gestartet werden'));
  const savedMessage = (secs: number): string => formatDuration(secs) + ' gespeichert' + (running ? ', gilt ab dem nächsten Start' : '');

  const restart = () => {
    if (invalid) { setTried(true); return; }
    if (!(want >= 1)) { showToast('Erst eine Dauer wählen: 3, 5 oder 10 min, oder eine eigene Zeit'); return; }
    // a typed custom time becomes the stored duration first, then the countdown starts with it
    const saved = typed && parsed !== seconds ? saveDuration(want) : Promise.resolve();
    saved.then(() => { if (typed) setCustom(null); return start(want, running ? 'Countdown neu gestartet' : 'Countdown gestartet'); })
      .catch(() => showToast('Dauer konnte nicht gespeichert werden'));
  };
  const pick = (m: number) => {
    const a = pickAction(m);
    setCustom(null);
    // Only the duration for the next start: a running countdown is never touched by picking one.
    saveDuration(a.seconds)
      .then(() => showToast(m + ' Minuten gespeichert' + (running ? ', gilt ab dem nächsten Start' : '')))
      .catch(() => showToast('Dauer konnte nicht gespeichert werden'));
  };
  // Enter or leaving the field keeps the typed time as the duration of the next start. The text stays until the
  // save went through, so pressing the start button right after still starts with it.
  const commit = () => {
    if (!typed) { if (custom !== null) setCustom(null); return; }
    if (invalid) { setTried(true); return; }
    if (parsed === seconds) { setCustom(null); return; }
    const secs = parsed as number; // typed and not invalid: the fields parsed
    saveDuration(secs)
      .then(() => { setCustom(null); showToast(savedMessage(secs)); })
      .catch(() => showToast('Dauer konnte nicht gespeichert werden'));
  };

  return (
    <Card title="Countdown" sub="Szene Starting">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {/* the number and the button share one fixed-height line, so the button sits exactly on the number's
            line and nothing moves or wraps when the number changes; the caption goes below, full width */}
        <div style={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: sizeFor(formatDuration(shown)), fontWeight: 800, fontStretch: '90%', lineHeight: 1, color: running ? undefined : 'var(--muted)', fontVariantNumeric: 'tabular-nums', minWidth: 0 }}>{formatDuration(shown)}</span>
          <Btn variant="p" onClick={restart} style={{ minHeight: 48, padding: '8px 20px', flex: '0 0 auto' }}>{running ? 'Neu starten' : 'Starten'}</Btn>
        </div>
        <span aria-live="polite" style={{ fontSize: 13, color: pending ? 'var(--p-accent)' : 'var(--muted)' }}>{caption}</span>
      </div>
      <div role="group" aria-label="Dauer" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {PRESET_MINUTES.map((m) => (
          <Tile key={m} pressed={!typed && seconds === m * 60} onClick={() => pick(m)}>{m} min</Tile>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="lbl" style={{ flex: '0 0 auto' }}>Eigene Zeit</span>
        <TimeFields value={fields} invalid={invalid} onChange={(next) => { setCustom(next); setTried(false); }}
                    onCommit={commit} />
      </div>
      {invalid && <span role={tried ? 'alert' : undefined} className="hint warn" style={{ marginTop: -8 }}>Zeit zwischen 1 Sekunde und 24 Stunden</span>}
      <Link to={hrefFor('scene', 'starting')} className="pushdown" style={{ fontSize: 13, textDecoration: 'none', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        Texte und Standarddauer in der Szene bearbeiten →
      </Link>
    </Card>
  );
}
