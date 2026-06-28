// Seat 0 (south, viewer) hand fan with legal-move gating and keyboard nav.
//
// Reads `def.legalMoves(state, viewerSeat)` for the canonical legal-move set
// and gates clicks on it, so the affordance is always consistent with what
// applyMove will accept.
//
// Keyboard: left/right arrows move the focus across legal cards; Enter / Space
// plays the focused card. Tab moves into the fan and onto the first legal card.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { sortHandForDisplay } from '../data/cardLabels.js';
import { PlayingCard } from './PlayingCard.js';

interface HandFanProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly onPlay?: (card: Card) => void;
  readonly enabled: boolean;
  readonly viewerSeat?: SeatIndex;
  /** Accessible label for the fan; defaults to "Your hand". Used to label the dummy. */
  readonly ariaLabel?: string;
}

export function HandFan({ def, state, onPlay, enabled, viewerSeat = 0, ariaLabel }: HandFanProps) {
  const hand = state.hands[viewerSeat];
  const sorted = useMemo(() => sortHandForDisplay(hand), [hand]);

  const legalIds = useMemo(() => {
    if (!enabled) return null;
    if (state.phase.kind !== 'playing') return null;
    if (state.phase.currentPlayer !== viewerSeat) return null;
    return new Set(def.legalMoves(state, viewerSeat).map((c) => c.id));
  }, [def, state, enabled, viewerSeat]);

  const legalSorted = useMemo(() => {
    if (legalIds === null) return [];
    return sorted.filter((c) => legalIds.has(c.id));
  }, [sorted, legalIds]);

  const [focusIdx, setFocusIdx] = useState(0);
  useEffect(() => {
    setFocusIdx(0);
  }, [hand]);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (legalSorted.length === 0) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setFocusIdx((i) => (i - 1 + legalSorted.length) % legalSorted.length);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setFocusIdx((i) => (i + 1) % legalSorted.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const card = legalSorted[focusIdx];
      if (card && onPlay) onPlay(card);
    }
  };

  if (hand.length === 0) {
    return (
      <div
        className="text-center text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
      >
        hand played out
      </div>
    );
  }

  const focusedCardId = legalSorted[focusIdx]?.id;

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel ?? `Your hand: ${hand.length} cards`}
      tabIndex={legalSorted.length > 0 ? 0 : -1}
      onKeyDown={handleKeyDown}
      className="flex flex-wrap items-end justify-center gap-1.5 rounded-xl px-3 py-2 outline-none transition-all focus:ring-2 focus:ring-[var(--t-gold)] focus:ring-offset-2 focus:ring-offset-[var(--t-bg)]"
      // V3 parity (artifact:7079-7086): hand bar gets a gold border + soft
      // glow when it's the user's turn to play, so the eye is drawn down
      // from the felt to the cards.
      style={{
        background: 'var(--t-hand-bar)',
        border: `1px solid ${legalSorted.length > 0 ? 'var(--t-gold)' : 'var(--t-border-soft)'}`,
        boxShadow:
          legalSorted.length > 0
            ? '0 0 28px rgba(201,169,97,0.28), 0 4px 12px rgba(0,0,0,0.3)'
            : '0 4px 12px rgba(0,0,0,0.2)',
      }}
    >
      {sorted.map((card) => {
        const legal = legalIds === null ? false : legalIds.has(card.id);
        const dimmed = legalIds !== null && !legal;
        const isFocused = legal && card.id === focusedCardId;
        return (
          <PlayingCard
            key={card.id}
            card={card}
            size="lg"
            dimmed={dimmed}
            highlighted={isFocused}
            {...(legal && onPlay ? { onClick: onPlay } : { disabled: true })}
          />
        );
      })}
    </div>
  );
}
