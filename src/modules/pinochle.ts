// Pinochle (single-deck partnership) as pure pieces: the 48-card pack and its
// ranking (ace, ten, king, queen, jack, nine), the numbers-only auction from
// 250, the meld table, the exchange between the bidder and partner, the
// counting of the tricks, the hand scoring and the match rule. Wired together
// by games/pinochle.ts; nothing here names the game to the engine.
//
// Rules as on pagat.com's Pinochle page (see ui/data/gameSources.ts).

import type {
  AuctionPhase,
  AuctionProtocol,
  Call,
  Card,
  CardRanking,
  Contract,
  FinalizeMatchContext,
  FinalizeMatchResult,
  HandState,
  HouseRules,
  MeldItem,
  MeldShow,
  Partnerships,
  PassingProtocol,
  SeatedCall,
  SeatIndex,
  SeatTuple,
  StandardSuit,
  Suit,
} from '../core/types.js';
import { CROSS_TABLE, SEATS, STANDARD_SUITS, mapSeats, partnerOf, teamOf } from '../core/types.js';
import type { DeckConfig } from './deck.js';
import type { ScoringStage } from './scoring.js';

/** Two each of the nine to the ace in every suit. */
export const PINOCHLE_48: DeckConfig = { rankRange: [9, 14], copies: 2 };
export const PINOCHLE_HAND_SIZE = 12;
export const PINOCHLE_PARTNERS: Partnerships = CROSS_TABLE;

/** House rule: no cards cross the table after the bid ("cutthroat"). */
export const NO_PASSING = 'noPassing';
/** House rule: only a trump lead must be headed; no duty to beat a side-suit card or to overtrump. */
export const MODERN_PLAY = 'modernPlay';
/** House rule: count ace 11, ten 10, king 4, queen 3, jack 2 instead of ten for each ace, ten and king. */
export const CLASSIC_COUNT = 'classicCount';

// ─── Ranking ────────────────────────────────────────────────────────────────

/** Ace, ten, king, queen, jack, nine: the ten sits just under the ace. */
export const pinochleRankValue = (rank: number): number => (rank === 14 ? 6 : rank === 10 ? 5 : rank === 9 ? 1 : rank - 9);

export const PINOCHLE_RANKING: CardRanking = Object.freeze({
  effectiveSuit: (card: Card): Suit => card.suit,
  rankValue: (card: Card): number => pinochleRankValue(card.rank),
  mustTrumpWhenVoid: true,
});

// ─── The auction ────────────────────────────────────────────────────────────

export const MIN_BID = 250;
export const BID_STEP = 10;
/** No hand is worth bidding past this; it bounds the picker and the wire. */
export const MAX_BID = 1000;

const bid = (points: number): Call => ({ kind: 'bid', level: points, strain: 'notrump' });

/** Pass, then every bid from 250 in tens. A bid is a number only: the winner names trump. */
export const PINOCHLE_CALLS: readonly Call[] = [
  { kind: 'pass' },
  ...Array.from({ length: (MAX_BID - MIN_BID) / BID_STEP + 1 }, (_, i) => bid(MIN_BID + i * BID_STEP)),
];

/** Seats that have passed: a pass is final. */
function passed(calls: readonly SeatedCall[]): ReadonlySet<SeatIndex> {
  return new Set(calls.filter((c) => c.call.kind === 'pass').map((c) => c.seat));
}

/** The dealer is "under": when the other three pass, the dealer has the bid at 250. */
const dealerStuck = (phase: AuctionPhase): boolean => phase.standingBid === null && passed(phase.calls).size === 3;

export function isLegalPinochleCall(phase: AuctionPhase, call: Call): boolean {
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

/** Over when a bid stands and the other three have passed. */
export function isPinochleAuctionComplete(phase: AuctionPhase): boolean {
  return phase.standingBid !== null && passed(phase.calls).size >= 3;
}

/** The next seat clockwise that has not passed. */
export function nextPinochleCaller(phase: AuctionPhase): SeatIndex {
  const last = phase.calls[phase.calls.length - 1];
  const from = last ? last.seat : (((phase.toCall + 3) % 4) as SeatIndex);
  const out = passed(phase.calls);
  for (let k = 1; k <= 4; k++) {
    const s = ((from + k) % 4) as SeatIndex;
    if (!out.has(s)) return s;
  }
  return ((from + 1) % 4) as SeatIndex;
}

/** The last bid is the contract; its winner still has trump to name. */
export function derivePinochleContract(calls: readonly SeatedCall[], partnerships: Partnerships): Contract | null {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.call.kind !== 'bid') continue;
    const pair = partnerships[teamOf(partnerships, c.seat)];
    const partner = pair[0] === c.seat ? pair[1] : pair[0];
    return { level: c.call.level, strain: 'notrump', doubling: 'none', declarer: c.seat, dummy: partner, noDummy: true, trumpToName: true };
  }
  return null;
}

