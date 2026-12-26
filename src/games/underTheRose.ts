// Under the Rose: an exact-bid trick game with every hand face up, all but
// one card a player, and every bid sealed. An original game of this table (lab/under-the-rose.md has the
// two paper tests that priced it before it was built).
//
// Three to six players, the standard pack, seven cards each, the next card
// turned for trump, the player on the dealer's left leading. Each player turns
// one card of their choice face down, having seen only their own hand; the
// rest lie open. Nobody can see a bid. Each player writes down the exact number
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
// So the cards hide almost nothing and the play says everything: every card
// you play is evidence of the number you are playing toward. A match is seven
// hands.
//
// The engine's part is three generic seams, none of them this game's alone:
// sealed bids (`bidding.sealed`), open hands (`openHands`), and the challenge
// move (`challenge`). The rules proper are in modules/underTheRose.ts.

import type { BiddingProtocol, Card, GameDef, HandScoreResult, HandState, SeatCount, SeatIndex } from '../core/types.js';
import { fillSeats, playingSeats } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { challengePays } from '../core/types.js';
import { ROSE_HAND, ROSE_MADE, ROSE_MADE_FIVE, ROSE_MADE_LOW, ROSE_RIGHT_DOUBLE, roseStake } from '../modules/underTheRose.js';

/** Hands in a match, as designed: seven hands of seven tricks. */
const ROSE_MATCH = 7;

/**
 * The numbers of the game, so that a test rule can be played by the same
 * engine and the same bots (bench/under-the-rose-rules.ts). The game at the
 * table is `ROSE_RULES`; nothing a player can reach builds another.
 */
export interface RoseRules {
  /** Cards each. */
  readonly hand: number;
  /** What making a bid exactly is worth, before the tricks. */
  readonly made: number;
  /** Points a trick of a made bid. */
  readonly aTrick: number;
  /** The first trick a call may be made at the lead to. */
  readonly firstCall: number;
  /** Calls a seat may make in a hand. */
  readonly calls: number;
  /** The stake with `left` tricks still to play. */
  readonly stake: (left: number) => number;
  /** Stakes a right call wins from the seat called, and a wrong one loses to it. */
  readonly right: number;
  readonly wrong: number;
  /** Points more for a bid that is made and was never named right: a secret kept to the end. */
  readonly kept: number;
}
export const ROSE_RULES: RoseRules = { hand: ROSE_HAND, made: ROSE_MADE, aTrick: 1, firstCall: 2, calls: 1, stake: (left) => left, right: 1, wrong: 1, kept: 0 };

/** What making a bid is worth at this table: the house rule "a made bid is worth 5" lowers it, never raises it. */
const madeWorth = (r: RoseRules, houseRules: Readonly<Record<string, boolean>> | undefined): number =>
  houseRules?.[ROSE_MADE_FIVE] === true ? Math.min(r.made, ROSE_MADE_LOW) : r.made;

const biddingAt = (n: number, r: RoseRules): BiddingProtocol => ({
  firstBidder: ({ dealer }) => (((dealer + 1) % n) as SeatIndex),
  // No hook: nobody hears a bid, so there is no total to forbid.
  hookRule: false,
  maxBid: (handSize) => handSize,
  // What a made bid pays, calls apart: the search bots' shortcut.
  payoff: (tricks, bid, houseRules) => (tricks === bid ? madeWorth(r, houseRules) + r.aTrick * tricks : 0),
  sealed: true,
});

/** Each seat's points from the calls of a hand: the stake passes between the caller and the seat called. */
export function rosePoints(state: HandState): { readonly calling: readonly number[]; readonly called: readonly number[] } {
  const calling = state.hands.map(() => 0);
  const called = state.hands.map(() => 0);
  for (const c of state.challenges ?? []) {
    const swing = c.right ? challengePays(c) : -challengePays(c);
    calling[c.by]! += swing;
    called[c.target]! -= swing;
  }
  return { calling, called };
}

const scoringAt =
  (n: SeatCount, r: RoseRules) =>
  (state: HandState): HandScoreResult => {
    const seats = playingSeats({ seatCount: n });
    const tricks = state.hands.map(() => 0);
    for (const t of state.completedTricks) tricks[t.winner]!++;
    const { calling, called } = rosePoints(state);
    const caught = (s: number): boolean => (state.challenges ?? []).some((c) => c.target === s && c.right);
    const score = (bid: number, took: number, s: number): number =>
      bid === took ? madeWorth(r, state.houseRules) + r.aTrick * took + (caught(s) ? 0 : r.kept) : 0;
    const N = state.hands.length;
    const scores = fillSeats(N, (s) => {
      const bid = state.bids[s];
      return seats.includes(s) && bid !== null ? score(bid, tricks[s]!, s) + calling[s]! + called[s]! : 0;
    });
    const breakdown = fillSeats(N, (s): Record<string, unknown> => {
      const bid = state.bids[s];
      if (!seats.includes(s) || bid === null) return { emptySeat: true };
      return {
        bid,
        tricks: tricks[s]!,
        made: bid === tricks[s],
        bidPoints: score(bid, tricks[s]!, s),
        calling: calling[s]!,
        called: called[s]!,
      };
    });
    return { handScores: scores, raw: scores, floored: fillSeats(N, () => false), breakdown };
  };

