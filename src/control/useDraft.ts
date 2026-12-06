import { useEffect, useRef, useState, type ChangeEvent } from 'react';

const RECENT = 20;
const remember = (list: string[], x: string): void => { list.push(x); if (list.length > RECENT) list.shift(); };

// Calls fn(value) `ms` after the last call(); flush() fires a pending call now. ms 0 = straight through.
export interface Debouncer<T> { call(v: T): void; flush(): void; cancel(): void }

export function createDebouncer<T>(fn: (v: T) => void, ms: number): Debouncer<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let last: T;
  const fire = () => { timer = undefined; if (pending) { pending = false; fn(last); } };
  return {
    call(v: T) {
      last = v; pending = true;
      if (!ms) { fire(); return; }
      clearTimeout(timer);
      timer = setTimeout(fire, ms);
    },
    flush() { clearTimeout(timer); fire(); },
    cancel() { clearTimeout(timer); pending = false; }
  };
}

// Local text draft for a saved value. patch() reaches the store after a round trip and the
// server then echoes it again over SSE, so props can lag behind typing, twice. The last values
// this component sent are remembered; a prop equal to one of them is an echo and never resets
// the draft. Only a value we did not send (an outside change) replaces the draft.
// accept(text): false = keep the draft but do not save. toProp(text): how the saved prop will look.
export function useDraft(
  value: string | number,
  commit: (text: string) => void,
  { accept = () => true, toProp = (x) => x, debounceMs = 0 }: { accept?: (text: string) => boolean; toProp?: (text: string) => string | number; debounceMs?: number } = {}
): [string, (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void] {
  const [v, setV] = useState(String(value));
  const recent = useRef<string[]>([]);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const deb = useRef<Debouncer<string> | null>(null);
  if (!deb.current) deb.current = createDebouncer((x) => commitRef.current(x), debounceMs);
  const debouncer = deb.current; // the same instance for the whole life of the component
  useEffect(() => () => debouncer.flush(), [debouncer]);
  useEffect(() => {
    const s = String(value);
    if (recent.current.includes(s)) return;
    recent.current = [];
    debouncer.cancel(); // an outside change wins over a not-yet-sent edit of the old text
    setV(s);
  }, [value, debouncer]);
  const onChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const x = e.target.value;
    setV(x);
    if (accept(x)) { remember(recent.current, String(toProp(x))); debouncer.call(x); }
  };
  return [v, onChange];
}

// Latest whole object for whole-object patches: updated synchronously on every edit so two
// edits inside one round trip both survive; late echoes of our own values never reset it.
// fail(next): the patch was rejected, so forget it and fall back to what the props say.
export function useLatest<T>(current: T): { get: () => T; set: (next: T) => void; fail: (next: T) => void } {
  const ref = useRef(current);
  const cur = useRef(current);
  cur.current = current;
  const recent = useRef<string[]>([]);
  const key = JSON.stringify(current);
  useEffect(() => {
    if (recent.current.includes(key)) return;
    recent.current = [];
    ref.current = cur.current;
  }, [key]);
  return {
    get: () => ref.current,
    set: (next: T) => { ref.current = next; remember(recent.current, JSON.stringify(next)); },
    fail: (next: T) => {
      const k = JSON.stringify(next);
      recent.current = recent.current.filter((x) => x !== k);
      ref.current = cur.current;
    }
  };
}
