// Rook (the tournament game, "Kentucky Discard") as pure pieces: the 41-card
// pack (5 to 14 in four colours and the Rook Bird), the ranking with the bird
// as the highest trump, the numbers-only auction from 70 to 120, the counters
// and the hand scoring. Wired together by games/rook.ts; nothing here names
// the game to the engine.
//
// The four colours are the engine's four suits under other names: red is
// hearts, yellow diamonds, green clubs, black spades (`ROOK_COLOUR`). The
// bird is the pack's one joker.
//
// Rules as on pagat.com's Rook page and the tournament rules it cites (see
// ui/data/gameSources.ts).

import type {
  AuctionPhase,
  AuctionProtocol,
  Call,
  Card,
  CardRanking,
  Contract,
  HandState,
  Partnerships,
  SeatedCall,
  SeatIndex,
  StandardSuit,
  Suit,
} from '../core/types.js';
import { CROSS_TABLE, SEATS, isStandardSuit, teamOf } from '../core/types.js';
import type { DeckConfig } from './deck.js';
import type { ScoringStage } from './scoring.js';

// ─── The pack ───────────────────────────────────────────────────────────────

/** 5 to 14 in each colour and the Rook Bird: 41 cards, nine each and five in the nest. */
export const ROOK_41: DeckConfig = { rankRange: [5, 14], specials: [{ suit: 'joker', rank: 15, count: 1 }] };
export const ROOK_HAND_SIZE = 9;
export const NEST_SIZE = 5;
export const ROOK_PARTNERS: Partnerships = CROSS_TABLE;

/** What each suit is called at a Rook table. */
export const ROOK_COLOUR: Readonly<Record<StandardSuit, string>> = {
  hearts: 'Red',
  diamonds: 'Yellow',
  clubs: 'Green',
  spades: 'Black',
};

export const isRook = (card: Card): boolean => card.suit === 'joker';

/** House rule: the bird is the lowest trump, under the 5, instead of the highest. */
export const ROOK_LOW = 'rookLow';
/** House rule: the bird is a trump like any other: no playing it while you hold the colour led. */
export const ROOK_FOLLOWS = 'rookFollows';

// ─── Ranking ────────────────────────────────────────────────────────────────

const ROOK_HIGH_VALUE = 100;
const ROOK_LOW_VALUE = 1;

const ranking = (low: boolean, free: boolean): CardRanking =>
  Object.freeze({
    // The bird belongs to the trump colour (it is led and followed as a trump).
    effectiveSuit: (card: Card, trump: Suit | null): Suit => (isRook(card) && isStandardSuit(trump) ? trump : card.suit),
    rankValue: (card: Card): number => (isRook(card) ? (low ? ROOK_LOW_VALUE : ROOK_HIGH_VALUE) : card.rank),
    ...(free ? { freeCard: isRook } : {}),
  });

const RANKINGS = {
  high: { free: ranking(false, true), bound: ranking(false, false) },
  low: { free: ranking(true, true), bound: ranking(true, false) },
} as const;

/** The game as dealt: the bird is the highest trump and may be played to any trick. */
export const ROOK_RANKING: CardRanking = RANKINGS.high.free;

/** The ranking under the table's house rules. */
export const rookRankingFor = (hand: Pick<HandState, 'houseRules'>): CardRanking =>
  RANKINGS[hand.houseRules?.[ROOK_LOW] === true ? 'low' : 'high'][hand.houseRules?.[ROOK_FOLLOWS] === true ? 'bound' : 'free'];

// ─── The auction ────────────────────────────────────────────────────────────

export const MIN_BID = 70;
export const BID_STEP = 5;
/** Every counter in the pack. */
export const MAX_BID = 120;

const bid = (points: number): Call => ({ kind: 'bid', level: points, strain: 'notrump' });

/** Pass, then 70 to 120 in fives. A bid is a number only: the winner names trumps. */
export const ROOK_CALLS: readonly Call[] = [
  { kind: 'pass' },
  ...Array.from({ length: (MAX_BID - MIN_BID) / BID_STEP + 1 }, (_, i) => bid(MIN_BID + i * BID_STEP)),
];

