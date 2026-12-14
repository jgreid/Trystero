// Five Hundred's rules as pure pieces: the 43-card deck with the joker, the
// joker-and-bowers ranking, the auction (bids of 6–10 tricks, misère and open
// misère, a pass is final), the Avondale bid values, the joker's rules at
// no-trumps, the hand scoring and the match rule that only a made bid can win. Wired together by games/fiveHundred.ts; nothing
// here names the game to the engine.

import type {
  ActiveTrick,
  AuctionPhase,
  AuctionProtocol,
  Call,
  Card,
  CardRanking,
  Contract,
  FinalizeMatchContext,
  FinalizeMatchResult,
  HandState,
  Level,
  MatchAux,
  Misere,
  Partnerships,
  SeatedCall,
  SeatIndex,
  SeatTuple,
  Strain,
  Suit,
} from '../core/types.js';
import { CROSS_TABLE, SEATS, STANDARD_SUITS, isStandardSuit, teamOf } from '../core/types.js';
import type { LegalMoveRule } from './legalMoves.js';
import type { DeckConfig } from './deck.js';
import { BOWER_RANKING } from './bowers.js';
import type { ScoringStage } from './scoring.js';

// ─── Deck ───────────────────────────────────────────────────────────────────

/** Five to ace in every suit, the two red fours and the joker: 43 cards, ten each and three in the kitty. */
export const FIVE_HUNDRED_43: DeckConfig = {
  rankRange: [5, 14],
  extras: [
    { suit: 'hearts', rank: 4 },
    { suit: 'diamonds', rank: 4 },
  ],
  specials: [{ suit: 'joker', rank: 15, count: 1 }],
};

export const FIVE_HUNDRED_HAND_SIZE = 10;
export const KITTY_SIZE = 3;

export const isJoker = (card: Card): boolean => card.suit === 'joker';

// ─── Ranking ────────────────────────────────────────────────────────────────

/** Above the right bower (100) and left bower (99). */
export const JOKER_VALUE = 101;

/**
 * Euchre's bowers plus the joker, the highest trump. In no-trumps the joker is
 * a suit of its own that wins like a trump: it may be played only when void in
 * the suit led (it follows nothing), and wins any trick it is played to. Led
 * in no-trumps its leader names the suit the others must follow
 * (`fiveHundredNamedLead`).
 */
export const FIVE_HUNDRED_RANKING: CardRanking = Object.freeze({
  effectiveSuit: (card: Card, trump: Suit | null): Suit =>
    isJoker(card) ? (isStandardSuit(trump) ? trump : 'joker') : BOWER_RANKING.effectiveSuit(card, trump),
  rankValue: (card: Card, trump: Suit | null): number =>
    isJoker(card) ? JOKER_VALUE : BOWER_RANKING.rankValue(card, trump),
  trumpWhenNoTrump: 'joker',
});

// ─── Bids ───────────────────────────────────────────────────────────────────

/** Strains low → high, as Five Hundred ranks them: spades, clubs, diamonds, hearts, no-trumps. */
export const FIVE_HUNDRED_STRAINS: readonly Strain[] = ['spades', 'clubs', 'diamonds', 'hearts', 'notrump'];
export const FIVE_HUNDRED_LEVELS: readonly Level[] = [6, 7, 8, 9, 10];

/** The Avondale schedule: 6♠ = 40, each strain up +20, each trick up +100 (10NT = 520). */
export function bidValue(level: number, strain: Strain): number {
  return 40 + 20 * FIVE_HUNDRED_STRAINS.indexOf(strain) + 100 * (level - 6);
}

/** Making every trick on a bid worth less than this scores this instead (the slam). */
export const SLAM_VALUE = 250;