const SUIT_GLYPH: Readonly<Record<string, string>> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };

export const PINOCHLE_AUCTION: AuctionProtocol = {
  firstCaller: ({ dealer }) => ((dealer + 1) % 4) as SeatIndex,
  isLegalCall: (phase, call) => isLegalPinochleCall(phase, call),
  isComplete: isPinochleAuctionComplete,
  deriveContract: derivePinochleContract,
  calls: PINOCHLE_CALLS,
  nextCaller: nextPinochleCaller,
  bidLabel: (call) => String(call.level),
  describeBid: (call) =>
    `The bidding side’s meld and the points it takes in tricks (250 a hand) must come to ${call.level}, or it loses ${call.level}. The bidder names trumps.`,
  // The bid is counted in points; the tricks alone hold 250 of them.
  contractTricks: (c) => ({ need: c.level, of: c.level }),
  declarerNames: true,
  handNote: (hand) => `Your meld · ${STANDARD_SUITS.map((s) => `${SUIT_GLYPH[s]} ${meldOf(hand, s).points}`).join(' · ')}`,
  contractLabel: (c) => (c.strain === 'notrump' ? String(c.level) : `${c.level} in ${SUIT_GLYPH[c.strain] ?? ''}`),
  declarerWord: 'bidder',
};

// ─── Meld ───────────────────────────────────────────────────────────────────

export const MELD_VALUES = {
  run: 150,
  runExtra: 190,
  runMarriage: 230,
  doubleRun: 1500,
  dix: 10,
  royalMarriage: 40,
  marriage: 20,
  pinochle: 40,
  doublePinochle: 300,
  around: { 14: 100, 13: 80, 12: 60, 11: 40 } as Readonly<Record<number, number>>,
  doubleAround: { 14: 1000, 13: 800, 12: 600, 11: 400 } as Readonly<Record<number, number>>,
} as const;

const AROUND_NAME: Readonly<Record<number, string>> = { 14: 'Aces', 13: 'Kings', 12: 'Queens', 11: 'Jacks' };
const RUN_RANKS = [14, 10, 13, 12, 11] as const;

/**
 * The most a hand melds with `trump` as trumps. The three types are
 * independent, and a card may serve one combination of each type:
 *   I    in trumps a run (A 10 K Q J), marriages (K Q) and the nines; in the
 *        other suits, marriages. A run uses its king and queen: only a spare
 *        king or queen beside it adds to it.
 *   II   pinochle: the queen of spades with the jack of diamonds.
 *   III  around: an ace, king, queen or jack of every suit.
 */
export function meldOf(hand: readonly Card[], trump: StandardSuit): MeldShow {
  const of = (suit: Suit, rank: number): Card[] => hand.filter((c) => c.suit === suit && c.rank === rank);
  const items: MeldItem[] = [];
  const add = (name: string, points: number, cards: readonly Card[]) => items.push({ name, points, cards });

  // Type I, trumps.
  const t = (rank: number) => of(trump, rank);
  const runs = Math.min(...RUN_RANKS.map((r) => t(r).length));
  const kings = t(13);
  const queens = t(12);
  if (runs === 2) {
    add('Double run', MELD_VALUES.doubleRun, RUN_RANKS.flatMap((r) => t(r)));
  } else if (runs === 1) {
    const run = RUN_RANKS.map((r) => t(r)[0]!);
    const spareK = kings[1];
    const spareQ = queens[1];
    if (spareK && spareQ) add('Run and royal marriage', MELD_VALUES.runMarriage, [...run, spareK, spareQ]);
    else if (spareK) add('Run and a king', MELD_VALUES.runExtra, [...run, spareK]);
    else if (spareQ) add('Run and a queen', MELD_VALUES.runExtra, [...run, spareQ]);
    else add('Run', MELD_VALUES.run, run);
  } else {
    for (let i = 0; i < Math.min(kings.length, queens.length); i++) {
      add('Royal marriage', MELD_VALUES.royalMarriage, [kings[i]!, queens[i]!]);
    }
  }
  for (const nine of t(9)) add('Nine of trumps', MELD_VALUES.dix, [nine]);
  // Type I, the other suits.
  for (const suit of STANDARD_SUITS) {
    if (suit === trump) continue;
    const k = of(suit, 13);
    const q = of(suit, 12);
    for (let i = 0; i < Math.min(k.length, q.length); i++) add('Marriage', MELD_VALUES.marriage, [k[i]!, q[i]!]);
  }

  // Type II.
  const spadeQueens = of('spades', 12);
  const diamondJacks = of('diamonds', 11);
  const pinochles = Math.min(spadeQueens.length, diamondJacks.length);
  if (pinochles === 2) add('Double pinochle', MELD_VALUES.doublePinochle, [...spadeQueens, ...diamondJacks]);
  else if (pinochles === 1) add('Pinochle', MELD_VALUES.pinochle, [spadeQueens[0]!, diamondJacks[0]!]);

  // Type III.
  for (const rank of [14, 13, 12, 11]) {
    const bySuit = STANDARD_SUITS.map((s) => of(s, rank));
    const sets = Math.min(...bySuit.map((cs) => cs.length));
    if (sets === 2) add(`Double ${AROUND_NAME[rank]!.toLowerCase()} around`, MELD_VALUES.doubleAround[rank]!, bySuit.flat());
    else if (sets === 1) add(`${AROUND_NAME[rank]!} around`, MELD_VALUES.around[rank]!, bySuit.map((cs) => cs[0]!));
  }

  const shown = new Map<string, Card>();
  for (const item of items) for (const c of item.cards) shown.set(c.id, c);
  return { cards: [...shown.values()], points: items.reduce((a, i) => a + i.points, 0), items };
}

