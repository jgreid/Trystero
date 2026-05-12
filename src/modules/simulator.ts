// Hand simulator for Monte-Carlo bots.
//
// `simulateToScoring` drives `applyMove` with a policy function until the
// hand reaches the `scoring` phase. No trick-resolution logic — that's all
// in the engine. (Compare v3.0's `simulateHandWithPolicy` which duplicated
// ~80 lines of applyMove internals.)
//
// Policies for non-playing phases (bidding, passing) are optional. If a bot
// hasn't supplied them, we default to:
//   - bid: 0
//   - pass: first N cards of the seat's hand

import type {
  Card,
  GameDef,
  HandState,
  SeatIndex,
} from '../core/types.js';
import { applyMove } from '../core/engine.js';

export type PlayPolicy = (state: HandState, seat: SeatIndex) => Card;
export type BidPolicy = (state: HandState, seat: SeatIndex) => number;
export type PassPolicy = (state: HandState, seat: SeatIndex) => readonly Card[];

export interface Policies {
  readonly play: PlayPolicy;
  readonly bid?: BidPolicy;
  readonly pass?: PassPolicy;
}

// Upper bound on iterations of the phase-walk loop. A complete hand needs:
//   - up to 4 bids (Oh Hell, Wizard)
//   - up to 4 pass selections (Hearts)
//   - up to 4 × handSize plays (52 for Hearts/SS/Whist, 28 for Wizard/Oh Hell)
// Total max ≈ 60 steps. 250 leaves comfortable headroom for any new phase
// kinds without being so loose that a real infinite loop runs forever.
const SAFETY_CAP = 250;

export function simulateToScoring(
  def: GameDef,
  initial: HandState,
  policies: Policies,
): HandState {
  let s = initial;
  let safety = SAFETY_CAP;
  while (s.phase.kind !== 'scoring' && safety-- > 0) {
    switch (s.phase.kind) {
      case 'bidding': {
        const seat = s.phase.bidder;
        const bid = policies.bid ? policies.bid(s, seat) : 0;
        s = applyMove(def, s, { kind: 'bid', seat, bid });
        break;
      }
      case 'passing': {
        const next = s.phase.pass.selections.findIndex((sel) => sel === null);
        if (next < 0) throw new Error('simulator: passing but all selected?');
        const seat = next as SeatIndex;
        const cards = policies.pass
          ? policies.pass(s, seat)
          : (s.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
        s = applyMove(def, s, { kind: 'passSelect', seat, cards });
        break;
      }
      case 'playing': {
        const seat = s.phase.currentPlayer;
        const card = policies.play(s, seat);
        s = applyMove(def, s, { kind: 'play', seat, card });
        break;
      }
    }
  }
  if (s.phase.kind !== 'scoring') {
    throw new Error(`simulator: ${def.id} hand did not reach scoring (safety cap)`);
  }
  return s;
}
