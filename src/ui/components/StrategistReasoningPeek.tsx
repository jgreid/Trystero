// Lightweight wrapper that renders the StrategistReasoningPanel only when
// the currently-active seat is a Strategist. Pulls the most recent
// reasoning for the seat from botRunner's store, which the bot's replies
// fill whether it thought in-thread or in the worker.

import { botReasoning } from '../data/botRunner.js';
import type { HandState, SeatIndex } from '../../core/types.js';
import type { SeatStrategyId } from '../data/persistence.js';
import { StrategistReasoningPanel } from './StrategistReasoningPanel.js';

interface StrategistReasoningPeekProps {
  readonly hand: HandState;
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly playerNames: readonly [string, string, string, string];
}

export function StrategistReasoningPeek({
  hand,
  seats,
  playerNames,
}: StrategistReasoningPeekProps) {
  if (hand.phase.kind !== 'playing') return null;
  const seat: SeatIndex = hand.phase.currentPlayer;
  if (seats[seat] !== 'strategist') return null;
  // Computed wherever the bot thought (in-thread or the worker, E9).
  const reasoning = botReasoning(seat);
  return (
    <StrategistReasoningPanel
      reasoning={reasoning}
      playerName={playerNames[seat]}
      seat={seat}
    />
  );
}
