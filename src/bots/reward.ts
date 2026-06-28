// Shared terminal-reward for the Monte-Carlo / IS-MCTS bots.
//
// Normalises a terminal (scoring) state to "higher = better for `seat`":
//   - lowScoreWins games (Hearts): invert around mctsRewardScale.
//   - games that can score negative (Wizard) or supply a signed per-side reward
//     (Bridge): shift up by negativeScoreShift so UCB1 stays non-negative.
// The raw per-seat value is `botHints.seatReward` when supplied (Bridge's
// per-side reward), else the engine's `handScores[seat]`.

import type { GameDef, HandState, SeatIndex } from '../core/types.js';

export function terminalReward(def: GameDef, terminal: HandState, seat: SeatIndex): number {
  if (terminal.phase.kind !== 'scoring') return 0;
  const raw = def.botHints.seatReward
    ? def.botHints.seatReward(terminal, seat)
    : (terminal.phase.result.handScores[seat] ?? 0);
  if (def.lowScoreWins) return def.botHints.mctsRewardScale - raw;
  if (def.botHints.negativeScoreShift > 0) return raw + def.botHints.negativeScoreShift;
  return raw;
}
