// Bid Whist as pure pieces: the 54-card pack with two jokers, the uptown and
// downtown rankings, the one-round auction (3 to 7 books over six, uptown,
// downtown or no trump; the dealer must bid when the others pass), the hand
// scoring (the kitty is the bidder's first book; no trump counts double) and
// the match rule (first to 7, or the other side driven to −7). Wired together
// by games/bidWhist.ts; nothing here names the game to the engine.
//
// Rules as on pagat.com's Bid Whist page (see ui/data/gameSources.ts).

import type {
  AuctionPhase,
  AuctionProtocol,
  BidDirection,
  Call,
  Card,
  CardRanking,
  Contract,
  FinalizeMatchContext,
  FinalizeMatchResult,
  HandState,
  HouseRules,
  Level,
  Partnerships,
  SeatedCall,
  SeatIndex,
  Suit,
} from '../core/types.js';
import { CROSS_TABLE, SEATS, isStandardSuit, teamOf } from '../core/types.js';
import type { DeckConfig } from './deck.js';
import type { ScoringStage } from './scoring.js';

// ─── Deck ───────────────────────────────────────────────────────────────────

/** Rank of the little joker; the big joker is one higher. (15 is a pack's single joker, as in Five Hundred.) */
export const LITTLE_JOKER_RANK = 16;
export const BIG_JOKER_RANK = 17;

/** The full pack and both jokers: 54 cards, twelve each and six in the kitty. Ids `joker-1` (little), `joker-2` (big). */
export const BID_WHIST_54: DeckConfig = {
  rankRange: [2, 14],
  specials: [
    { suit: 'joker', rank: LITTLE_JOKER_RANK, count: 1 },
    { suit: 'joker', rank: BIG_JOKER_RANK, count: 1 },
  ],
};

export const BID_WHIST_HAND_SIZE = 12;
export const BID_WHIST_KITTY = 6;
export const BID_WHIST_PARTNERS: Partnerships = CROSS_TABLE;

export const isJoker = (card: Card): boolean => card.suit === 'joker';
export const isBigJoker = (card: Card): boolean => isJoker(card) && card.rank === BIG_JOKER_RANK;

// ─── Rankings ───────────────────────────────────────────────────────────────

/** A joker's value as a trump: above every card of the suit, big over little. */
const jokerValue = (card: Card): number => 100 + card.rank;

/**
 * With a trump suit the jokers are its two highest cards. In no trump they
 * are a dead suit of their own: playable only when void in the suit led (or
 * led, when the next card sets the suit), and they never win.
 */
const jokerSuit = (card: Card, trump: Suit | null): Suit =>
  isJoker(card) ? (isStandardSuit(trump) ? trump : 'joker') : card.suit;

/** Uptown: ace high, then king down to the two. */
export const UPTOWN_RANKING: CardRanking = Object.freeze({
  effectiveSuit: jokerSuit,
  rankValue: (card: Card, trump: Suit | null): number =>
    isJoker(card) ? (isStandardSuit(trump) ? jokerValue(card) : 0) : card.rank,
  nullSuit: 'joker',
});

/** Downtown: the ace is still high, then the two, three … up to the king, which is lowest. */
export const DOWNTOWN_RANKING: CardRanking = Object.freeze({
  effectiveSuit: jokerSuit,
  rankValue: (card: Card, trump: Suit | null): number =>
    isJoker(card) ? (isStandardSuit(trump) ? jokerValue(card) : 0) : card.rank === 14 ? 14 : 15 - card.rank,
  nullSuit: 'joker',
});

export const rankingForDirection = (direction: BidDirection | undefined): CardRanking =>
  direction === 'down' ? DOWNTOWN_RANKING : UPTOWN_RANKING;

/** The ranking a hand is played under: the contract's direction (uptown until one is named). */
export const bidWhistRankingFor = (hand: Pick<HandState, 'contract'>): CardRanking =>
  rankingForDirection(hand.contract?.direction);

// ─── The auction ────────────────────────────────────────────────────────────

/** House rule: no bids of three; the least bid (and the stuck dealer's) is four. */
export const MINIMUM_FOUR = 'minimumFour';
/** House rule: at the same number a downtown bid beats an uptown one. */
export const DOWNTOWN_OUTRANKS = 'downtownOutranks';
/** House rule: the defenders score a point for each book they take over six. */
export const DEFENDERS_SCORE = 'defendersScore';

export const BID_WHIST_LEVELS: readonly Level[] = [3, 4, 5, 6, 7];

type Bid = Extract<Call, { kind: 'bid' }>;