const NO_MELD: MeldShow = { cards: [], points: 0, items: [] };

/** Every seat's meld under the trump named (`GameDef.meld`). */
export function pinochleMeld(state: HandState): SeatTuple<MeldShow> {
  const trump = state.trump.suit;
  if (trump === null || !(STANDARD_SUITS as readonly Suit[]).includes(trump)) return [NO_MELD, NO_MELD, NO_MELD, NO_MELD];
  return mapSeats(state.hands, (hand) => meldOf(hand, trump as StandardSuit));
}

/** A side's meld: both partners'. */
export function sideMeld(state: Pick<HandState, 'melds'>, side: 0 | 1): number {
  return SEATS.reduce<number>((a, s) => a + (teamOf(PINOCHLE_PARTNERS, s) === side ? state.melds?.[s]?.points ?? 0 : 0), 0);
}

/** The nines of trumps in a side's meld: they score even when the rest is not saved. */
function sideDix(state: Pick<HandState, 'melds'>, side: 0 | 1): number {
  let n = 0;
  for (const s of SEATS) {
    if (teamOf(PINOCHLE_PARTNERS, s) !== side) continue;
    for (const item of state.melds?.[s]?.items ?? []) if (item.points === MELD_VALUES.dix && item.cards.length === 1) n++;
  }
  return n * MELD_VALUES.dix;
}

// ─── The exchange ───────────────────────────────────────────────────────────

export const PINOCHLE_PASS_SIZE = 4;

/**
 * After trumps are named the bidder's partner passes four cards across, then
 * the bidder passes four back (any four, the ones just received included).
 */
export const PINOCHLE_PASSING: PassingProtocol = {
  passSize: PINOCHLE_PASS_SIZE,
  direction: (_hand, state) => (!state?.contract || state.houseRules?.[NO_PASSING] === true ? 'none' : 'across'),
  passers: (state) => {
    const c = state.contract;
    if (!c) return [false, false, false, false];
    const partner = partnerOf(c.declarer);
    const turn = state.passLog?.[partner] ? c.declarer : partner;
    return mapSeats(state.hands, (_h, seat) => seat === turn);
  },
  again: (state) => state.contract != null && !state.passLog?.[state.contract.declarer],
};

// ─── Counting the tricks ────────────────────────────────────────────────────

/** All the points in the tricks: 240 in the cards and 10 for the last trick. */
export const TRICK_POINTS = 250;
export const LAST_TRICK = 10;

/** What a card counts for the side that wins it. */
export function counterValue(card: Card, houseRules?: HouseRules): number {
  if (houseRules?.[CLASSIC_COUNT] === true) {
    return card.rank === 14 ? 11 : card.rank === 10 ? 10 : card.rank === 13 ? 4 : card.rank === 12 ? 3 : card.rank === 11 ? 2 : 0;
  }
  return card.rank === 14 || card.rank === 10 || card.rank === 13 ? 10 : 0;
}

/** Each side's points from the tricks so far (the last trick's ten once all twelve are in). */
export function trickPoints(state: HandState): readonly [number, number] {
  const points: [number, number] = [0, 0];
  for (const t of state.completedTricks) {
    const side = teamOf(PINOCHLE_PARTNERS, t.winner);
    for (const p of t.plays) points[side] += counterValue(p.card, state.houseRules);
  }
  const last = state.completedTricks[PINOCHLE_HAND_SIZE - 1];
  if (last) points[teamOf(PINOCHLE_PARTNERS, last.winner)] += LAST_TRICK;
  return points;
}