// Misère: a bid to lose every trick at no-trumps, playing alone (the partner
// sits out). It is worth 250, ranks above every bid of seven and below every
// bid of eight, and may be bid only once someone has bid seven. Open misère,
// the same with the hand face up after the first trick, is worth 500, ranks
// between 10♦ and 10♥, and may be bid at any time (pagat.com).
export const MISERE_VALUE = 250;
export const OPEN_MISERE_VALUE = 500;
/** The two misère bids, as calls. `level`/`strain` only place them in the record; `misere` is what they are. */
export const MISERE_CALL: Call = { kind: 'bid', level: 7, strain: 'notrump', misere: 'closed' };
export const OPEN_MISERE_CALL: Call = { kind: 'bid', level: 10, strain: 'notrump', misere: 'open' };

type BidLike = { readonly level: number; readonly strain: Strain; readonly misere?: Misere | undefined };

/** What a bid is worth, misère included. */
export function callValue(bid: BidLike): number {
  if (bid.misere === 'closed') return MISERE_VALUE;
  if (bid.misere === 'open') return OPEN_MISERE_VALUE;
  return bidValue(bid.level, bid.strain);
}

/**
 * Where a bid stands in the auction: a later bid must rank higher. Ordinary
 * bids rank by value; misère sits just above 7NT (220) and open misère just
 * above 10♦ (480), which is not where their values would put them.
 */
export function callRank(bid: BidLike): number {
  if (bid.misere === 'closed') return bidValue(7, 'notrump') + 10;
  if (bid.misere === 'open') return bidValue(10, 'diamonds') + 10;
  return bidValue(bid.level, bid.strain);
}

/** Every call, pass first, then 6♠ … 10NT with the two misères where they rank. */
export const FIVE_HUNDRED_CALLS: readonly Call[] = [
  { kind: 'pass' },
  ...[
    ...FIVE_HUNDRED_LEVELS.flatMap((level) => FIVE_HUNDRED_STRAINS.map((strain): Call => ({ kind: 'bid', level, strain }))),
    MISERE_CALL,
    OPEN_MISERE_CALL,
  ].sort((a, b) => (a.kind === 'bid' && b.kind === 'bid' ? callRank(a) - callRank(b) : 0)),
];

/** Seats that have passed: a pass in Five Hundred puts the seat out of the auction. */
export function passedSeats(calls: readonly SeatedCall[]): ReadonlySet<SeatIndex> {
  return new Set(calls.filter((c) => c.call.kind === 'pass').map((c) => c.seat));
}

const standingRank = (phase: AuctionPhase): number => (phase.standingBid ? callRank(phase.standingBid) : 0);

/** Someone has bid at the seven level (or higher): misère may now be bid. */
const sevenBid = (phase: AuctionPhase): boolean =>
  phase.calls.some((c) => c.call.kind === 'bid' && (c.call.misere !== undefined || c.call.level >= 7));

/**
 * Pass is always legal (the safety net relies on it); a bid must be one of the
 * 27 and rank above the standing bid, from a seat still in the auction.
 * Misère needs a bid of seven before it. There are no doubles.
 */
export function isLegalFiveHundredCall(phase: AuctionPhase, call: Call): boolean {
  switch (call.kind) {
    case 'pass':
      return true;
    case 'bid':
      if (passedSeats(phase.calls).has(phase.toCall)) return false;
      if (call.misere !== undefined) {
        // Only the two canonical misère calls, so a record never holds a third spelling.
        const canonical = call.misere === 'closed' ? MISERE_CALL : OPEN_MISERE_CALL;
        if (canonical.kind !== 'bid' || call.level !== canonical.level || call.strain !== canonical.strain) return false;
        if (call.misere === 'closed' && !sevenBid(phase)) return false;
        return callRank(call) > standingRank(phase);
      }
      return (
        FIVE_HUNDRED_LEVELS.includes(call.level) &&
        FIVE_HUNDRED_STRAINS.includes(call.strain) &&
        callRank(call) > standingRank(phase)
      );
    case 'double':
    case 'redouble':
      return false;
  }
}

