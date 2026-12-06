import type { InfoCard, InfoCardConfig } from '../../../shared/types';

export interface DeckState { index: number | null; phase: 'idle' | 'entering' | 'shown' | 'exiting' }

const ENTER_MS = 600;
const EXIT_MS = 450;

// Cards the scheduler and the renderer both use: unfilled cards (no title) are skipped.
export function visibleCards(cards: unknown): InfoCard[] {
  // stored data: a malformed deck is tolerated, its entries are only trusted as far as the filter checks
  return (Array.isArray(cards) ? (cards as (InfoCard | null | undefined)[]) : []).filter((c): c is InfoCard => !!c && !!c.title);
}

const seconds = (v: unknown, fallback: number): number => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);

// idle (gapSeconds) -> entering (600ms) -> shown (showSeconds) -> exiting (450ms)
// -> idle ... cycling through the deck. Empty deck: nothing is ever scheduled.
export function createDeckScheduler({ cards, showSeconds, gapSeconds }: Pick<InfoCardConfig, 'cards' | 'showSeconds' | 'gapSeconds'>, onChange: (state: DeckState) => void): { start(): void; showNow(index: number): void; stop(): void } {
  const deck = visibleCards(cards);
  const showMs = seconds(showSeconds, 12) * 1000;
  const gapMs = seconds(gapSeconds, 90) * 1000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let next = 0;

  const at = (ms: number, fn: () => void): void => { if (!stopped) timer = setTimeout(fn, ms); };

  function idle() {
    onChange({ index: null, phase: 'idle' });
    at(gapMs, enter);
  }
  function enter(forced?: number) {
    const index = typeof forced === 'number' ? forced : next;
    next = (index + 1) % deck.length;
    onChange({ index, phase: 'entering' });
    at(ENTER_MS, () => {
      onChange({ index, phase: 'shown' });
      at(showMs, () => {
        onChange({ index, phase: 'exiting' });
        at(EXIT_MS, idle);
      });
    });
  }

  return {
    start() {
      if (deck.length === 0) return;
      stopped = false;
      idle();
    },
    // Show deck[index] now (index into the visible deck), then carry on with the cycle.
    showNow(index: number) {
      if (stopped || !deck[index]) return;
      clearTimeout(timer);
      enter(index);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    }
  };
}