/** Seats that have passed: a pass is final. */
function passed(calls: readonly SeatedCall[]): ReadonlySet<SeatIndex> {
  return new Set(calls.filter((c) => c.call.kind === 'pass').map((c) => c.seat));
}

/** When the other three pass, the dealer has the bid at 70 (there is no redeal: `applyMove` has no PRNG). */
const dealerStuck = (phase: AuctionPhase): boolean => phase.standingBid === null && passed(phase.calls).size === 3;

export function isLegalRookCall(phase: AuctionPhase, call: Call): boolean {
  if (passed(phase.calls).has(phase.toCall)) return false;
  switch (call.kind) {
    case 'pass':
      return !dealerStuck(phase);
    case 'bid': {
      if (call.strain !== 'notrump' || !Number.isInteger(call.level) || call.level % BID_STEP !== 0) return false;
      if (call.level < MIN_BID || call.level > MAX_BID) return false;
      if (dealerStuck(phase)) return call.level === MIN_BID;
      return call.level > (phase.standingBid?.level ?? 0);
    }
    case 'double':
    case 'redouble':
      return false;
  }
}

/** Over when a bid stands and the other three have passed, or at 120: nothing can be bid over it. */
export function isRookAuctionComplete(phase: AuctionPhase): boolean {
  if (phase.standingBid === null) return false;
  return passed(phase.calls).size >= 3 || phase.standingBid.level >= MAX_BID;
}

/** The next seat clockwise that has not passed. */
export function nextRookCaller(phase: AuctionPhase): SeatIndex {
  const last = phase.calls[phase.calls.length - 1];
  const from = last ? last.seat : (((phase.toCall + 3) % 4) as SeatIndex);
  const out = passed(phase.calls);
  for (let k = 1; k <= 4; k++) {
    const s = ((from + k) % 4) as SeatIndex;
    if (!out.has(s)) return s;
  }
  return ((from + 1) % 4) as SeatIndex;
}

/** The last bid is the contract; its winner takes the nest and then names trumps. */
export function deriveRookContract(calls: readonly SeatedCall[], partnerships: Partnerships): Contract | null {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.call.kind !== 'bid') continue;
    const pair = partnerships[teamOf(partnerships, c.seat)];
    const partner = pair[0] === c.seat ? pair[1] : pair[0];
    return { level: c.call.level, strain: 'notrump', doubling: 'none', declarer: c.seat, dummy: partner, noDummy: true, trumpToName: true };
  }
  return null;
}

// ─── Counters ───────────────────────────────────────────────────────────────

export const ROOK_POINTS = 20;

/** What a card counts for the side that takes it: 5 for a five, 10 for a ten or a fourteen, 20 for the bird. */
export const counterValue = (card: Card): number =>
  isRook(card) ? ROOK_POINTS : card.rank === 5 ? 5 : card.rank === 10 || card.rank === 14 ? 10 : 0;

export const countersIn = (cards: readonly Card[]): number => cards.reduce((a, c) => a + counterValue(c), 0);

export const ROOK_AUCTION: AuctionProtocol = {
  firstCaller: ({ dealer }) => ((dealer + 1) % 4) as SeatIndex,
  isLegalCall: (phase, call) => isLegalRookCall(phase, call),
  isComplete: isRookAuctionComplete,
  deriveContract: deriveRookContract,
  calls: ROOK_CALLS,
  nextCaller: nextRookCaller,
  bidLabel: (call) => String(call.level),
  describeBid: (call) =>
    `The bidding side must take ${call.level} of the ${MAX_BID} points in tricks, or lose ${call.level}. The bidder takes the nest and names trumps.`,
  // The bid is counted in points.
  contractTricks: (c) => ({ need: c.level, of: c.level }),
  declarerNames: true,
  kittyBeforeNaming: true,
  handNote: (hand) => `Counters in your hand · ${countersIn(hand)} of ${MAX_BID}`,
  contractLabel: (c) => (c.strain === 'notrump' ? String(c.level) : `${c.level} in ${ROOK_COLOUR[c.strain].toLowerCase()}`),
  declarerWord: 'bidder',
};

