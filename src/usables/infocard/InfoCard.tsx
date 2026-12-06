import { useEffect, useRef, useState } from 'react';
import type { InfoCard as InfoCardData, InfoCardConfig } from '../../../shared/types';
import { on } from '../../state/commandBus.ts';
import { MarkerNote } from '../../theme/components.tsx';
import { createDeckScheduler, visibleCards, type DeckState } from './deck.ts';
import './InfoCard.css';

export const infocardDefaults: InfoCardConfig = {
  cards: [
    { command: '!discord', title: 'Discord', sub: 'Komm rein und sag hallo', note: '' },
    { command: '!socials', title: 'Socials', sub: 'Alle Links an einem Ort', note: '' }
  ],
  showSeconds: 12,
  gapSeconds: 90
};

// Stored global config (state.__global__.infocard) over the defaults; a malformed
// stored deck falls back to the default deck.
export function resolveInfocard(stored: unknown): InfoCardConfig {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<InfoCardConfig>; // stored config, checked field by field below
  return { ...infocardDefaults, ...s, cards: Array.isArray(s.cards) ? s.cards : infocardDefaults.cards };
}

function Card({ card, phase, onMain }: { card: InfoCardData; phase: DeckState['phase']; onMain: boolean }) {
  return (
    <div className={'infocard' + (onMain ? ' on-main' : '')} data-phase={phase}>
      <div className="m infocard-cmd">{card.command}</div>
      <div className="infocard-body">
        <div className="infocard-title">{card.title}</div>
        {card.sub && <div className="infocard-sub">{card.sub}</div>}
      </div>
      {card.note && <MarkerNote size={36} rotate={-4} options={{ startDelayMs: 300, holdMs: 1e9, periodMs: 1e9 }}>{card.note}</MarkerNote>}
    </div>
  );
}

// Global info cards: slide in, hold, slide out, one after another. `config` is a
// resolved deck (see resolveInfocard).
// `onMain`: the scene ground is the main colour (Intermission), so the card is in the ground colour and the tag in the text colour.
export function InfoCard({ config, scene, onMain = false }: { config: InfoCardConfig; scene?: string; onMain?: boolean }) {
  const [state, setState] = useState<DeckState>({ index: null, phase: 'idle' });
  const deck = visibleCards(config.cards);
  const key = JSON.stringify([deck, config.showSeconds, config.gapSeconds]);

  const deckRef = useRef<ReturnType<typeof createDeckScheduler> | null>(null);
  const cardsRef = useRef(config.cards);
  cardsRef.current = config.cards;

  // The panel's "Jetzt zeigen": payload.index is an index into the full card list.
  useEffect(() => {
    if (!scene) return undefined;
    return on(scene, 'infocard.show', (value) => {
      const payload = value as { index: number } | null | undefined; // the panel's "Jetzt zeigen" command
      const card = payload && cardsRef.current[payload.index];
      const at = card ? visibleCards(cardsRef.current).indexOf(card) : -1;
      if (deckRef.current && at >= 0) deckRef.current.showNow(at);
    });
  }, [scene]);

  useEffect(() => {
    const d = createDeckScheduler(config, setState);
    deckRef.current = d;
    d.start();
    return () => { d.stop(); deckRef.current = null; };
    // restart only when the deck or timings actually change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const card = state.index == null ? null : deck[state.index];
  return card ? <Card card={card} phase={state.phase} onMain={onMain} /> : null;
}