/**
 * The card a bot turns face down: its strongest (the highest trump, or else
 * the highest card) three hands in four, and otherwise any card, so that the
 * card it shows least is not always the one worth most. Which, is settled by
 * the hand itself: no seat can tell from the open cards.
 */
function roseHide(state: HandState, seat: SeatIndex): readonly Card[] {
  const hand = state.hands[seat] ?? [];
  if (hand.length === 0) return [];
  const strength = (c: Card): number => (c.suit === state.trump.suit ? 100 : 0) + c.rank;
  let h = 2166136261;
  for (const c of hand) for (let i = 0; i < c.id.length; i++) h = Math.imul(h ^ c.id.charCodeAt(i), 16777619);
  h >>>= 0;
  if (h % 4 === 0) return [hand[(h >>> 8) % hand.length]!];
  return [hand.reduce((best, c) => (strength(c) > strength(best) ? c : best))];
}

const SIZES: readonly SeatCount[] = [3, 4, 5, 6];
const built = new Map<SeatCount, GameDef>();
const at = (n: SeatCount): GameDef => {
  let def = built.get(n);
  if (!def) built.set(n, (def = make(n)));
  return def;
};

/** The game under test rules: the same engine and bots, other numbers. For the bench alone. */
export const underTheRoseWith = (rules: Partial<RoseRules>, n: SeatCount = 4): GameDef => {
  const r = { ...ROSE_RULES, ...rules };
  const def: GameDef = { ...make(n, r), forSeats: () => def };
  return def;
};

const make = (n: SeatCount, r: RoseRules = ROSE_RULES): GameDef => ({
  id: 'underTheRose',
  name: 'Under the Rose',
  short: 'UR',

  deck: STANDARD_52,
  handSize: () => r.hand,
  ...(n !== 4 ? { seatCount: n } : {}),
  seatOptions: SIZES,
  forSeats: at,

  // Each seat turns one card of its choice face down, having seen only its own hand; then the rest lie open.
  phaseSequence: ['passing', 'bidding', 'playing', 'scoring'],
  passing: { passSize: 1, direction: () => 'hide', suggest: roseHide },
  bidding: biddingAt(n, r),
  openHands: true,
  challenge: {
    // The tricks still to play, from the second lead on.
    stake: (state) => {
      const left = roseStake(state.completedTricks.length + 1, state.completedTricks.length + Math.max(...state.hands.map((h) => h.length)), r.firstCall);
      return left > 0 ? r.stake(left) : 0;
    },
    perSeat: r.calls,
    // One for one as shipped; the house rule doubles what a right call wins.
    odds: (state) => ({ right: state.houseRules?.[ROSE_RIGHT_DOUBLE] === true ? 2 * r.right : r.right, wrong: r.wrong }),
  },

  initialHandState: ({ deck, dealt }) => {
    const flipped = deck[dealt];
    if (!flipped) throw new Error('underTheRose: no card left to turn for trump');
    return {
      trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: { kind: 'passing', pass: { direction: 'hide', selections: [null, null, null, null] } },
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: scoringAt(n, r),

  houseRules: [
    {
      id: ROSE_RIGHT_DOUBLE,
      label: 'A right call pays double',
      description:
        'On trial: a right call wins twice the stake from the player you read. A wrong call still costs you the stake once. Expect more calls and more bluffs.',
      default: false,
    },
    {
      id: ROSE_MADE_FIVE,
      label: 'A made bid is worth 5',
      description:
        'On trial: taking exactly your bid scores 5 and a point a trick, not 10. A bluff gives up less, so expect more of them, and more to catch.',
      default: false,
    },
  ],

  matchLength: 'hands',
  defaultTargetScore: ROSE_MATCH,
  targetScorePresets: [4, ROSE_MATCH, 14],
  describeMatchLength: ({ targetScore }) => `${targetScore} hands of seven cards`,
  lowScoreWins: false,

  botHints: {
    // The most a hand pays: every trick bid and made, and a right call at the top stake.
    mctsRewardScale: r.made + r.aTrick * r.hand + r.hand - 1,
    negativeScoreShift: r.hand - 1,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
    coach: 'tactician',
  },
});

export const underTheRose: GameDef = at(4);
