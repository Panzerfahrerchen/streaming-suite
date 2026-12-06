import { useRef } from 'react';

export interface TimeValue { h: string; m: string; s: string }

const FIELDS: { key: keyof TimeValue; unit: string; label: string; placeholder: string }[] = [
  { key: 'h', unit: 'h', label: 'Stunden', placeholder: '0' },
  { key: 'm', unit: 'min', label: 'Minuten', placeholder: '00' },
  { key: 's', unit: 's', label: 'Sekunden', placeholder: '00' }
];

// A time as three small fields (hours, minutes, seconds): quicker to type than one text with a colon. Two digits
// in a field jump on to the next one, a field selects its content when it gets the focus, and `onCommit` runs on
// Enter and when the focus leaves the whole group. `value` is { h, m, s } as strings; empty counts as 0.
export default function TimeFields({ value, onChange, onCommit, invalid, label = 'Eigene Zeit' }: { value: TimeValue; onChange: (next: TimeValue) => void; onCommit: () => void; invalid?: boolean; label?: string }) {
  const refs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const set = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    onChange({ ...value, [(FIELDS[i] as (typeof FIELDS)[number]).key]: digits }); // i indexes FIELDS
    const next = refs[i + 1];
    if (digits.length === 2 && next) next.current?.focus();
  };
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 auto', minWidth: 0 }}
         // relatedTarget is the element receiving the focus, which is a Node when there is one
         onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onCommit(); }}>
      {FIELDS.map((f, i) => (
        <span key={f.key} style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4 }}>
          <input ref={refs[i]} className="in" inputMode="numeric" autoComplete="off" aria-label={f.label} placeholder={f.placeholder}
                 value={value[f.key]} aria-invalid={invalid ? 'true' : undefined}
                 onChange={(e) => set(i, e.target.value)} onFocus={(e) => e.target.select()}
                 onMouseUp={(e) => e.preventDefault()} // a click would otherwise put the caret back and undo the selection
                 onKeyDown={(e) => { if (e.key === 'Enter') onCommit(); }}
                 style={{ width: 46, padding: '0 6px', textAlign: 'center', fontVariantNumeric: 'tabular-nums' }} />
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>{f.unit}</span>
        </span>
      ))}
    </div>
  );
}
