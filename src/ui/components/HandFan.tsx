// Seat 0 (south) hand fan with legal-move gating.
//
// Receives the current HandState + the active GameDef and asks
// `def.legalMoves(state, 0)` for the canonical legal-move set, so the click
// affordance is always consistent with what the engine will accept. Illegal
// cards are dimmed and not clickable; legal cards lift on hover.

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
}

export function HandFan({ def, state, onPlay, enabled, viewerSeat = 0 }: HandFanProps) {
  const hand = state.hands[viewerSeat];
  const sorted = useMemo(() => sortHandForDisplay(hand), [hand]);

  const legalIds = useMemo(() => {
    if (!enabled) return null;
    if (state.phase.kind !== 'playing') return null;
    if (state.phase.currentPlayer !== viewerSeat) return null;
    return new Set(def.legalMoves(state, viewerSeat).map((c) => c.id));
  }, [def, state, enabled, viewerSeat]);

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
      className="flex flex-wrap items-end justify-center gap-1.5 px-3 py-2"
      style={{ background: 'var(--t-hand-bar)', borderTop: '1px solid var(--t-border-soft)' }}
    >
      {sorted.map((card) => {
        const legal = legalIds === null ? false : legalIds.has(card.id);
        const dimmed = legalIds !== null && !legal;
        return (
          <PlayingCard
            key={card.id}
            card={card}
            size="lg"
            dimmed={dimmed}
            {...(legal && onPlay ? { onClick: onPlay } : { disabled: true })}
          />
        );
      })}
    </div>
  );
}
