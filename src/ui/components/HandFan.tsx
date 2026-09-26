// Seat 0 (south, viewer) hand fan with legal-move gating and keyboard nav.
//
// Reads `def.legalMoves(state, viewerSeat)` for the canonical legal-move set
// and gates clicks on it, so the affordance is always consistent with what
// applyMove will accept.
//
// Keyboard: each legal card is a native focusable button, so Tab moves through
// the legal cards and Enter / Space plays the focused one. DOM focus is the
// single source of truth — the focus ring shows exactly which card will play,
// so the visual highlight can never drift out of sync with keyboard focus (the
// bug when a container-level roving highlight was tracked separately).

import { useMemo } from 'react';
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

  const hasLegal = useMemo(
    () => (legalIds === null ? false : sorted.some((c) => legalIds.has(c.id))),
    [sorted, legalIds],
  );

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

  return (
    <div
      role="group"
      aria-label={ariaLabel ?? `Your hand: ${hand.length} cards`}
      className="t-fan flex flex-wrap items-end justify-center gap-1.5 rounded-xl px-3 py-2"
      // V3 parity (artifact:7079-7086): hand bar gets a gold border + soft
      // glow when it's the user's turn to play, so the eye is drawn down
      // from the felt to the cards.
      style={{
        background: 'var(--t-hand-bar)',
        border: `1px solid ${hasLegal ? 'var(--t-gold)' : 'var(--t-border-soft)'}`,
        boxShadow: hasLegal
          ? '0 0 28px rgba(201,169,97,0.28), 0 4px 12px rgba(0,0,0,0.3)'
          : '0 4px 12px rgba(0,0,0,0.2)',
      }}
    >
      {sorted.map((card) => {
        const legal = legalIds === null ? false : legalIds.has(card.id);
        const dimmed = legalIds !== null && !legal;
        return (
          <PlayingCard
            key={card.id}
            card={card}
            size="table"
            dimmed={dimmed}
            {...(legal && onPlay ? { onClick: onPlay } : { disabled: true })}
          />
        );
      })}
    </div>
  );
}
