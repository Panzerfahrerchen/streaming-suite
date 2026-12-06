// The server's clock, as seen from this browser. A countdown is an absolute end time written by the
// server, so every view has to count against the server's clock, not its own: OBS and the panel may
// run on different machines. The offset is measured once per page load (and again whenever asked).
let offset = 0;
let version = 0; // bumped whenever the offset changes, so views counting against it can recompute
const listeners = new Set<() => void>();

function setOffset(next: number): void {
  offset = next;
  version += 1;
  for (const l of listeners) l();
}

// For useSyncExternalStore: a view re-renders when the clock offset has been measured or changed.
export function subscribeClock(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function clockVersion(): number {
  return version;
}

// Server time in epoch ms, as far as we know it (this device's clock until the first sync).
export function serverNow(): number {
  return Date.now() + offset;
}

// Ask the server for its clock and keep the difference, corrected for half the round trip.
// Any failure keeps the previous offset: the countdown then runs on this device's clock.
export async function syncClock(fetchFn: typeof fetch = fetch): Promise<void> {
  try {
    const t0 = Date.now();
    const r = await fetchFn('/api/time');
    if (!r || !r.ok) return;
    const { now } = await r.json();
    const t1 = Date.now();
    if (typeof now === 'number' && Number.isFinite(now)) setOffset(now - (t0 + t1) / 2);
  } catch (_) { /* keep the old offset */ }
}

// For tests.
export function setClockOffset(ms: number): void {
  setOffset(ms);
}