/** Over once three seats have passed after a bid, or all four passed without one. */
export function isFiveHundredAuctionComplete(phase: AuctionPhase): boolean {
  const out = passedSeats(phase.calls).size;
  return phase.standingBid ? out >= 3 : out >= 4;
}

/** The next seat clockwise still in the auction. */
export function nextFiveHundredCaller(phase: AuctionPhase): SeatIndex {
  const last = phase.calls[phase.calls.length - 1];
  const from = last ? last.seat : (((phase.toCall + 3) % 4) as SeatIndex);
  const out = passedSeats(phase.calls);
  for (let k = 1; k <= 4; k++) {
    const s = ((from + k) % 4) as SeatIndex;
    if (!out.has(s)) return s;
  }
  return ((from + 1) % 4) as SeatIndex; // everyone passed: the auction is over
}

/** The last bid is the contract, played by the seat that made it; the partner plays their own hand. */
export function deriveFiveHundredContract(calls: readonly SeatedCall[], partnerships: Partnerships): Contract | null {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.call.kind !== 'bid') continue;
    const pair = partnerships[teamOf(partnerships, c.seat)];
    const partner = pair[0] === c.seat ? pair[1] : pair[0];
    return {
      level: c.call.level,
      strain: c.call.strain,
      doubling: 'none',
      declarer: c.seat,
      dummy: partner,
      noDummy: true,
      ...(c.call.misere ? { misere: c.call.misere } : {}),
    };
  }
  return null;
}

export const FIVE_HUNDRED_AUCTION: AuctionProtocol = {
  firstCaller: ({ dealer }) => ((dealer + 1) % 4) as SeatIndex,
  isLegalCall: (phase, call) => isLegalFiveHundredCall(phase, call),
  isComplete: isFiveHundredAuctionComplete,
  deriveContract: deriveFiveHundredContract,
  calls: FIVE_HUNDRED_CALLS,
  nextCaller: nextFiveHundredCaller,
  describeBid: (call) => {
    if (call.misere === 'closed') {
      return `Worth ${MISERE_VALUE}: lose every trick, playing alone at no-trumps (the bidder’s partner sits out), or lose ${MISERE_VALUE}.`;
    }
    if (call.misere === 'open') {
      return `Worth ${OPEN_MISERE_VALUE}: lose every trick, alone at no-trumps, with the bidder’s hand face up after the first trick, or lose ${OPEN_MISERE_VALUE}.`;
    }
    const value = bidValue(call.level, call.strain);
    const slam = value < SLAM_VALUE ? `, ${SLAM_VALUE} for all ten` : '';
    return `Worth ${value}${slam}: take ${call.level} of the 10 tricks or lose ${value}.`;
  },
  // A bid names the tricks themselves (6 to 10), not tricks over a book; a misère needs none.
  contractTricks: (c) => ({ need: c.misere ? 0 : c.level, of: FIVE_HUNDRED_HAND_SIZE }),
  // A misère bidder plays alone: the partner's cards are set aside.
  sitsOut: (c) => (c.misere ? c.dummy : null),
  // An open misère goes face up after the first trick.
  exposedAfterFirstTrick: (c) => (c.misere === 'open' ? c.declarer : null),
};

// ─── The joker at no-trumps ─────────────────────────────────────────────────

const ledSuits = (state: HandState): ReadonlySet<Suit> =>
  new Set(state.completedTricks.map((t) => t.leadSuit).filter((x): x is Suit => x !== null));

/**
 * The suits a seat may name by leading the joker at no-trumps (misère
 * included): any suit not led before, the leader's longest first (it draws
 * that suit's high cards and the leader plays on in it). Null for any other
 * card or contract.
 */
