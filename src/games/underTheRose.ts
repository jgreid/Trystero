// Under the Rose: an exact-bid trick game with every hand face up and every
// bid sealed. An original game of this table (lab/under-the-rose.md has the
// two paper tests that priced it before it was built).
//
// Three to six players, the standard pack, seven cards each, the next card
// turned for trump, the player on the dealer's left leading. Everyone can see
// every card; nobody can see a bid. Each player writes down the exact number
// of tricks they will take. Taking exactly that many scores 10 and a point a
// trick; a miss scores nothing.
//
// The call: once a hand, a player about to lead to any trick after the first
// may name another player's bid aloud. Right, that player pays the caller the
// stake and their bid lies face up for the rest of the hand; wrong, the
// caller pays them the stake, and that number is known not to be theirs. The
// stake is the number of tricks still to play: an early call is a guess worth
// a lot, a late one a near certainty worth little.
//
// So the cards hide nothing and the play says everything: every card you play
// is evidence of the number you are playing toward. A match is seven hands.
//
// The engine's part is three generic seams, none of them this game's alone:
// sealed bids (`bidding.sealed`), open hands (`openHands`), and the challenge
// move (`challenge`). The rules proper are in modules/underTheRose.ts.

import type { BiddingProtocol, GameDef, HandScoreResult, HandState, SeatCount, SeatIndex } from '../core/types.js';
import { fillSeats, playingSeats } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { ROSE_HAND, ROSE_MADE, roseScore, roseStake } from '../modules/underTheRose.js';
import { biddingPhaseFor } from './phases.js';

/** Hands in a match, as designed: seven hands of seven tricks. */
const ROSE_MATCH = 7;

/** What a made bid of `bid` pays, calls apart: the search bots' shortcut. */
const payoff = (tricks: number, bid: number): number => roseScore(bid, tricks);

const biddingAt = (n: number): BiddingProtocol => ({
  firstBidder: ({ dealer }) => (((dealer + 1) % n) as SeatIndex),
  // No hook: nobody hears a bid, so there is no total to forbid.
  hookRule: false,
  maxBid: (handSize) => handSize,
  payoff,
  sealed: true,
});

/** Each seat's points from the calls of a hand: the stake passes between the caller and the seat called. */
export function rosePoints(state: HandState): { readonly calling: readonly number[]; readonly called: readonly number[] } {
  const calling = state.hands.map(() => 0);
  const called = state.hands.map(() => 0);
  for (const c of state.challenges ?? []) {
    const swing = c.right ? c.stake : -c.stake;
    calling[c.by]! += swing;
    called[c.target]! -= swing;
  }
  return { calling, called };
}

const scoringAt =
  (n: SeatCount) =>
  (state: HandState): HandScoreResult => {
    const seats = playingSeats({ seatCount: n });
    const tricks = state.hands.map(() => 0);
    for (const t of state.completedTricks) tricks[t.winner]!++;
    const { calling, called } = rosePoints(state);
    const N = state.hands.length;
    const scores = fillSeats(N, (s) => {
      const bid = state.bids[s];
      return seats.includes(s) && bid !== null ? roseScore(bid, tricks[s]!) + calling[s]! + called[s]! : 0;
    });
    const breakdown = fillSeats(N, (s): Record<string, unknown> => {
      const bid = state.bids[s];
      if (!seats.includes(s) || bid === null) return { emptySeat: true };
      return {
        bid,
        tricks: tricks[s]!,
        made: bid === tricks[s],
        bidPoints: roseScore(bid, tricks[s]!),
        calling: calling[s]!,
        called: called[s]!,
      };
    });
    return { handScores: scores, raw: scores, floored: fillSeats(N, () => false), breakdown };
  };

const SIZES: readonly SeatCount[] = [3, 4, 5, 6];
const built = new Map<SeatCount, GameDef>();
const at = (n: SeatCount): GameDef => {
  let def = built.get(n);
  if (!def) built.set(n, (def = make(n)));
  return def;
};

const make = (n: SeatCount): GameDef => ({
  id: 'underTheRose',
  name: 'Under the Rose',
  short: 'UR',

  deck: STANDARD_52,
  handSize: () => ROSE_HAND,
  ...(n !== 4 ? { seatCount: n } : {}),
  seatOptions: SIZES,
  forSeats: at,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: biddingAt(n),
  openHands: true,
  faceDown: true,
  challenge: {
    // The tricks still to play, from the second lead on.
    stake: (state) => roseStake(state.completedTricks.length + 1, state.completedTricks.length + Math.max(...state.hands.map((h) => h.length))),
    perSeat: 1,
  },

  initialHandState: ({ deck, dealt, dealer }) => {
    const flipped = deck[dealt];
    if (!flipped) throw new Error('underTheRose: no card left to turn for trump');
    return {
      trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: biddingPhaseFor((((dealer + 1) % n) as SeatIndex)),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: scoringAt(n),

  matchLength: 'hands',
  defaultTargetScore: ROSE_MATCH,
  targetScorePresets: [4, ROSE_MATCH, 14],
  describeMatchLength: ({ targetScore }) => `${targetScore} hands of seven cards`,
  lowScoreWins: false,

  botHints: {
    // The most a hand pays: every trick bid and made, and a right call at the top stake.
    mctsRewardScale: ROSE_MADE + ROSE_HAND + ROSE_HAND - 1,
    negativeScoreShift: ROSE_HAND - 1,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
    coach: 'tactician',
  },
});

export const underTheRose: GameDef = at(4);