const bid = (level: Level, direction?: BidDirection): Call => ({
  kind: 'bid',
  level,
  strain: 'notrump',
  ...(direction ? { direction } : {}),
});

/** Pass, then 3 uptown, 3 downtown, 3 no trump … 7 no trump. */
export const BID_WHIST_CALLS: readonly Call[] = [
  { kind: 'pass' },
  ...BID_WHIST_LEVELS.flatMap((level) => [bid(level, 'up'), bid(level, 'down'), bid(level)]),
];

/** Is this a no-trump bid (it names no direction; the winner says which way afterwards)? */
export const isNoTrumpBid = (call: Pick<Bid, 'direction'>): boolean => call.direction === undefined;

/**
 * How bids outrank each other: a higher number wins; at the same number no
 * trump beats a trump bid; uptown and downtown are equal (so neither can
 * overcall the other) unless the house rule puts downtown on top.
 */
export function bidRank(call: Pick<Bid, 'level' | 'direction'>, houseRules?: HouseRules): number {
  const within = isNoTrumpBid(call) ? 2 : call.direction === 'down' && houseRules?.[DOWNTOWN_OUTRANKS] === true ? 1 : 0;
  return call.level * 3 + within;
}

const lastBid = (calls: readonly SeatedCall[]): { call: Bid; seat: SeatIndex } | null => {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.call.kind === 'bid') return { call: c.call, seat: c.seat };
  }
  return null;
};

export const minimumBid = (houseRules?: HouseRules): Level => (houseRules?.[MINIMUM_FOUR] === true ? 4 : 3);

/**
 * One round, one call each. A bid must outrank the last one. When the first
 * three pass the dealer must bid: a pass is not legal.
 */
export function isLegalBidWhistCall(phase: AuctionPhase, call: Call, houseRules?: HouseRules): boolean {
  if (phase.calls.length >= 4) return false;
  const standing = lastBid(phase.calls);
  switch (call.kind) {
    case 'pass':
      return !(phase.calls.length === 3 && standing === null);
    case 'bid':
      return (
        call.strain === 'notrump' &&
        BID_WHIST_LEVELS.includes(call.level) &&
        call.level >= minimumBid(houseRules) &&
        (standing === null || bidRank(call, houseRules) > bidRank(standing.call, houseRules))
      );
    case 'double':
    case 'redouble':
      return false;
  }
}

/** The last bid is the contract: every bid had to outrank the one before. */
export function deriveBidWhistContract(calls: readonly SeatedCall[], partnerships: Partnerships): Contract | null {
  const won = lastBid(calls);
  if (!won) return null;
  const pair = partnerships[teamOf(partnerships, won.seat)];
  const partner = pair[0] === won.seat ? pair[1] : pair[0];
  return {
    level: won.call.level,
    strain: 'notrump',
    doubling: 'none',
    declarer: won.seat,
    dummy: partner,
    noDummy: true,
    ...(won.call.direction ? { direction: won.call.direction, trumpToName: true as const } : {}),
  };
}

export const directionWord = (direction: BidDirection): string => (direction === 'down' ? 'downtown' : 'uptown');

export const bidWhistBidLabel = (call: Pick<Bid, 'level' | 'direction'>): string =>
  `${call.level} ${call.direction ? directionWord(call.direction) : 'no trump'}`;

const GLYPH: Readonly<Record<string, string>> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };

/** "4 uptown" while the suit is still to name, then "4♠ uptown"; "5 no trump", then "5 no trump, downtown". */
export function bidWhistContractLabel(c: Contract): string {
  if (c.trumpToName) return bidWhistBidLabel(c);
  if (c.strain !== 'notrump') return `${c.level}${GLYPH[c.strain] ?? ''} ${directionWord(c.direction ?? 'up')}`;
  return `${c.level} no trump${c.direction ? `, ${directionWord(c.direction)}` : ''}`;
}

/** Books (of the 13) a bid of `level` needs. */
export const booksNeeded = (level: number): number => 6 + level;

export const BID_WHIST_AUCTION: AuctionProtocol = {
  firstCaller: ({ dealer }) => ((dealer + 1) % 4) as SeatIndex,
  isLegalCall: (phase, call, _side, houseRules) => isLegalBidWhistCall(phase, call, houseRules),
  isComplete: (phase) => phase.calls.length >= 4,
  deriveContract: deriveBidWhistContract,
  calls: BID_WHIST_CALLS,
  bidLabel: bidWhistBidLabel,
  describeBid: (call) => {
    const books = booksNeeded(call.level);
    const how =
      call.direction === 'up'
        ? 'You name the trump suit; high cards win.'
        : call.direction === 'down'
          ? 'You name the trump suit; low cards win (ace, then 2, 3 …).'
          : 'No trumps and the jokers are dead; you say whether high or low cards win. Counts double.';
    return `Take ${books} of the 13 books (the kitty is your first) or lose ${isNoTrumpBid(call) ? call.level * 2 : call.level}. ${how}`;
  },
  // Twelve tricks are played: the kitty is the bidder's first book, so a bid
  // of N needs N + 5 of them.
  contractTricks: (c) => ({ need: c.level + 5, of: BID_WHIST_HAND_SIZE }),
  declarerNames: true,
  contractLabel: bidWhistContractLabel,
  declarerWord: 'bidder',
};