export function fiveHundredNamedLead(state: HandState, seat: SeatIndex, card: Card): readonly Suit[] | null {
  if (!isJoker(card) || state.trump.suit !== null || !state.contract) return null;
  const led = ledSuits(state);
  const held = (suit: Suit): readonly Card[] => state.hands[seat].filter((c) => c.suit === suit);
  return STANDARD_SUITS.filter((s) => !led.has(s)).sort(
    (a, b) =>
      held(b).length - held(a).length ||
      Math.max(0, ...held(b).map((c) => c.rank)) - Math.max(0, ...held(a).map((c) => c.rank)),
  );
}

const activeTrick = (state: HandState): ActiveTrick | null => (state.phase.kind === 'playing' ? state.phase.trick : null);

/**
 * The joker's rules at no-trumps, on top of following suit:
 *  - led, it must name a suit not led before; once all four have been led it
 *    may be led only to the last trick;
 *  - in a misère, a player with none of the suit led must play it.
 */
export const jokerAtNoTrumps: LegalMoveRule = (state, seat) => {
  const hand = state.hands[seat];
  const trick = activeTrick(state);
  if (state.trump.suit !== null || !state.contract || !trick) return hand;
  const joker = hand.find(isJoker);
  if (!joker) return hand;
  if (trick.plays.length === 0) {
    if (hand.length > 1 && (fiveHundredNamedLead(state, seat, joker) ?? []).length === 0) {
      return hand.filter((c) => !isJoker(c));
    }
    return hand;
  }
  if (state.contract.misere && trick.leadSuit !== null && !hand.some((c) => c.suit === trick.leadSuit)) return [joker];
  return hand;
};

// ─── Scoring ────────────────────────────────────────────────────────────────

export const FIVE_HUNDRED_PARTNERS: Partnerships = CROSS_TABLE;

/** Tricks a seat won. Counted from the tricks themselves: a misère is played three-handed, so a trick is not always four cards. */
const tricksOf = (state: HandState, seat: SeatIndex): number => state.completedTricks.filter((t) => t.winner === seat).length;

/** What the contracting side scores for taking `tricks` on `contract`: the bid (or the slam), or minus the bid. A misère is made by taking none. */
export function contractScore(contract: Pick<Contract, 'level' | 'strain' | 'misere'>, tricks: number): number {
  if (contract.misere) return tricks === 0 ? callValue(contract) : -callValue(contract);
  const value = bidValue(contract.level, contract.strain);
  if (tricks < contract.level) return -value;
  return tricks === 10 && value < SLAM_VALUE ? SLAM_VALUE : value;
}

/** Per-trick credit to the defenders. */
export const DEFENDER_TRICK_POINTS = 10;

/** The two sides' scores for one hand: [contracting side, defenders]. */
export function fiveHundredHandScores(state: HandState): { makers: number; defenders: number; makerTricks: number } | null {
  const c = state.contract;
  if (!c) return null;
  const makerTricks = tricksOf(state, c.declarer) + tricksOf(state, c.dummy);
  return {
    makers: contractScore(c, makerTricks),
    // The defenders of a misère score nothing either way.
    defenders: c.misere ? 0 : DEFENDER_TRICK_POINTS * (10 - makerTricks),
    makerTricks,
  };
}

/**
 * The contracting side scores its bid (or the slam) or loses it; the defenders
 * score 10 a trick, made or not. Both partners get their side's score. A
 * passed-out hand scores nothing (there is no redeal: `applyMove` has no PRNG).
 */
export const fiveHundredScoring: ScoringStage = (acc, state) => {
  const c = state.contract ?? null;
  const scored = fiveHundredHandScores(state);
  for (const seat of SEATS) {
    if (!c || !scored) {
      acc.breakdown[seat] = { ...acc.breakdown[seat], passedOut: true };
      continue;
    }
    const makers = teamOf(FIVE_HUNDRED_PARTNERS, seat) === teamOf(FIVE_HUNDRED_PARTNERS, c.declarer);
    const points = makers ? scored.makers : scored.defenders;
    acc.scores[seat] = (acc.scores[seat] ?? 0) + points;
    acc.raw[seat] = (acc.raw[seat] ?? 0) + points;
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      makers,
      declarer: c.declarer,
      level: c.level,
      strain: c.strain,
      bidValue: callValue(c),
      ...(c.misere ? { misere: c.misere } : {}),
      teamTricks: makers ? scored.makerTricks : state.completedTricks.length - scored.makerTricks,
      tricks: tricksOf(state, seat),
      made: scored.makers > 0,
      slam: !c.misere && makers && scored.makerTricks === 10 && bidValue(c.level, c.strain) < SLAM_VALUE,
      points,
    };
  }
};

