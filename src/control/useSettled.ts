import { useEffect, useState } from 'react';

// true once `loaded` is, or after `ms` regardless, so a server that never answers /api/twitch
// cannot leave the page empty.
export function useSettled(loaded: boolean, ms = 1500) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (loaded) return undefined; // nothing to wait for
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [loaded, ms]);
  return loaded || late;
}