// ─── Scoring ────────────────────────────────────────────────────────────────

const tricksOf = (state: HandState, seat: SeatIndex): number => Math.floor(state.wonCards[seat].length / 4);

/** Was the hand played at no trump (the bid named a direction only after it was won)? */
const playedNoTrump = (state: Pick<HandState, 'trump'>): boolean => state.trump.suit === null;

export interface BidWhistHandScores {
  /** Books the bidding side took: its tricks plus the kitty. */
  readonly books: number;
  readonly made: boolean;
  readonly noTrump: boolean;
  /** The bidding side's score: books over six when made, minus the bid when set; double at no trump. */
  readonly bidders: number;
  /** The defenders' score: nothing, unless the house rule pays their books over six. */
  readonly defenders: number;
}

export function bidWhistHandScores(state: HandState): BidWhistHandScores | null {
  const c = state.contract;
  if (!c) return null;
  const books = tricksOf(state, c.declarer) + tricksOf(state, c.dummy) + 1;
  const made = books >= booksNeeded(c.level);
  const noTrump = playedNoTrump(state);
  const times = noTrump ? 2 : 1;
  const theirs = 13 - books;
  return {
    books,
    made,
    noTrump,
    bidders: times * (made ? books - 6 : -c.level),
    defenders: state.houseRules?.[DEFENDERS_SCORE] === true ? times * Math.max(0, theirs - 6) : 0,
  };
}

/** Both partners get their side's score. */
export const bidWhistScoring: ScoringStage = (acc, state) => {
  const c = state.contract ?? null;
  const scored = bidWhistHandScores(state);
  for (const seat of SEATS) {
    if (!c || !scored) {
      acc.breakdown[seat] = { ...acc.breakdown[seat], passedOut: true };
      continue;
    }
    const bidders = teamOf(BID_WHIST_PARTNERS, seat) === teamOf(BID_WHIST_PARTNERS, c.declarer);
    const points = bidders ? scored.bidders : scored.defenders;
    acc.scores[seat] = (acc.scores[seat] ?? 0) + points;
    acc.raw[seat] = (acc.raw[seat] ?? 0) + points;
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      bidders,
      declarer: c.declarer,
      level: c.level,
      direction: c.direction ?? 'up',
      trump: state.trump.suit,
      noTrump: scored.noTrump,
      books: bidders ? scored.books : 13 - scored.books,
      tricks: tricksOf(state, seat),
      made: scored.made,
      boston: bidders && scored.books === 13,
      points,
    };
  }
};

/**
 * The search bots' reward: the seat's side minus the other side. A made 7 no
 * trump is +14 for the bidders, a set one −14.
 */
export function bidWhistSeatReward(state: HandState, seat: SeatIndex): number {
  const c = state.contract;
  const scored = bidWhistHandScores(state);
  if (!c || !scored) return 0;
  const diff = scored.bidders - scored.defenders;
  return teamOf(BID_WHIST_PARTNERS, seat) === teamOf(BID_WHIST_PARTNERS, c.declarer) ? diff : -diff;
}

export const BID_WHIST_REWARD_SHIFT = 14;
export const BID_WHIST_REWARD_SCALE = 28;

// ─── Match rule ─────────────────────────────────────────────────────────────

/**
 * First side to the target wins (the engine's target rule). A side driven to
 * minus the target loses there and then.
 */
export function bidWhistFinalize(ctx: FinalizeMatchContext): FinalizeMatchResult {
  const aux = ctx.aux ?? {};
  const busted = SEATS.filter((s) => ctx.cumulative[s] <= -ctx.targetScore);
  if (busted.length === 0) return { aux };
  const bustedTeams = new Set(busted.map((s) => teamOf(BID_WHIST_PARTNERS, s)));
  // Only the bidding side loses points on a hand, so both cannot go under together.
  const winners = SEATS.filter((s) => !bustedTeams.has(teamOf(BID_WHIST_PARTNERS, s)));
  return winners.length > 0 ? { aux, winners } : { aux };
}