// ─── Scoring ────────────────────────────────────────────────────────────────

/** Is the bid out of reach of the bidders' meld and every point in the tricks ("not on the board")? */
export function notOnTheBoard(state: HandState): boolean {
  const c = state.contract;
  if (!c || !state.melds) return false;
  return c.level > sideMeld(state, teamOf(PINOCHLE_PARTNERS, c.declarer)) + TRICK_POINTS;
}

export interface PinochleHandScores {
  readonly bid: number;
  readonly bidders: 0 | 1;
  /** Each side's meld and its points from the tricks. */
  readonly meld: readonly [number, number];
  readonly tricks: readonly [number, number];
  /** The hand was not played: the bid was out of reach. */
  readonly unplayed: boolean;
  readonly made: boolean;
  /** Did the defenders take a point in the tricks, and so keep their meld? */
  readonly saved: boolean;
  readonly scores: readonly [number, number];
}

/**
 * The bidders score their meld and their trick points when the two reach the
 * bid, and lose the bid when they do not. The defenders score their meld and
 * their trick points, but only if they took a point in the tricks; with none
 * they keep just their nines of trumps. A hand not played costs the bidders
 * the bid and gives the defenders their meld.
 */
export function pinochleHandScores(state: HandState): PinochleHandScores | null {
  const c = state.contract;
  if (!c) return null;
  const bidders = teamOf(PINOCHLE_PARTNERS, c.declarer);
  const others = bidders === 0 ? 1 : 0;
  const meld: [number, number] = [sideMeld(state, 0), sideMeld(state, 1)];
  const tricks = trickPoints(state);
  const unplayed = state.completedTricks.length === 0;
  const made = !unplayed && meld[bidders] + tricks[bidders] >= c.level;
  const saved = unplayed || tricks[others] > 0;
  const scores: [number, number] = [0, 0];
  scores[bidders] = made ? meld[bidders] + tricks[bidders] : -c.level;
  scores[others] = unplayed ? meld[others] : saved ? meld[others] + tricks[others] : sideDix(state, others);
  return { bid: c.level, bidders, meld, tricks, unplayed, made, saved, scores };
}

/** Both partners carry their side's score. */
export const pinochleScoring: ScoringStage = (acc, state) => {
  const c = state.contract ?? null;
  const scored = pinochleHandScores(state);
  for (const seat of SEATS) {
    if (!c || !scored) {
      acc.breakdown[seat] = { ...acc.breakdown[seat], passedOut: true };
      continue;
    }
    const team = teamOf(PINOCHLE_PARTNERS, seat);
    const points = scored.scores[team];
    acc.scores[seat] = (acc.scores[seat] ?? 0) + points;
    acc.raw[seat] = (acc.raw[seat] ?? 0) + points;
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      bidders: team === scored.bidders,
      declarer: c.declarer,
      bid: scored.bid,
      trump: state.trump.suit,
      meld: scored.meld[team],
      ownMeld: state.melds?.[seat]?.points ?? 0,
      trickPoints: scored.tricks[team],
      unplayed: scored.unplayed,
      made: scored.made,
      saved: scored.saved,
      points,
    };
  }
};

/** The search bots' reward: the seat's side minus the other side. */
export function pinochleSeatReward(state: HandState, seat: SeatIndex): number {
  const scored = pinochleHandScores(state);
  if (!scored) return 0;
  const team = teamOf(PINOCHLE_PARTNERS, seat);
  return scored.scores[team] - scored.scores[team === 0 ? 1 : 0];
}
/** A set bid of 1000 against a big meld is the floor; the clamp in bots/reward.ts takes the rest. */
export const PINOCHLE_REWARD_SHIFT = 1500;
export const PINOCHLE_REWARD_SCALE = 3000;

// ─── Match rule ─────────────────────────────────────────────────────────────

/**
 * First side to the target wins. When both sides reach it on the same hand
 * the bidding side wins, whatever the two scores are.
 */
export function pinochleFinalize(ctx: FinalizeMatchContext): FinalizeMatchResult {
  const aux = ctx.aux ?? {};
  const c = ctx.hand.contract ?? null;
  const there = (side: 0 | 1) => SEATS.some((s) => teamOf(PINOCHLE_PARTNERS, s) === side && ctx.cumulative[s] >= ctx.targetScore);
  if (!c || !(there(0) && there(1))) return { aux };
  const bidders = teamOf(PINOCHLE_PARTNERS, c.declarer);
  return { aux, winners: SEATS.filter((s) => teamOf(PINOCHLE_PARTNERS, s) === bidders) };
}