/**
 * The search bots' reward: the seat's side minus the other side, so a defender
 * values setting the contract as much as its own trick points. Range: a made
 * 10NT is +520 for the makers; a 10NT taking no tricks is −520 − 100 = −620.
 */
export function fiveHundredSeatReward(state: HandState, seat: SeatIndex): number {
  const c = state.contract;
  const scored = fiveHundredHandScores(state);
  if (!c || !scored) return 0;
  const diff = scored.makers - scored.defenders;
  return teamOf(FIVE_HUNDRED_PARTNERS, seat) === teamOf(FIVE_HUNDRED_PARTNERS, c.declarer) ? diff : -diff;
}

export const FIVE_HUNDRED_REWARD_SHIFT = 620;
export const FIVE_HUNDRED_REWARD_SCALE = 1240;

// ─── Match rule ─────────────────────────────────────────────────────────────

/**
 * The trick points the 490 cap held back on the last hand, per seat (≤ 0), or
 * null when it held nothing back. Written by `fiveHundredFinalize`.
 */
export function fiveHundredCapped(aux: MatchAux | undefined): readonly number[] | null {
  const capped = aux?.['capped'];
  return Array.isArray(capped) && capped.length === 4 && capped.every((n) => typeof n === 'number') ? capped : null;
}

/**
 * Only a made bid wins: the defenders' trick points stop 10 short of the
 * target, so the side that reaches it is the side that just made its
 * contract (the target rule then names it). A side at minus the target has
 * gone out the back door, and the other side wins.
 */
export function fiveHundredFinalize(ctx: FinalizeMatchContext): FinalizeMatchResult {
  const { cumulative, targetScore, hand } = ctx;
  // `capped` describes the last hand only: drop the previous hand's.
  const { capped: _previous, ...rest } = ctx.aux ?? {};
  let aux: MatchAux = rest;
  const c = hand.contract ?? null;
  const cap = targetScore - DEFENDER_TRICK_POINTS;
  const delta: number[] = [0, 0, 0, 0];
  if (c) {
    const makerTeam = teamOf(FIVE_HUNDRED_PARTNERS, c.declarer);
    for (const seat of SEATS) {
      if (teamOf(FIVE_HUNDRED_PARTNERS, seat) !== makerTeam && cumulative[seat] > cap) {
        // Never take back points the side already had before this hand.
        const before = cumulative[seat] - ctx.handScores[seat];
        delta[seat] = Math.max(cap, before) - cumulative[seat];
      }
    }
  }
  const after = SEATS.map((s) => cumulative[s] + delta[s]!);
  const scoreDelta = delta as unknown as SeatTuple<number>;
  // The hand summary says how many trick points the cap held back.
  if (delta.some((d) => d !== 0)) aux = { ...aux, capped: [...delta] };
  const busted = SEATS.filter((s) => after[s]! <= -targetScore);
  if (busted.length > 0) {
    const bustedTeams = new Set(busted.map((s) => teamOf(FIVE_HUNDRED_PARTNERS, s)));
    // Both sides cannot go below on one hand (only the makers lose points).
    const winners = SEATS.filter((s) => !bustedTeams.has(teamOf(FIVE_HUNDRED_PARTNERS, s)));
    if (winners.length > 0) return { aux, scoreDelta, winners };
  }
  return { aux, scoreDelta };
}
