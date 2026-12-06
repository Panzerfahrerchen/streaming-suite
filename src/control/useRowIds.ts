import { useRef } from 'react';

// Stable ids for the rows of a list that has none. Rows keyed by index keep their pending
// (debounced) drafts when a row above is deleted, so an edit would land on the wrong row;
// with ids the edit finds its row again, or is dropped when the row is gone.
export function useRowIds(length: number): { ids: number[]; indexOf: (id: number) => number; removeAt: (i: number) => void; append: () => void } {
  const ids = useRef<number[]>([]);
  const next = useRef(0);
  while (ids.current.length < length) ids.current.push(next.current++);
  ids.current.length = length;
  return {
    ids: ids.current,
    indexOf: (id: number) => ids.current.indexOf(id),
    removeAt: (i: number) => { ids.current.splice(i, 1); },
    append: () => { ids.current.push(next.current++); }
  };
}
