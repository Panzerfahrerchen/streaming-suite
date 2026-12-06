import { useEffect, useRef, useState } from 'react';
import type { FormField } from './sceneForms.ts';
import { createDebouncer, useDraft, type Debouncer } from '../../useDraft.ts';
import { Lbl } from '../../ui/ui.tsx';
import { durationFields, fieldsToSeconds } from '../../duration.ts';
import { Tile } from '../../ui/ui.tsx';
import { POSITIONS } from '../live/helpers.ts';
import CategoryPicker from '../../twitch/CategoryPicker.tsx';
import TimeFields, { type TimeValue } from '../live/TimeFields.tsx';

const DEBOUNCE = 400;

interface FieldProps { field: FormField; value: string | number | undefined; onCommit: (value: string | number | null) => void }

function TextField({ field, value, onCommit }: FieldProps) {
  const [v, onChange] = useDraft(value || '', onCommit, { debounceMs: DEBOUNCE });
  const props = { className: 'in', value: v, onChange, placeholder: field.placeholder };
  return (
    <Lbl label={field.label} hint={field.hint}>
      {field.kind === 'textarea' ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}
    </Lbl>
  );
}

function DurationField({ field, value, onCommit }: FieldProps) {
  const seconds = Number(value) || 0; // the duration field holds seconds (a hand-edited string still reads)
  // The fields as typed while they have the focus; null = follow the stored duration.
  const [custom, setCustom] = useState<TimeValue | null>(null);
  const typing = useRef(false);
  const fields = custom ?? durationFields(seconds);
  const parsed = custom ? fieldsToSeconds(custom) : null;
  const invalid = custom !== null && parsed === null;

  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const deb = useRef<Debouncer<number> | null>(null);
  if (!deb.current) deb.current = createDebouncer((s: number) => commitRef.current(s), DEBOUNCE);
  const debouncer = deb.current; // the same instance for the whole life of the component
  useEffect(() => () => debouncer.flush(), [debouncer]);

  // the stored duration changed (our own save coming back, or a change from outside) while the fields are not being
  // typed in: show the stored one
  useEffect(() => {
    if (!typing.current) setCustom(null);
  }, [seconds]);

  const change = (next: TimeValue) => {
    typing.current = true;
    setCustom(next);
    const p = fieldsToSeconds(next);
    // a valid, new time is saved after a pause; an invalid one is only flagged and drops any earlier pending save
    if (p === null || p === seconds) debouncer.cancel(); else debouncer.call(p);
  };
  // leaving the fields: save what is pending; an invalid time is dropped (back to the stored one), a valid one stays
  // until the save has come back
  const done = () => {
    typing.current = false;
    debouncer.flush();
    if (custom !== null && (parsed === null || parsed === seconds)) setCustom(null);
  };

  const hint = invalid ? 'Zeit zwischen 1 Sekunde und 24 Stunden' : field.hint;
  return (
    <div className="lbl">
      <span>{field.label}</span>
      <TimeFields label={field.label} value={fields} invalid={invalid} onChange={change} onCommit={done} />
      {hint && <span className={'hint' + (invalid ? ' warn' : '')}>{hint}</span>}
    </div>
  );
}

function PositionField({ field, value, onCommit }: FieldProps) {
  return (
    <div role="group" aria-label={field.label} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="lbl">{field.label}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
        {POSITIONS.map((p) => <Tile key={p.value} pressed={value === p.value} onClick={() => onCommit(p.value)}>{p.label}</Tile>)}
      </div>
      <Tile pressed={value === 'fullscreen'} onClick={() => onCommit('fullscreen')}>Vollbild</Tile>
    </div>
  );
}

export default function FieldInput({ field, value, onCommit }: FieldProps) {
  if (field.kind === 'duration') return <DurationField field={field} value={value} onCommit={onCommit} />;
  if (field.kind === 'category') return <CategoryPicker label={field.label} hint={field.hint} value={value === undefined ? undefined : String(value)} onCommit={onCommit} />;
  if (field.kind === 'position') return <PositionField field={field} value={value} onCommit={onCommit} />;
  return <TextField field={field} value={value} onCommit={onCommit} />;
}