// ─── Scoring ────────────────────────────────────────────────────────────────

/**
 * Each side's counters from the tricks so far. Once the last trick is in, the
 * nest (the bidder's five discards) goes to the side that won it. The nest is
 * counted as what the tricks leave of the 120, not read from the cards: a
 * client that is not the bidder holds five card backs there and must reach
 * the same score.
 */
export function rookPoints(state: HandState): readonly [number, number] {
  const points: [number, number] = [0, 0];
  for (const t of state.completedTricks) {
    points[teamOf(ROOK_PARTNERS, t.winner)] += countersIn(t.plays.map((p) => p.card));
  }
  const last = state.completedTricks[ROOK_HAND_SIZE - 1];
  if (last) points[teamOf(ROOK_PARTNERS, last.winner)] += nestPoints(state);
  return points;
}

/** The counters lying in the nest once all nine tricks are in: what the tricks did not hold. */
export function nestPoints(state: HandState): number {
  const inTricks = state.completedTricks.reduce((a, t) => a + countersIn(t.plays.map((p) => p.card)), 0);
  return MAX_BID - inTricks;
}

export interface RookHandScores {
  readonly bid: number;
  readonly bidders: 0 | 1;
  /** Each side's counters, the nest included. */
  readonly points: readonly [number, number];
  /** The counters that were in the nest, and the side that took the last trick. */
  readonly nest: number;
  readonly nestTo: 0 | 1;
  readonly made: boolean;
  readonly scores: readonly [number, number];
}

/**
 * The bidders score their counters when they reach the bid and lose the bid
 * when they do not. The other side always scores its counters.
 */
export function rookHandScores(state: HandState): RookHandScores | null {
  const c = state.contract;
  const last = state.completedTricks[ROOK_HAND_SIZE - 1];
  if (!c || !last) return null;
  const bidders = teamOf(ROOK_PARTNERS, c.declarer);
  const defenders = bidders === 0 ? 1 : 0;
  const points = rookPoints(state);
  const made = points[bidders] >= c.level;
  const scores: [number, number] = [0, 0];
  scores[bidders] = made ? points[bidders] : -c.level;
  scores[defenders] = points[defenders];
  return { bid: c.level, bidders, points, nest: nestPoints(state), nestTo: teamOf(ROOK_PARTNERS, last.winner), made, scores };
}

const tricksOf = (state: HandState, seat: SeatIndex): number => state.completedTricks.filter((t) => t.winner === seat).length;

/** Both partners get their side's score. */
export const rookScoring: ScoringStage = (acc, state) => {
  const scored = rookHandScores(state);
  for (const seat of SEATS) {
    if (!scored) {
      acc.breakdown[seat] = { ...acc.breakdown[seat], passedOut: true };
      continue;
    }
    const side = teamOf(ROOK_PARTNERS, seat);
    const points = scored.scores[side];
    acc.scores[seat] = (acc.scores[seat] ?? 0) + points;
    acc.raw[seat] = (acc.raw[seat] ?? 0) + points;
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      bidders: side === scored.bidders,
      declarer: state.contract!.declarer,
      bid: scored.bid,
      trump: state.trump.suit,
      counters: scored.points[side],
      nest: scored.nest,
      tookNest: side === scored.nestTo,
      tricks: tricksOf(state, seat),
      made: scored.made,
      points,
    };
  }
};

/**
 * The search bots' reward: the seat's side minus the other side. Between
 * +120 (the bidders take every counter) and −235 (a bid of 120 set with 115
 * points lost), from either side's view.
 */
export function rookSeatReward(state: HandState, seat: SeatIndex): number {
  const scored = rookHandScores(state);
  if (!scored) return 0;
  const side = teamOf(ROOK_PARTNERS, seat);
  return scored.scores[side] - scored.scores[side === 0 ? 1 : 0];
}

export const ROOK_REWARD_SHIFT = 235;
export const ROOK_REWARD_SCALE = 470;
