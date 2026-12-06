import { forwardRef, useImperativeHandle, useRef, type ChangeEvent } from 'react';
import { useDraft } from '../../useDraft.ts';
import { Lbl } from '../../ui/ui.tsx';
import { insertAtCursor } from './chips.ts';

export interface DraftFieldHandle { insert(chip: string): void }

// A text field with a 400 ms autosave draft; insert(chip) puts a placeholder at the cursor.
const DraftField = forwardRef<DraftFieldHandle, { label: string; value: string; onCommit: (value: string) => void; placeholder?: string; onFocus?: () => void }>(function DraftField({ label, value, onCommit, placeholder, onFocus }, ref) {
  const [v, onChange] = useDraft(value, onCommit, { debounceMs: 400 });
  const el = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({
    insert(chip) {
      const node = el.current;
      const sel = node && node.selectionStart != null ? { start: node.selectionStart, end: node.selectionEnd as number } : null; // end is set whenever start is
      const next = insertAtCursor(v, sel, chip);
      // useDraft's onChange only reads target.value, so a bare object stands in for the event
      onChange({ target: { value: next.value } } as unknown as ChangeEvent<HTMLInputElement>);
      if (node) { node.focus(); requestAnimationFrame(() => node.setSelectionRange(next.cursor, next.cursor)); }
    }
  }), [v, onChange]);
  return (
    <Lbl label={label}>
      <input ref={el} className="in" type="text" value={v} onChange={onChange} onFocus={onFocus} placeholder={placeholder} />
    </Lbl>
  );
});

export default DraftField;
