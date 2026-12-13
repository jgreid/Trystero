// Shared terminal-reward for the Monte-Carlo / IS-MCTS bots.
//
// Normalises a terminal (scoring) state to "higher = better for `seat`":
//   - lowScoreWins games (Hearts): invert around mctsRewardScale.
//   - games that can score negative (Wizard) or supply a signed per-side reward
//     (Bridge): shift up by negativeScoreShift so UCB1 stays non-negative.
// The raw per-seat value is `botHints.seatReward` when supplied (Bridge's
// per-side reward, Spades' bag-charged team payoff), else the engine's
// `handScores[seat]`.

import type { GameDef, HandState, RewardStyle, SeatIndex } from '../core/types.js';

export function terminalReward(def: GameDef, terminal: HandState, seat: SeatIndex, style?: RewardStyle): number {
  if (terminal.phase.kind !== 'scoring') return 0;
  // Per-HAND reward only: this reads the just-scored hand, never the match, so
  // it cannot see Spades' running sandbag count (the −100 per 10 accumulated
  // bags applied by finalizeMatch). Spades' `seatReward` (spadesSeatReward)
  // instead charges every bag this hand its expected cost of 10, so an
  // overtrick is worth −9 net rather than +1 and Forecaster / Strategist stop
  // hunting bags (ROADMAP 5); the reward signal stays deliberately hand-local.
  const raw = def.botHints.seatReward
    ? def.botHints.seatReward(terminal, seat, style)
    : (terminal.phase.result.handScores[seat] ?? 0);
  if (def.lowScoreWins) return def.botHints.mctsRewardScale - raw;
  if (def.botHints.negativeScoreShift > 0) {
    // Clamp into [0, scale] so UCB1's exploit term (valueSum/visits)/scale stays
    // in [0, 1] and never goes negative. For games whose (scale, shift) already
    // bound the raw range (e.g. Wizard's scale=max−min, shift=−min) this is a
    // no-op. It matters for Bridge: the signed per-side swing reaches ±7600 for a
    // redoubled vulnerable contract set many tricks — beyond the ±3000 the
    // constants assume — and only the rare doubled-catastrophe tail saturates,
    // leaving the common-case calibration intact.
    const shifted = raw + def.botHints.negativeScoreShift;
    return Math.max(0, Math.min(def.botHints.mctsRewardScale, shifted));
  }
  return raw;
}
